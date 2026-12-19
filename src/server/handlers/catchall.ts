import crypto from "node:crypto";
import webpush from "web-push";
import { Buffer } from "node:buffer";
import { adminRest, createAuthUser, getAuthenticatedProfile, supabaseConfig, createPhotoSignedUrl, type ApiProfile } from "../supabase-api.ts";

type Req = { method?: string; body?: unknown; headers: { authorization?: string; "user-agent"?: string }; url?: string; query?: Record<string, unknown> };
type Res = { status(code: number): Res; json(body: unknown): void };
type Row = Record<string, any>;
const clean = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;
const iso = () => new Date().toISOString();
const fail = (res: Res, status: number, error: string) => res.status(status).json({ error });
const asBody = (v: unknown): Row => v && typeof v === "object" ? v as Row : {};
const enc = (v: string) => encodeURIComponent(v);
async function audit(p: ApiProfile, action: string, entity: string, id: string, details?: string) {
  await adminRest("audit_logs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
    actor_profile_id: p.id, actor_name: p.fullName, actor_role: p.role, action,
    entity_type: entity, entity_id: id, details: details ?? null,
  }) });
}
async function sendPushToProfile(profileId: string, title: string, message: string, event: string) {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return;
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://s-l-acolher.vercel.app", publicKey, privateKey);
    const subscriptions = await rows("push_subscriptions", `&profile_id=eq.${enc(profileId)}&limit=100`);
    for (const item of subscriptions) {
      try {
        const subscription = typeof item.subscription === "string" ? JSON.parse(item.subscription) : item.subscription;
        await webpush.sendNotification(subscription, JSON.stringify({
          title, body: message, event, url: "/",
        }));
      } catch (error) {
        const statusCode = Number((error as { statusCode?: number })?.statusCode ?? 0);
        if (statusCode === 404 || statusCode === 410) {
          await adminRest(`push_subscriptions?endpoint=eq.${enc(String(item.endpoint))}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => undefined);
        } else {
          console.error("Falha ao enviar Web Push:", error);
        }
      }
    }
  } catch (error) {
    // Falha no canal externo nunca deve impedir a gravação da notificação interna.
    console.error("Web Push indisponível:", error);
  }
}
async function notify(profileId: string | null, role: string | null, patientId: string | null, event: string, title: string, message: string) {
  if (!profileId && !role) return;
  await adminRest("notifications", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
    recipient_profile_id: profileId, recipient_role: role, patient_id: patientId,
    event_type: event, title, message,
  }) });
  const recipients = profileId
    ? [profileId]
    : role
      ? (await rows("profiles", `&role=eq.${enc(role)}&status=eq.ativo&limit=500`)).map(item => String(item.id))
      : [];
  await Promise.all(recipients.map(id => sendPushToProfile(id, title, message, event)));
}

async function scanUncoveredShiftAlerts(manager: ApiProfile) {
  if (manager.role !== "gestao") return;
  const now = new Date();
  const horizon = new Date(now.getTime() + 72 * 60 * 60 * 1000);
  const since = new Date(now.getTime() - 72 * 60 * 60 * 1000).toISOString();
  const documentSince = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000).toISOString();
  const [shifts, patients, attendance, existing, professionalDocuments, professionals, documentAlerts, openIncidents, recentEvolutions] = await Promise.all([
    rows("shifts", "&order=start_at.asc&limit=500"),
    rows("patients", "&status=eq.ativo"),
    rows("shift_attendance", "&limit=1000"),
    rows("notifications", `&recipient_profile_id=eq.${enc(manager.id)}&created_at=gte.${enc(since)}&limit=1000`),
    rows("documents", "&category=eq.documento_profissional&expiration_date=not.is.null&is_demo=eq.false"),
    rows("professionals", "&status=eq.ativo"),
    rows("notifications", `&recipient_profile_id=eq.${enc(manager.id)}&event_type=eq.documento_profissional_vencimento&created_at=gte.${enc(documentSince)}&limit=1000`),
    rows("incidents", "&status=in.(aberta,em_analise)&is_demo=eq.false&limit=500"),
    rows("care_records", "&record_type=eq.evolucao&is_finalized=eq.true&is_demo=eq.false&limit=2000"),
  ]);
  const patientMap = new Map(patients.map(patient => [patient.id, patient.full_name]));
  const professionalMap = new Map(professionals.map(professional => [professional.id, professional.full_name]));
  const alertedDocumentIds = new Set(documentAlerts.map(alert => alert.message));
  const attendanceByShift = new Map(attendance.map(item => [item.shift_id, item]));
  const knownMessages = new Set(existing.map(item => item.message));

  // Solicita confirmação antecipada ao profissional responsável por plantões nas próximas 24h.
  // O lembrete é enviado uma única vez; a confirmação é registrada pelo próprio profissional.
  const professionalById = new Map(professionals.map(item => [item.id, item]));
  for (const shift of shifts) {
    if (shift.is_demo || !["agendado", "substituido"].includes(shift.status) || shift.professional_confirmed_at || shift.professional_confirmation_requested_at) continue;
    const start = new Date(shift.start_at);
    if (start <= now || start.getTime() > now.getTime() + 24 * 60 * 60 * 1000) continue;
    const assignedId = shift.replacement_professional_id || shift.professional_id;
    if (!assignedId) continue;
    const professional = professionalById.get(assignedId);
    if (!professional?.profile_id) continue;
    const patientName = patientMap.get(shift.patient_id) ?? "Paciente";
    const startLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(start);
    await notify(professional.profile_id, "profissional", shift.patient_id, "confirmacao_plantao", "Confirme seu próximo plantão", `${patientName} · ${startLabel}. Confirme sua presença na área Minha Escala.`);
    await adminRest(`shifts?id=eq.${enc(shift.id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ professional_confirmation_requested_at: now.toISOString(), updated_at: now.toISOString() }) });
  }

  const uncovered = shifts.filter(shift => {
    const start = new Date(shift.start_at);
    return shift.is_demo !== true
      && shift.status !== "cancelado"
      && !shift.professional_id
      && !shift.replacement_professional_id
      && start >= now
      && start <= horizon;
  });
  for (const shift of uncovered) {
    const patientName = patientMap.get(shift.patient_id) ?? "Paciente";
    const startLabel = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
    }).format(new Date(shift.start_at));
    const message = `${patientName} · início previsto: ${startLabel} · plantão sem profissional atribuído (ID ${shift.id}).`;
    if (knownMessages.has(message)) continue;
    const hoursUntilStart = (new Date(shift.start_at).getTime() - now.getTime()) / 3600000;
    const title = hoursUntilStart <= 24
      ? "Atenção: plantão descoberto nas próximas 24 horas"
      : "Plantão futuro aguardando cobertura";
    await notify(manager.id, null, shift.patient_id, "plantao_sem_cobertura", title, message);
    knownMessages.add(message);
  }

  // Alertas de pontualidade: tolerância operacional de 15 minutos para check-in.
  // Não altera o plantão nem presume falta; apenas solicita conferência da Gestão.
  for (const shift of shifts) {
    if (shift.is_demo === true || !["agendado", "substituido"].includes(shift.status)) continue;
    const assignedId = shift.replacement_professional_id || shift.professional_id;
    if (!assignedId) continue;
    const assignedProfessional = professionalById.get(assignedId);
    const start = new Date(shift.start_at);
    if (start.getTime() > now.getTime() - 15 * 60 * 1000 || new Date(shift.end_at) <= now) continue;
    const attendanceItem = attendanceByShift.get(shift.id);
    if (attendanceItem?.check_in_at) continue;
    const patientName = patientMap.get(shift.patient_id) ?? "Paciente";
    const startLabel = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
    }).format(start);
    const message = `${patientName} · início previsto: ${startLabel} · check-in ainda não registrado após 15 minutos (plantão ${shift.id}).`;
    if (knownMessages.has(message)) continue;
    await notify(manager.id, null, shift.patient_id, "atraso_checkin", "Verificar check-in não registrado", message);
    if (assignedProfessional?.profile_id) {
      await notify(assignedProfessional.profile_id, "profissional", shift.patient_id, "lembrete_checkin", "Lembrete: registre seu check-in", message);
    }
    knownMessages.add(message);
  }

  // Lembrete de encerramento: alerta após 30 minutos do fim previsto, sem registrar saída.
  for (const shift of shifts) {
    if (shift.is_demo === true || shift.status === "cancelado") continue;
    const assignedId = shift.replacement_professional_id || shift.professional_id;
    if (!assignedId) continue;
    const assignedProfessional = professionalById.get(assignedId);
    const end = new Date(shift.end_at);
    if (end.getTime() > now.getTime() - 30 * 60 * 1000) continue;
    const attendanceItem = attendanceByShift.get(shift.id);
    if (!attendanceItem?.check_in_at || attendanceItem?.check_out_at) continue;
    const patientName = patientMap.get(shift.patient_id) ?? "Paciente";
    const endLabel = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
    }).format(end);
    const message = `${patientName} · término previsto: ${endLabel} · check-out ainda não registrado após 30 minutos (plantão ${shift.id}).`;
    if (knownMessages.has(message)) continue;
    await notify(manager.id, null, shift.patient_id, "saida_pendente_checkin", "Verificar encerramento do plantão", message);
    if (assignedProfessional?.profile_id) {
      await notify(assignedProfessional.profile_id, "profissional", shift.patient_id, "lembrete_checkout", "Lembrete: registre seu check-out", message);
    }
    knownMessages.add(message);
  }

  // Evolução: após duas horas do encerramento, avisa Gestão e profissional responsável.
  const finalizedEvolutionShiftIds = new Set(recentEvolutions.map(record => record.shift_id).filter(Boolean));
  for (const shift of shifts) {
    if (shift.is_demo === true || shift.status !== "concluido" || finalizedEvolutionShiftIds.has(shift.id)) continue;
    const end = new Date(shift.end_at);
    if (end.getTime() > now.getTime() - 2 * 60 * 60 * 1000 || end.getTime() < now.getTime() - 72 * 60 * 60 * 1000) continue;
    const assignedId = shift.replacement_professional_id || shift.professional_id;
    const assignedProfessional = assignedId ? professionalById.get(assignedId) : null;
    const patientName = patientMap.get(shift.patient_id) ?? "Paciente";
    const message = `${patientName} · plantão ${shift.id} · encerrado há mais de 2 horas sem evolução finalizada.`;
    if (knownMessages.has(message)) continue;
    await notify(manager.id, null, shift.patient_id, "evolucao_pendente", "Evolução de plantão pendente", message);
    if (assignedProfessional?.profile_id) {
      await notify(assignedProfessional.profile_id, "profissional", shift.patient_id, "lembrete_evolucao", "Lembrete: finalize a evolução", message);
    }
    knownMessages.add(message);
  }

  // Auditoria automática de sobreposição de escalas do mesmo profissional.
  const auditableShifts = shifts.filter(shift => shift.is_demo !== true && shift.status !== "cancelado");
  for (let i = 0; i < auditableShifts.length; i++) {
    const first = auditableShifts[i]!;
    const firstProfessionalId = first.replacement_professional_id || first.professional_id;
    if (!firstProfessionalId) continue;
    const firstStart = new Date(first.start_at).getTime();
    const firstEnd = new Date(first.end_at).getTime();
    for (let j = i + 1; j < auditableShifts.length; j++) {
      const second = auditableShifts[j]!;
      const secondProfessionalId = second.replacement_professional_id || second.professional_id;
      if (secondProfessionalId !== firstProfessionalId) continue;
      const secondStart = new Date(second.start_at).getTime();
      const secondEnd = new Date(second.end_at).getTime();
      if (!(firstStart < secondEnd && secondStart < firstEnd)) continue;
      const ids = [String(first.id), String(second.id)].sort();
      const message = `Profissional ${professionalMap.get(firstProfessionalId)?.full_name ?? firstProfessionalId} · ${patientMap.get(first.patient_id) ?? "Paciente"} / ${patientMap.get(second.patient_id) ?? "Paciente"} · plantões sobrepostos: ${ids.join(" e ")}.`;
      if (knownMessages.has(message)) continue;
      await notify(manager.id, null, null, "conflito_escala", "Conflito de horário detectado", message);
      knownMessages.add(message);
    }
  }

  // Ocorrências sem atualização há 24 horas retornam à fila de atenção da Gestão.
  for (const incident of openIncidents) {
    const lastUpdate = new Date(incident.updated_at || incident.created_at).getTime();
    if (!Number.isFinite(lastUpdate) || now.getTime() - lastUpdate < 24 * 60 * 60 * 1000) continue;
    const patientName = patientMap.get(incident.patient_id) ?? "Paciente";
    const message = `Ocorrência ${incident.id} · ${patientName} · ${incident.title} · sem atualização há pelo menos 24 horas.`;
    if (knownMessages.has(message)) continue;
    const urgent = incident.severity === "critica" || incident.severity === "alta";
    await notify(manager.id, null, incident.patient_id, "ocorrencia_sem_retorno", urgent ? "Atenção: ocorrência prioritária sem retorno" : "Ocorrência aguardando retorno", message);
    knownMessages.add(message);
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const doc of professionalDocuments) {
    const expiry = new Date(`${doc.expiration_date}T00:00:00`);
    const daysRemaining = Math.ceil((expiry.getTime() - today.getTime()) / 86400000);
    if (daysRemaining > 30) continue;
    const professionalName = professionalMap.get(doc.professional_id) ?? "Profissional";
    const expiryLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(expiry);
    const message = `${professionalName} · ${doc.title} · validade: ${expiryLabel} · documento: ${doc.id}`;
    if (alertedDocumentIds.has(message)) continue;
    const title = daysRemaining < 0
      ? "Documento profissional vencido"
      : daysRemaining === 0
        ? "Documento profissional vence hoje"
        : `Documento profissional vence em ${daysRemaining} dia(s)`;
    await notify(manager.id, null, null, "documento_profissional_vencimento", title, message);
    alertedDocumentIds.add(message);
  }
}
async function rows<T extends Row = Row>(table: string, query: string): Promise<T[]> {
  return adminRest<T[]>(`${table}?select=*${query}`);
}
async function familyPatientIds(familyMemberId: string) {
  const links = await rows("patient_family_links", `&family_member_id=eq.${enc(familyMemberId)}`);
  return links.map(x => x.patient_id as string);
}
async function professionalCanPatient(professionalId: string, patientId: string) {
  const [assignments, shifts] = await Promise.all([
    rows("professional_patient_assignments", `&professional_id=eq.${enc(professionalId)}&patient_id=eq.${enc(patientId)}&active=eq.true&limit=1`),
    rows("shifts", `&patient_id=eq.${enc(patientId)}&or=(professional_id.eq.${enc(professionalId)},replacement_professional_id.eq.${enc(professionalId)})&status=neq.cancelado&limit=1`),
  ]);
  return assignments.length > 0 || shifts.length > 0;
}
async function addNames(items: Row[], patientTable = true) {
  const [patients, professionals] = await Promise.all([
    patientTable ? rows("patients", "") : Promise.resolve([]),
    rows("professionals", ""),
  ]);
  const pMap = new Map(patients.map(x => [x.id, x]));
  const prMap = new Map(professionals.map(x => [x.id, x]));
  return items.map(x => ({
    ...x,
    ...(x.patient_id ? { patient_name: pMap.get(x.patient_id)?.full_name ?? null, patient_address: pMap.get(x.patient_id)?.address ?? null } : {}),
    ...(x.professional_id ? { professional_name: prMap.get(x.professional_id)?.full_name ?? null, professional_category: prMap.get(x.professional_id)?.category ?? null } : {}),
    ...(x.replacement_professional_id ? { replacement_name: prMap.get(x.replacement_professional_id)?.full_name ?? null } : {}),
  }));
}

export default async function handler(req: Req, res: Res): Promise<void> {
  try {
    const rawPath = req.query?.path;
    const path = (Array.isArray(rawPath) ? rawPath : typeof rawPath === "string" ? rawPath.split("/") : [])
      .map(String).filter(Boolean);
    const route = "/" + path.join("/");
    const method = req.method ?? "GET";
    // Vercel Cron: tarefas operacionais em segundo plano, mesmo sem usuários conectados.
    if (route === "/cron/operations" && method === "GET") {
      const cronSecret = process.env.CRON_SECRET;
      if (!cronSecret || req.headers.authorization !== `Bearer ${cronSecret}`) return fail(res, 401, "Não autorizado.");
      const managers = await rows("profiles", "&role=eq.gestao&status=eq.ativo");
      const now = new Date();
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const [shiftsForSummary, docsForSummary, incidentsForSummary, notificationsForSummary] = await Promise.all([
        rows("shifts", "&status=neq.cancelado&limit=1000"),
        rows("documents", "&category=eq.documento_profissional&expiration_date=not.is.null&is_demo=eq.false"),
        rows("incidents", "&status=in.(aberta,em_analise)&limit=1000"),
        rows("notifications", `&event_type=eq.resumo_operacional_diario&created_at=gte.${enc(dayStart)}&limit=1000`),
      ]);
      const horizon = now.getTime() + 24 * 60 * 60 * 1000;
      const uncoveredCount = shiftsForSummary.filter(s => !s.is_demo && !s.professional_id && !s.replacement_professional_id && new Date(s.start_at).getTime() >= now.getTime() && new Date(s.start_at).getTime() <= horizon).length;
      const pendingConfirmationCount = shiftsForSummary.filter(s => !s.is_demo && s.status === "agendado" && Boolean(s.professional_id || s.replacement_professional_id) && new Date(s.start_at).getTime() >= now.getTime() && new Date(s.start_at).getTime() <= horizon && !s.professional_confirmed_at).length;
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const expiringDocs = docsForSummary.filter(d => {
        const days = Math.ceil((new Date(`${d.expiration_date}T00:00:00`).getTime() - today.getTime()) / 86400000);
        return days <= 30;
      }).length;
      for (const manager of managers) {
        await scanUncoveredShiftAlerts({ id: manager.id, role: "gestao" } as ApiProfile);
        if (notificationsForSummary.some(n => n.recipient_profile_id === manager.id)) continue;
        await notify(manager.id, null, null, "resumo_operacional_diario", "Resumo operacional diário", `Próximas 24h: ${uncoveredCount} plantão(ões) sem cobertura e ${pendingConfirmationCount} confirmação(ões) pendente(s). Documentos vencidos ou próximos do vencimento: ${expiringDocs}. Ocorrências abertas: ${incidentsForSummary.length}.`);
      }
      return res.status(200).json({ ok: true, managersNotified: managers.length });
    }

    const profile = await getAuthenticatedProfile(req.headers.authorization);
    if (!profile) return fail(res, 401, "Sessão não autenticada ou expirada.");
    const body = asBody(req.body);

    if (route === "/push/public-key" && method === "GET") {
      const publicKey = process.env.VAPID_PUBLIC_KEY;
      if (!publicKey) return fail(res, 503, "Notificações externas ainda não estão configuradas.");
      return res.status(200).json({ publicKey });
    }
    if (route === "/push/subscribe" && method === "POST") {
      const subscription = asBody(body.subscription);
      const endpoint = clean(subscription.endpoint);
      const keys = asBody(subscription.keys);
      if (!endpoint || !endpoint.startsWith("https://") || !clean(keys.p256dh) || !clean(keys.auth)) {
        return fail(res, 400, "Assinatura de notificações inválida.");
      }
      await adminRest("push_subscriptions?on_conflict=endpoint", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          profile_id: profile.id, endpoint, subscription,
          user_agent: clean(req.headers["user-agent"]), updated_at: iso(),
        }),
      });
      return res.status(200).json({ ok: true });
    }
    if (route === "/push/unsubscribe" && method === "POST") {
      const endpoint = clean(body.endpoint);
      if (!endpoint) return fail(res, 400, "Assinatura não informada.");
      await adminRest(`push_subscriptions?profile_id=eq.${enc(profile.id)}&endpoint=eq.${enc(endpoint)}`, {
        method: "DELETE", headers: { Prefer: "return=minimal" },
      });
      return res.status(200).json({ ok: true });
    }

    // PRIVATE PROFILE PHOTOS
    if (route === "/profile-photo" && method === "POST") {
      const entityType = clean(body.entityType);
      const entityId = clean(body.entityId);
      const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64 : "";
      const mimeType = clean(body.mimeType);
      if (!entityType || !entityId || !fileBase64 || !mimeType) return fail(res, 400, "Selecione uma imagem válida.");
      if (!["patient", "professional", "family", "profile"].includes(entityType)) return fail(res, 400, "Tipo de perfil inválido.");
      if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) return fail(res, 400, "Use imagem JPG, PNG ou WebP.");
      const bytes = Buffer.from(fileBase64, "base64");
      if (!bytes.length || bytes.length > 3 * 1024 * 1024) return fail(res, 413, "A imagem deve ter até 3 MB.");
      let table = "profiles", rowId = entityId, pathPrefix = "profiles";
      if (entityType === "patient") {
        if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode alterar a foto do paciente.");
        table = "patients"; pathPrefix = "patients";
      } else if (entityType === "professional") {
        const item = (await rows("professionals", `&id=eq.${enc(entityId)}&limit=1`))[0];
        if (!item) return fail(res, 404, "Profissional não encontrado.");
        if (profile.role !== "gestao" && item.profile_id !== profile.id) return fail(res, 403, "Você só pode alterar sua própria foto.");
        rowId = item.profile_id;
      } else if (entityType === "family") {
        const item = (await rows("family_members", `&id=eq.${enc(entityId)}&limit=1`))[0];
        if (!item) return fail(res, 404, "Familiar não encontrado.");
        if (profile.role !== "gestao" && item.profile_id !== profile.id) return fail(res, 403, "Você só pode alterar sua própria foto.");
        rowId = item.profile_id;
      } else if (entityType === "profile") {
        if (profile.role !== "gestao" && entityId !== profile.id) return fail(res, 403, "Você só pode alterar sua própria foto.");
      }
      const current = (await rows(table, `&id=eq.${enc(rowId)}&limit=1`))[0];
      if (!current) return fail(res, 404, "Perfil não encontrado.");
      const extension = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : "webp";
      const storagePath = `${pathPrefix}/${rowId}/${crypto.randomUUID()}.${extension}`;
      const cfg = supabaseConfig();
      const upload = await fetch(`${cfg.url}/storage/v1/object/sl-acolher-avatars/${storagePath.split("/").map(encodeURIComponent).join("/")}`, {
        method: "POST",
        headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, "Content-Type": mimeType, "x-upsert": "false" },
        body: bytes,
      });
      if (!upload.ok) return fail(res, 502, "Não foi possível salvar a foto no armazenamento seguro.");
      await adminRest(`${table}?id=eq.${enc(rowId)}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ photo_path: storagePath, updated_at: iso() }),
      });
      if (current.photo_path) {
        await fetch(`${cfg.url}/storage/v1/object/sl-acolher-avatars/${String(current.photo_path).split("/").map(encodeURIComponent).join("/")}`, {
          method: "DELETE", headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
        }).catch(() => undefined);
      }
      await audit(profile, "PROFILE_PHOTO_UPDATED", entityType, rowId);
      const photoUrl = await createPhotoSignedUrl(storagePath);
      if (!photoUrl) return fail(res, 502, "Foto salva, mas não foi possível gerar a visualização.");
      return res.status(200).json({ photoUrl });
    }

    // DEMO DATA — stored exclusively in Supabase
    if (route === "/demo/seed" && method === "POST") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode carregar dados de demonstração.");
      const demoPassword = typeof body.demoPassword === "string" ? body.demoPassword : "";
      if (demoPassword.length < 8) return fail(res, 400, "Defina uma senha temporária de pelo menos 8 caracteres.");
      const existingDemo = await rows("patients", "&is_demo=eq.true&limit=1");
      if (existingDemo.length) return fail(res, 409, "Os dados de demonstração já estão carregados.");
      const createdUsers: string[] = [];
      const now = iso();
      const today = new Date();
      const startDay = new Date(today); startDay.setUTCHours(7, 0, 0, 0);
      const endDay = new Date(today); endDay.setUTCHours(19, 0, 0, 0);
      const nightEnd = new Date(today); nightEnd.setUTCDate(nightEnd.getUTCDate() + 1); nightEnd.setUTCHours(7, 0, 0, 0);
      const id = () => crypto.randomUUID();
      const profileIds: Record<string, string> = {};
      const prof1Id = id(), prof2Id = id(), familyId = id(), patient1Id = id(), patient2Id = id();
      const shift1Id = id(), shift2Id = id(), shift3Id = id();
      try {
        const demoUsers = [
          { email: "tecnica.demo@slacolher.com.br", fullName: "Camila Ferreira (Demo)", phone: "(11) 98811-2020", role: "profissional" as const },
          { email: "cuidador.demo@slacolher.com.br", fullName: "Rafael Oliveira (Demo)", phone: "(11) 98822-3030", role: "profissional" as const },
          { email: "familia.demo@slacolher.com.br", fullName: "Helena Almeida (Demo)", phone: "(11) 97744-5050", role: "familiar" as const },
        ];
        for (const user of demoUsers) {
          const userId = await createAuthUser({ email: user.email, password: demoPassword, fullName: user.fullName, phone: user.phone, role: user.role });
          createdUsers.push(userId);
          profileIds[user.email] = userId;
          await adminRest("profiles", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
            id: userId, email: user.email, full_name: user.fullName, role: user.role, status: "ativo", phone: user.phone, is_demo: true, created_at: now, updated_at: now,
          }) });
        }
        await adminRest("professionals", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([
          { id: prof1Id, profile_id: profileIds["tecnica.demo@slacolher.com.br"], full_name: "Camila Ferreira (Demo)", category: "tecnico_enfermagem", registration_number: "COREN-SP 482910", phone: "(11) 98811-2020", email: "tecnica.demo@slacolher.com.br", specialties: "Curativos, monitorização de sinais vitais e cuidados assistenciais", availability: "Diurno 12x36", status: "ativo", is_demo: true, created_at: now, updated_at: now },
          { id: prof2Id, profile_id: profileIds["cuidador.demo@slacolher.com.br"], full_name: "Rafael Oliveira (Demo)", category: "cuidador", registration_number: "Certificado Cuidador 240h", phone: "(11) 98822-3030", email: "cuidador.demo@slacolher.com.br", specialties: "Apoio em AVDs, higiene, conforto e prevenção de quedas", availability: "Noturno 12x36", status: "ativo", is_demo: true, created_at: now, updated_at: now },
        ]) });
        await adminRest("family_members", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          id: familyId, profile_id: profileIds["familia.demo@slacolher.com.br"], full_name: "Helena Almeida (Demo)", relationship: "Filha responsável", phone: "(11) 97744-5050", email: "familia.demo@slacolher.com.br", status: "ativo", is_demo: true, created_at: now, updated_at: now,
        }) });
        await adminRest("patients", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([
          { id: patient1Id, full_name: "Dona Aurora Almeida (Demo)", birth_date: "1942-05-18", cpf_masked: "***.412.890-**", phone: "(11) 3042-1122", address: "Rua das Magnólias, 240, Apto 62 — Jardins", city_state: "São Paulo / SP", emergency_contact: "Helena Almeida", emergency_phone: "(11) 97744-5050", clinical_notes: "Hipertensão controlada e mobilidade reduzida com andador.", care_plan: "Aferição de pressão arterial, hidratação fracionada e prevenção de quedas.", status: "ativo", is_demo: true, created_at: now, updated_at: now },
          { id: patient2Id, full_name: "Sr. Antônio Monteiro (Demo)", birth_date: "1938-11-04", cpf_masked: "***.908.331-**", phone: "(11) 3255-8899", address: "Alameda Lorena, 890, Casa 3 — Cerqueira César", city_state: "São Paulo / SP", emergency_contact: "Marcos Monteiro", emergency_phone: "(11) 96655-4411", clinical_notes: "Pós-operatório ortopédico em reabilitação.", care_plan: "Auxílio nas atividades diárias e prevenção de quedas.", status: "ativo", is_demo: true, created_at: now, updated_at: now },
        ]) });
        await adminRest("professional_patient_assignments", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([
          { id: id(), professional_id: prof1Id, patient_id: patient1Id, is_primary: true, active: true, is_demo: true, created_at: now, updated_at: now },
          { id: id(), professional_id: prof2Id, patient_id: patient1Id, is_primary: false, active: true, is_demo: true, created_at: now, updated_at: now },
          { id: id(), professional_id: prof1Id, patient_id: patient2Id, is_primary: true, active: true, is_demo: true, created_at: now, updated_at: now },
        ]) });
        await adminRest("patient_family_links", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          id: id(), patient_id: patient1Id, family_member_id: familyId, can_view_schedule: true, can_view_attendance: true, can_view_care_records: true, can_view_vital_signs: true, can_view_incidents: true, can_view_documents: true, is_demo: true, created_at: now, updated_at: now,
        }) });
        await adminRest("shifts", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([
          { id: shift1Id, patient_id: patient1Id, professional_id: prof1Id, shift_type: "12x36", start_at: startDay.toISOString(), end_at: endDay.toISOString(), status: "em_andamento", notes: "Plantão diurno de assistência integral.", is_demo: true, created_at: now, updated_at: now },
          { id: shift2Id, patient_id: patient1Id, professional_id: prof2Id, shift_type: "12x36", start_at: endDay.toISOString(), end_at: nightEnd.toISOString(), status: "agendado", notes: "Plantão noturno — apoio e vigilância.", is_demo: true, created_at: now, updated_at: now },
          { id: shift3Id, patient_id: patient2Id, professional_id: null, shift_type: "24h", start_at: startDay.toISOString(), end_at: nightEnd.toISOString(), status: "descoberto", notes: "Plantão aguardando designação.", is_demo: true, created_at: now, updated_at: now },
        ]) });
        await adminRest("shift_attendance", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          id: id(), shift_id: shift1Id, professional_id: prof1Id, patient_id: patient1Id, check_in_at: startDay.toISOString(), check_in_location_note: "Check-in confirmado no domicílio (demonstração)", delay_minutes: 0, is_demo: true, created_at: now, updated_at: now,
        }) });
        await adminRest("care_records", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          id: id(), patient_id: patient1Id, professional_id: prof1Id, shift_id: shift1Id, record_type: "evolucao", title: "Evolução matinal e aceitação alimentar", content: "Paciente despertou tranquila, orientada e colaborativa. Higiene matinal realizada sem intercorrências e boa aceitação do café da manhã.", feeding_status: "Boa aceitação (100%)", hydration_ml: 350, released_to_family: true, is_finalized: true, is_demo: true, created_at: now, updated_at: now,
        }) });
        await adminRest("vital_signs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          id: id(), patient_id: patient1Id, professional_id: prof1Id, shift_id: shift1Id, blood_pressure: "120/80", heart_rate: 74, temperature: 36.5, oxygen_saturation: 97, respiratory_rate: 17, capillary_glucose: 104, notes: "Parâmetros estáveis em repouso.", released_to_family: true, is_finalized: true, is_demo: true, created_at: now, updated_at: now,
        }) });
        await adminRest("incidents", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          id: id(), patient_id: patient1Id, professional_id: prof1Id, shift_id: shift1Id, severity: "baixa", title: "Atenção preventiva durante mobilização", description: "Registro demonstrativo de orientação preventiva para reduzir risco de queda.", action_taken: "Ambiente organizado e supervisão mantida.", status: "resolvida", released_to_family: true, is_finalized: true, is_demo: true, created_at: now, updated_at: now,
        }) });
        await adminRest("handovers", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          id: id(), shift_id: shift1Id, patient_id: patient1Id, from_professional_id: prof1Id, to_professional_id: prof2Id, summary: "Paciente estável durante o turno, aceitou alimentação e manteve sinais vitais dentro dos parâmetros registrados.", pending_tasks: "Manter hidratação fracionada e supervisão na deambulação.", medication_alerts: null, is_finalized: true, is_demo: true, created_at: now, updated_at: now,
        }) });
        await audit(profile, "DEMO_SEEDED", "system", "demo", "Dados demonstrativos criados no Supabase.");
        return res.status(201).json({ accounts: [
          { roleLabel: "Profissional — Técnico(a) de Enfermagem", email: "tecnica.demo@slacolher.com.br" },
          { roleLabel: "Profissional — Cuidador(a)", email: "cuidador.demo@slacolher.com.br" },
          { roleLabel: "Familiar", email: "familia.demo@slacolher.com.br" },
        ] });
      } catch (error) {
        const tables = ["handovers", "incidents", "vital_signs", "care_records", "shift_attendance", "shifts", "professional_patient_assignments", "patient_family_links", "family_members", "professionals", "patients", "profiles"];
        for (const table of tables) await adminRest(`${table}?is_demo=eq.true`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => undefined);
        const cfg = supabaseConfig();
        for (const userId of createdUsers) await fetch(`${cfg.url}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` } }).catch(() => undefined);
        throw error;
      }
    }
    if (route === "/demo/clear" && method === "POST") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode remover dados de demonstração.");
      const demoProfiles = await rows("profiles", "&is_demo=eq.true");
      const documents = await rows("documents", "&is_demo=eq.true");
      const cfg = supabaseConfig();
      for (const doc of documents) {
        if (doc.storage_path) await fetch(`${cfg.url}/storage/v1/object/sl-acolher-documents/${String(doc.storage_path).split("/").map(encodeURIComponent).join("/")}`, {
          method: "DELETE", headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
        }).catch(() => undefined);
      }
      for (const table of ["notifications", "documents", "handovers", "incidents", "vital_signs", "care_records", "shift_attendance", "shifts", "professional_patient_assignments", "patient_family_links", "family_members", "professionals", "patients", "profiles"]) {
        await adminRest(`${table}?is_demo=eq.true`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
      }
      for (const demoProfile of demoProfiles) {
        await fetch(`${cfg.url}/auth/v1/admin/users/${demoProfile.id}`, {
          method: "DELETE", headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
        });
      }
      await audit(profile, "DEMO_CLEARED", "system", "demo", "Registros de demonstração removidos sem alterar dados reais.");
      return res.status(200).json({ message: "Dados de demonstração removidos com segurança." });
    }

    // PROFESSIONAL / PATIENT ASSIGNMENTS
    if (route === "/assignments" && method === "POST") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode vincular profissionais a pacientes.");
      const professionalId = clean(body.professionalId);
      const patientId = clean(body.patientId);
      if (!professionalId || !patientId) return fail(res, 400, "Selecione profissional e paciente.");
      const now = iso();
      await adminRest("professional_patient_assignments?on_conflict=professional_id,patient_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          professional_id: professionalId, patient_id: patientId,
          is_primary: body.isPrimary === true, active: true, is_demo: false, updated_at: now,
        }),
      });
      await audit(profile, "ASSIGNMENT_LINKED", "professional_patient_assignments", professionalId + ":" + patientId);
      return res.status(201).json({ ok: true });
    }
    if (route === "/assignments" && method === "DELETE") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode desvincular profissionais.");
      const professionalId = clean(body.professionalId);
      const patientId = clean(body.patientId);
      if (!professionalId || !patientId) return fail(res, 400, "Profissional e paciente são obrigatórios.");
      await adminRest(
        `professional_patient_assignments?professional_id=eq.${enc(professionalId)}&patient_id=eq.${enc(patientId)}`,
        { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ active: false, updated_at: iso() }) },
      );
      await audit(profile, "ASSIGNMENT_UNLINKED", "professional_patient_assignments", professionalId + ":" + patientId);
      return res.status(200).json({ ok: true });
    }

    // FAMILY ACCOUNTS AND PATIENT PERMISSIONS
    if (route === "/family-members" && method === "GET") {
      if (profile.role !== "gestao") return fail(res, 403, "Acesso não permitido.");
      const [familyMembers, links, patients] = await Promise.all([
        rows("family_members", "&deleted_at=is.null&order=status.asc,full_name.asc"),
        rows("patient_family_links", ""),
        rows("patients", ""),
      ]);
      const pMap = new Map(patients.map(x => [x.id, x.full_name]));
      const profileIds = familyMembers.map(x => String(x.profile_id)).filter(Boolean);
      const profileRows = profileIds.length ? await rows("profiles", `&id=in.(${profileIds.map(enc).join(",")})`) : [];
      const photoMap = new Map(await Promise.all(profileRows.map(async x => [x.id, x.photo_path ? await createPhotoSignedUrl(String(x.photo_path)) : null] as const)));
      const enrichedFamily = familyMembers.map(x => ({ ...x, photo_url: photoMap.get(String(x.profile_id)) ?? null }));
      return res.status(200).json({ familyMembers: enrichedFamily, links: links.map(x => ({ ...x, patient_name: pMap.get(x.patient_id) ?? null })) });
    }
    if (route === "/family-members" && method === "POST") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode cadastrar familiares.");
      const fullName = clean(body.fullName), email = clean(body.email)?.toLowerCase(), password = typeof body.password === "string" ? body.password : "";
      if (!fullName || !email?.includes("@") || password.length < 8) return fail(res, 400, "Informe nome, e-mail válido e senha inicial (mínimo 8 caracteres).");
      const dup = await rows("profiles", `&email=eq.${enc(email)}&limit=1`);
      if (dup.length) return fail(res, 409, "Já existe uma conta cadastrada com este e-mail.");
      const phone = clean(body.phone);
      const userId = await createAuthUser({ email, password, fullName, phone: phone ?? undefined, role: "familiar" });
      const familyId = crypto.randomUUID(), now = iso();
      try {
        await adminRest("family_members", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          id: familyId, profile_id: userId, full_name: fullName, relationship: clean(body.relationship),
          phone, email, status: "ativo", is_demo: false, created_at: now, updated_at: now,
        }) });
        if (clean(body.patientId)) {
          const permissions = asBody(body.permissions);
          await adminRest("patient_family_links", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
            patient_id: body.patientId, family_member_id: familyId,
            can_view_schedule: permissions.canViewSchedule !== false,
            can_view_attendance: permissions.canViewAttendance !== false,
            can_view_care_records: permissions.canViewCareRecords !== false,
            can_view_vital_signs: permissions.canViewVitalSigns !== false,
            can_view_incidents: permissions.canViewIncidents !== false,
            can_view_documents: permissions.canViewDocuments !== false,
          }) });
        }
      } catch (e) {
        const cfg = (await import("../supabase-api.ts")).supabaseConfig();
        await fetch(`${cfg.url}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` } }).catch(() => undefined);
        throw e;
      }
      await audit(profile, "FAMILY_CREATED", "family_members", familyId, fullName);
      const result = await rows("family_members", `&id=eq.${enc(familyId)}&limit=1`);
      return res.status(201).json({ familyMember: result[0] });
    }
    const familyStatus = route.match(/^\/family-members\/([^/]+)\/status$/);
    if (familyStatus && method === "PATCH") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode alterar familiares.");
      const id = familyStatus[1]!;
      const current = await rows("family_members", `&id=eq.${enc(id)}&limit=1`);
      if (!current[0]) return fail(res, 404, "Familiar não encontrado.");
      const status = body.status === "suspenso" ? "suspenso" : "ativo";
      const now = iso();
      await adminRest(`family_members?id=eq.${enc(id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status, updated_at: now }) });
      await adminRest(`profiles?id=eq.${enc(current[0].profile_id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: status === "ativo" ? "ativo" : "inativo", updated_at: now }) });
      await audit(profile, status === "ativo" ? "FAMILY_REACTIVATED" : "FAMILY_SUSPENDED", "family_members", id, current[0].full_name);
      return res.status(200).json({ status });
    }
    const familyRemoval = route.match(/^\/family-members\/([^/]+)$/);
    if (familyRemoval && method === "DELETE") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode remover familiares.");
      const id = familyRemoval[1]!;
      const current = await rows("family_members", `&id=eq.${enc(id)}&deleted_at=is.null&limit=1`);
      if (!current[0]) return fail(res, 404, "Familiar não encontrado ou já removido.");
      const now = iso();
      await adminRest(`family_members?id=eq.${enc(id)}&deleted_at=is.null`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "suspenso", deleted_at: now, updated_at: now }),
      });
      await adminRest(`profiles?id=eq.${enc(current[0].profile_id)}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "inativo", deleted_at: now, updated_at: now }),
      });
      await audit(profile, "FAMILY_REMOVED", "family_members", id, String(current[0].full_name) + " — cadastro removido; vínculos e histórico preservados.");
      return res.status(200).json({ message: "Cadastro removido. Os vínculos e históricos foram preservados." });
    }

    if (route === "/family-links" && (method === "PUT" || method === "DELETE")) {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode gerenciar vínculos familiares.");
      const familyMemberId = clean(body.familyMemberId), patientId = clean(body.patientId);
      if (!familyMemberId || !patientId) return fail(res, 400, "Familiar e paciente são obrigatórios.");
      if (method === "DELETE") {
        await adminRest(`patient_family_links?family_member_id=eq.${enc(familyMemberId)}&patient_id=eq.${enc(patientId)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        await audit(profile, "FAMILY_LINK_REMOVED", "patient_family_links", familyMemberId + ":" + patientId);
        return res.status(200).json({ ok: true });
      }
      const values = {
        family_member_id: familyMemberId, patient_id: patientId,
        can_view_schedule: body.canViewSchedule === true, can_view_attendance: body.canViewAttendance === true,
        can_view_care_records: body.canViewCareRecords === true, can_view_vital_signs: body.canViewVitalSigns === true,
        can_view_incidents: body.canViewIncidents === true, can_view_documents: body.canViewDocuments === true,
        updated_at: iso(),
      };
      await adminRest("patient_family_links?on_conflict=patient_id,family_member_id", {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(values),
      });
      await audit(profile, "FAMILY_PERMISSIONS_UPDATED", "patient_family_links", familyMemberId + ":" + patientId);
      return res.status(200).json({ ok: true });
    }

    // SHIFT ABSENCE REQUESTS
    if (route === "/shift-absence-requests" && method === "POST") {
      if (profile.role !== "profissional" || !profile.professionalId) return fail(res, 403, "Esta solicitação está disponível somente para profissionais vinculados a plantões.");
      const shiftId = clean(body.shiftId), reason = clean(body.reason);
      if (!shiftId || !reason || reason.length < 5) return fail(res, 400, "Informe o plantão e descreva o motivo da impossibilidade.");
      if (reason.length > 1000) return fail(res, 400, "O motivo deve ter até 1.000 caracteres.");
      const shift = (await rows("shifts", `&id=eq.${enc(shiftId)}&or=(replacement_professional_id.eq.${enc(profile.professionalId)},and(replacement_professional_id.is.null,professional_id.eq.${enc(profile.professionalId)}))&limit=1`))[0];
      if (!shift) return fail(res, 404, "Plantão não encontrado ou não atribuído a você.");
      if (!["agendado", "substituido"].includes(shift.status)) return fail(res, 409, "A solicitação só pode ser feita para plantões agendados, antes do check-in.");
      const attendance = await rows("shift_attendance", `&shift_id=eq.${enc(shiftId)}&check_in_at=not.is.null&limit=1`);
      if (attendance.length) return fail(res, 409, "Este plantão já possui check-in registrado.");
      const pending = await rows("shift_absence_requests", `&shift_id=eq.${enc(shiftId)}&status=eq.pendente&limit=1`);
      if (pending.length) return fail(res, 409, "Já existe uma solicitação aguardando análise da Gestão.");
      const now = iso(), id = crypto.randomUUID();
      await adminRest("shift_absence_requests", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
        id, shift_id: shiftId, professional_id: profile.professionalId, requested_by_profile_id: profile.id, reason, status: "pendente", created_at: now, updated_at: now,
      }) });
      const patient = (await rows("patients", `&id=eq.${enc(shift.patient_id)}&limit=1`))[0];
      const managers = await rows("profiles", "&role=eq.gestao&status=eq.ativo");
      for (const manager of managers) await notify(manager.id, null, shift.patient_id, "solicitacao_ausencia_plantao", "Solicitação de ausência em plantão",
        `${profile.fullName} informou que não poderá comparecer ao plantão de ${patient?.full_name ?? "paciente"} em ${new Date(shift.start_at).toLocaleString("pt-BR")}.`);
      await audit(profile, "SHIFT_ABSENCE_REQUESTED", "shift_absence_requests", id, `Plantão ${shiftId} · ${reason}`);
      return res.status(201).json({ request: { id, shift_id: shiftId, status: "pendente", reason } });
    }
    const absenceRequestMatch = route.match(/^\/shift-absence-requests\/([^/]+)$/);
    if (absenceRequestMatch && method === "PATCH") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode analisar solicitações de ausência.");
      const id = absenceRequestMatch[1]!;
      const decision = clean(body.status);
      if (!["aprovada", "recusada"].includes(String(decision))) return fail(res, 400, "Informe se a solicitação será aprovada ou recusada.");
      const request = (await rows("shift_absence_requests", `&id=eq.${enc(id)}&limit=1`))[0];
      if (!request) return fail(res, 404, "Solicitação não encontrada.");
      if (request.status !== "pendente") return fail(res, 409, "Esta solicitação já foi analisada.");
      const shift = (await rows("shifts", `&id=eq.${enc(request.shift_id)}&limit=1`))[0];
      if (!shift) return fail(res, 404, "Plantão não encontrado.");
      if (decision === "aprovada") {
        const activeProfessionalId = shift.replacement_professional_id || shift.professional_id;
        if (activeProfessionalId !== request.professional_id || !["agendado", "substituido"].includes(shift.status)) return fail(res, 409, "O plantão foi alterado ou já não está agendado para este profissional. Atualize a escala antes de analisar.");
        const attendance = await rows("shift_attendance", `&shift_id=eq.${enc(shift.id)}&check_in_at=not.is.null&limit=1`);
        if (attendance.length) return fail(res, 409, "Não é possível liberar um plantão que já possui check-in.");
        await adminRest(`shifts?id=eq.${enc(shift.id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          professional_id: null, replacement_professional_id: null, status: "descoberto",
          notes: [clean(shift.notes), "Plantão liberado após aprovação de solicitação de ausência."].filter(Boolean).join(" · "), updated_at: iso(),
        }) });
      }
      const now = iso();
      await adminRest(`shift_absence_requests?id=eq.${enc(id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
        status: decision, reviewed_by_profile_id: profile.id, reviewed_at: now, review_notes: clean(body.reviewNotes), updated_at: now,
      }) });
      const pro = (await rows("professionals", `&id=eq.${enc(request.professional_id)}&limit=1`))[0];
      if (pro?.profile_id) await notify(pro.profile_id, "profissional", shift.patient_id,
        decision === "aprovada" ? "solicitacao_ausencia_aprovada" : "solicitacao_ausencia_recusada",
        decision === "aprovada" ? "Solicitação de ausência aprovada" : "Solicitação de ausência não aprovada",
        decision === "aprovada" ? "A Gestão aprovou sua solicitação. O plantão foi liberado para substituição." : "A Gestão não aprovou sua solicitação de ausência. O plantão permanece na sua escala.");
      await audit(profile, decision === "aprovada" ? "SHIFT_ABSENCE_APPROVED" : "SHIFT_ABSENCE_REJECTED", "shift_absence_requests", id, `Plantão ${shift.id}${clean(body.reviewNotes) ? " · " + clean(body.reviewNotes) : ""}`);
      return res.status(200).json({ request: { id, status: decision }, shiftReleased: decision === "aprovada" });
    }

    // SHIFTS / SCHEDULE
    if (route === "/shifts" && method === "GET") {
      let shifts: Row[] = [];
      if (profile.role === "gestao") shifts = await rows("shifts", "&order=start_at.asc");
      else if (profile.role === "profissional") {
        shifts = await rows("shifts", `&or=(replacement_professional_id.eq.${enc(profile.professionalId!)},and(replacement_professional_id.is.null,professional_id.eq.${enc(profile.professionalId!)}))&status=neq.cancelado&order=start_at.asc`);
      } else {
        const ids = await familyPatientIds(profile.familyMemberId!);
        if (ids.length) shifts = await rows("shifts", `&patient_id=in.(${ids.map(enc).join(",")})&status=neq.cancelado&order=start_at.asc`);
      }
      const [enriched, attendance, patients, professionals] = await Promise.all([
        addNames(shifts), rows("shift_attendance", ""), rows("patients", ""), rows("professionals", ""),
      ]);
      const attMap = new Map(attendance.map(x => [x.shift_id, x]));
      const pMap = new Map(patients.map(x => [x.id, x]));
      const prMap = new Map(professionals.map(x => [x.id, x]));
      const absenceRequests = await rows("shift_absence_requests", "&order=created_at.desc");
      const absenceByShift = new Map<string, Row>();
      for (const request of absenceRequests) if (!absenceByShift.has(request.shift_id)) absenceByShift.set(request.shift_id, request);
      const output = enriched.map(s => {
        const a = attMap.get(s.id) ?? {};
        const canAttendance = true;
        const absence = absenceByShift.get(s.id);
        return {
          ...s, absence_request: absence ? { id: absence.id, status: absence.status, reason: absence.reason, professional_id: absence.professional_id, created_at: absence.created_at } : null,
          patient_name: pMap.get(s.patient_id)?.full_name ?? s.patient_name,
          patient_address: profile.role === "profissional" ? pMap.get(s.patient_id)?.address : undefined,
          professional_name: prMap.get(s.professional_id)?.full_name ?? null,
          professional_category: prMap.get(s.professional_id)?.category ?? null,
          replacement_name: prMap.get(s.replacement_professional_id)?.full_name ?? null,
          check_in_at: canAttendance ? a.check_in_at ?? null : null,
          check_out_at: canAttendance ? a.check_out_at ?? null : null,
          attendance_professional_id: canAttendance ? a.professional_id ?? null : null,
          attendance_professional_name: canAttendance
            ? prMap.get(a.professional_id)?.full_name ?? null
            : null,
          professional_confirmed_at: s.professional_confirmed_at ?? null,
          professional_confirmation_requested_at: s.professional_confirmation_requested_at ?? null,
          check_in_lat: profile.role === "gestao" ? a.check_in_lat ?? null : undefined,
          check_in_lng: profile.role === "gestao" ? a.check_in_lng ?? null : undefined,
          check_out_lat: profile.role === "gestao" ? a.check_out_lat ?? null : undefined,
          check_out_lng: profile.role === "gestao" ? a.check_out_lng ?? null : undefined,
          check_in_address: canAttendance ? a.check_in_address ?? null : null,
          check_out_address: canAttendance ? a.check_out_address ?? null : null,
          check_in_location_note: canAttendance ? a.check_in_location_note ?? null : null,
          check_out_location_note: canAttendance ? a.check_out_location_note ?? null : null,
          final_notes: canAttendance ? a.final_notes ?? null : null,
          delay_minutes: canAttendance ? a.delay_minutes ?? 0 : 0,
        };
      }).filter(Boolean);
      return res.status(200).json({ shifts: output });
    }
    const confirmShift = route.match(/^\/shifts\/([^/]+)\/confirm$/);
    if (confirmShift && method === "PATCH") {
      if (profile.role !== "profissional" || !profile.professionalId) return fail(res, 403, "Somente o profissional escalado pode confirmar presença.");
      const shift = (await rows("shifts", `&id=eq.${enc(confirmShift[1]!)}&or=(replacement_professional_id.eq.${enc(profile.professionalId)},and(replacement_professional_id.is.null,professional_id.eq.${enc(profile.professionalId)}))&limit=1`))[0];
      if (!shift || shift.status !== "agendado" || new Date(shift.start_at) <= new Date()) return fail(res, 404, "Plantão futuro agendado não encontrado.");
      if (shift.professional_id !== profile.professionalId && shift.replacement_professional_id !== profile.professionalId) return fail(res, 403, "Este plantão não pertence à sua escala.");
      const confirmedAt = iso();
      await adminRest(`shifts?id=eq.${enc(shift.id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ professional_confirmed_at: confirmedAt, updated_at: confirmedAt }) });
      const managers = await rows("profiles", "&role=eq.gestao&status=eq.ativo");
      const patient = (await rows("patients", `&id=eq.${enc(shift.patient_id)}&limit=1`))[0];
      for (const manager of managers) await notify(manager.id, "gestao", shift.patient_id, "confirmacao_plantao_recebida", "Presença confirmada", `${profile.fullName} confirmou o plantão de ${patient?.full_name ?? "Paciente"}.`);
      await audit(profile, "SHIFT_PRESENCE_CONFIRMED", "shifts", shift.id);
      return res.status(200).json({ confirmedAt });
    }

    if (route === "/shifts" && method === "POST") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode criar escalas.");
      const patientId = clean(body.patientId), startAt = clean(body.startAt), endAt = clean(body.endAt);
      if (!patientId || !startAt || !endAt || new Date(endAt) <= new Date(startAt)) return fail(res, 400, "Informe paciente e horários válidos.");
      const professionalId = clean(body.professionalId);
      const shiftType = ["12x36","24h","personalizado"].includes(body.shiftType) ? body.shiftType : "personalizado";
      if (professionalId) {
        const conflicts = await rows("shifts", `&or=(professional_id.eq.${enc(professionalId)},replacement_professional_id.eq.${enc(professionalId)})&status=neq.cancelado&start_at=lt.${enc(endAt)}&end_at=gt.${enc(startAt)}`);
        if (conflicts.length) return fail(res, 409, "Conflito de horário: este profissional já possui plantão nesse intervalo.");
      }
      const now = iso(), id = crypto.randomUUID();
      await adminRest("shifts", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
        id, patient_id: patientId, professional_id: professionalId, shift_type: shiftType, start_at: startAt, end_at: endAt,
        status: professionalId ? "agendado" : "descoberto", notes: clean(body.notes), created_at: now, updated_at: now,
      }) });
      if (professionalId) {
        await adminRest("professional_patient_assignments?on_conflict=professional_id,patient_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({
          professional_id: professionalId, patient_id: patientId, is_primary: false, active: true, updated_at: now,
        }) });
        const pros = await rows("professionals", `&id=eq.${enc(professionalId)}&limit=1`);
        const pats = await rows("patients", `&id=eq.${enc(patientId)}&limit=1`);
        if (pros[0]?.profile_id) await notify(pros[0].profile_id, "profissional", patientId, "novo_plantao", "Novo plantão escalado", `Você foi escalado para ${pats[0]?.full_name ?? "paciente"} (${shiftType}).`);
      }
      await audit(profile, "SHIFT_CREATED", "shifts", id, String(shiftType));
      const result = await rows("shifts", `&id=eq.${enc(id)}&limit=1`);
      return res.status(201).json({ shift: result[0] });
    }
    const shiftMatch = route.match(/^\/shifts\/([^/]+)$/);
    if (shiftMatch && method === "PATCH") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode editar escalas.");
      const id = shiftMatch[1]!;
      const existing = (await rows("shifts", `&id=eq.${enc(id)}&limit=1`))[0];
      if (!existing) return fail(res, 404, "Plantão não encontrado.");
      const professionalId = body.professionalId !== undefined ? clean(body.professionalId) : existing.professional_id;
      const replacementId = clean(body.replacementProfessionalId);
      const startAt = clean(body.startAt) ?? existing.start_at, endAt = clean(body.endAt) ?? existing.end_at;
      const activeProf = replacementId ?? professionalId;
      if (activeProf && !["cancelado","falta"].includes(String(body.status ?? existing.status))) {
        const conflicts = await rows("shifts", `&id=neq.${enc(id)}&or=(professional_id.eq.${enc(activeProf)},replacement_professional_id.eq.${enc(activeProf)})&status=neq.cancelado&start_at=lt.${enc(endAt)}&end_at=gt.${enc(startAt)}`);
        if (conflicts.length) return fail(res, 409, "Conflito de horário detectado com outro plantão.");
      }
      const requestedStatus = clean(body.status) ?? existing.status ?? (activeProf ? "agendado" : "descoberto");
      const allowedStatuses = ["agendado", "em_andamento", "concluido", "descoberto", "falta", "substituido", "cancelado"];
      if (!allowedStatuses.includes(String(requestedStatus))) return fail(res, 400, "Situação de plantão inválida.");
      if (replacementId && professionalId && replacementId === professionalId) return fail(res, 400, "O substituto deve ser diferente do profissional titular.");
      const currentResponsibleId = existing.replacement_professional_id || existing.professional_id;
      if (activeProf !== currentResponsibleId) {
        const attendance = (await rows("shift_attendance", `&shift_id=eq.${enc(id)}&check_in_at=not.is.null&limit=1`))[0];
        if (attendance) return fail(res, 409, "Não é possível trocar o responsável depois do check-in. Preserve o registro de presença e solicite à Gestão uma tratativa específica.");
      }
      if (existing.status === "concluido" && requestedStatus !== "concluido") return fail(res, 409, "Um plantão concluído pelo check-out não pode ser reaberto por esta tela.");
      if (requestedStatus === "em_andamento" || requestedStatus === "concluido") {
        const attendance = (await rows("shift_attendance", `&shift_id=eq.${enc(id)}&limit=1`))[0];
        if (!attendance?.check_in_at) return fail(res, 409, "O plantão só pode avançar após um check-in registrado pelo profissional.");
        if (requestedStatus === "concluido" && !attendance.check_out_at) return fail(res, 409, "O plantão só pode ser concluído após o check-out registrado pelo profissional.");
        if (requestedStatus === "em_andamento" && attendance.check_out_at) return fail(res, 409, "Este plantão já possui check-out registrado.");
      }
      const status = String(requestedStatus);
      await adminRest(`shifts?id=eq.${enc(id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
        professional_id: professionalId, replacement_professional_id: replacementId, start_at: startAt, end_at: endAt,
        status, notes: body.notes !== undefined ? clean(body.notes) : existing.notes,
        professional_confirmed_at: activeProf !== (existing.replacement_professional_id || existing.professional_id) ? null : existing.professional_confirmed_at ?? null,
        professional_confirmation_requested_at: activeProf !== (existing.replacement_professional_id || existing.professional_id) ? null : existing.professional_confirmation_requested_at ?? null,
        updated_at: iso(),
      }) });
      if (activeProf) await adminRest("professional_patient_assignments?on_conflict=professional_id,patient_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({
        professional_id: activeProf, patient_id: existing.patient_id, is_primary: false, active: true, updated_at: iso(),
      }) });
      await audit(profile, "SHIFT_UPDATED", "shifts", id, status);
      const patient = (await rows("patients", `&id=eq.${enc(existing.patient_id)}&limit=1`))[0];
      const oldProfessionalIds = [existing.replacement_professional_id, existing.professional_id].filter(Boolean);
      const newProfessional = activeProf ? (await rows("professionals", `&id=eq.${enc(activeProf)}&limit=1`))[0] : null;
      const oldProfessionalProfiles = oldProfessionalIds.length ? await rows("professionals", `&id=in.(${oldProfessionalIds.map(enc).join(",")})`) : [];
      const changedMessage = `${patient?.full_name ?? "Paciente"} · ${new Date(startAt).toLocaleString("pt-BR")} · ${status === "cancelado" ? "plantão cancelado" : "escala atualizada pela Gestão"}.`;
      if (newProfessional?.profile_id) await notify(newProfessional.profile_id, "profissional", existing.patient_id, "plantao_atualizado", "Atualização na sua escala", changedMessage);
      for (const oldPro of oldProfessionalProfiles) {
        if (oldPro.profile_id && oldPro.id !== activeProf) await notify(oldPro.profile_id, "profissional", existing.patient_id, "plantao_removido", "Alteração na sua escala", `O plantão de ${patient?.full_name ?? "Paciente"} foi reatribuído ou removido pela Gestão.`);
      }
      const result = await rows("shifts", `&id=eq.${enc(id)}&limit=1`);
      return res.status(200).json({ shift: result[0] });
    }

    // SERVER-TIMESTAMPED CHECK-IN / CHECK-OUT
    if (route === "/attendance/check-in" && method === "POST") {
      if (profile.role !== "profissional" || !profile.professionalId) return fail(res, 403, "Somente profissionais podem registrar check-in.");
      const shiftId = clean(body.shiftId);
      if (!shiftId) return fail(res, 400, "Plantão não especificado.");
      const shift = (await rows("shifts", `&id=eq.${enc(shiftId)}&or=(replacement_professional_id.eq.${enc(profile.professionalId)},and(replacement_professional_id.is.null,professional_id.eq.${enc(profile.professionalId)}))&limit=1`))[0];
      if (!shift) return fail(res, 404, "Plantão não encontrado ou não atribuído a você.");
      if (["cancelado","concluido","falta"].includes(shift.status)) return fail(res, 400, "Este plantão não permite novo check-in.");
      const existing = (await rows("shift_attendance", `&shift_id=eq.${enc(shiftId)}&limit=1`))[0];
      if (existing?.check_in_at) return fail(res, 409, "Check-in já registrado para este plantão.");
      const hasCoords = typeof body.lat === "number" && typeof body.lng === "number";
      if (!hasCoords && !clean(body.address) && !clean(body.locationNote)) return fail(res, 400, "Informe o endereço do local ou uma justificativa se a localização não estiver disponível.");
      const now = iso(), delay = Math.max(0, Math.round((Date.now() - new Date(shift.start_at).getTime()) / 60000));
      const values = { shift_id: shiftId, professional_id: profile.professionalId, patient_id: shift.patient_id,
        check_in_at: now, check_in_lat: hasCoords ? body.lat : null, check_in_lng: hasCoords ? body.lng : null,
        check_in_address: clean(body.address), check_in_location_note: clean(body.locationNote) ?? (hasCoords ? "Localização capturada no check-in" : null),
        delay_minutes: delay, created_at: now, updated_at: now };
      if (existing) await adminRest(`shift_attendance?id=eq.${enc(existing.id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(values) });
      else await adminRest("shift_attendance", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(values) });
      await adminRest(`shifts?id=eq.${enc(shiftId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "em_andamento", updated_at: now }) });
      await audit(profile, "SHIFT_CHECK_IN", "shift_attendance", shiftId);
      const [managers, patient] = await Promise.all([
        rows("profiles", "&role=eq.gestao&status=eq.ativo"),
        rows("patients", `&id=eq.${enc(shift.patient_id)}&limit=1`),
      ]);
      const patientName = patient[0]?.full_name ?? "Paciente";
      for (const manager of managers) await notify(manager.id, "gestao", shift.patient_id, "checkin_registrado", "Check-in realizado", `${profile.fullName} iniciou o plantão de ${patientName}.`);
      await notify(profile.id, "profissional", shift.patient_id, "checkin_confirmado", "Check-in registrado", `Seu check-in para ${patientName} foi registrado com sucesso.`);
      return res.status(200).json({ checkInAt: now });
    }
    if (route === "/attendance/check-out" && method === "POST") {
      if (profile.role !== "profissional" || !profile.professionalId) return fail(res, 403, "Somente profissionais podem registrar check-out.");
      const shiftId = clean(body.shiftId);
      if (!shiftId) return fail(res, 400, "Plantão não especificado.");
      const shift = (await rows("shifts", `&id=eq.${enc(shiftId)}&or=(replacement_professional_id.eq.${enc(profile.professionalId)},and(replacement_professional_id.is.null,professional_id.eq.${enc(profile.professionalId)}))&limit=1`))[0];
      if (!shift) return fail(res, 404, "Plantão não encontrado ou não atribuído a você.");
      const att = (await rows("shift_attendance", `&shift_id=eq.${enc(shiftId)}&limit=1`))[0];
      if (shift.status !== "em_andamento") return fail(res, 409, "O check-out só pode ser registrado em um plantão que esteja em andamento. Plantões cancelados, descobertos ou marcados como falta não podem ser concluídos.");
      if (!att?.check_in_at) return fail(res, 400, "É necessário realizar o check-in antes do check-out.");
      if (att.professional_id !== profile.professionalId) return fail(res, 403, "O check-in deste plantão foi realizado por outro profissional. Somente o profissional que registrou a entrada pode concluir este atendimento.");
      if (att.check_out_at) return fail(res, 409, "Check-out já registrado para este plantão.");
      const now = iso(), hasCoords = typeof body.lat === "number" && typeof body.lng === "number";
      await adminRest(`shift_attendance?id=eq.${enc(att.id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
        check_out_at: now, check_out_lat: hasCoords ? body.lat : null, check_out_lng: hasCoords ? body.lng : null,
        check_out_address: clean(body.address),
        check_out_location_note: clean(body.locationNote) ?? (hasCoords ? "Localização capturada no check-out" : "Localização não capturada"),
        final_notes: clean(body.finalNotes), updated_at: now,
      }) });
      await adminRest(`shifts?id=eq.${enc(shiftId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "concluido", updated_at: now }) });
      if (clean(body.handoverSummary)) await adminRest("handovers", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
        shift_id: shiftId, patient_id: shift.patient_id, from_professional_id: profile.professionalId,
        summary: clean(body.handoverSummary), pending_tasks: clean(body.handoverPending), medication_alerts: clean(body.handoverMeds),
      }) });
      await audit(profile, "SHIFT_CHECK_OUT", "shift_attendance", shiftId);
      const [managers, patient] = await Promise.all([
        rows("profiles", "&role=eq.gestao&status=eq.ativo"),
        rows("patients", `&id=eq.${enc(shift.patient_id)}&limit=1`),
      ]);
      const patientName = patient[0]?.full_name ?? "Paciente";
      for (const manager of managers) await notify(manager.id, "gestao", shift.patient_id, "checkout_registrado", "Check-out realizado", `${profile.fullName} encerrou o plantão de ${patientName}.`);
      await notify(profile.id, "profissional", shift.patient_id, "checkout_confirmado", "Check-out registrado", `Seu check-out para ${patientName} foi registrado com sucesso.`);
      return res.status(200).json({ checkOutAt: now });
    }


    // CARE RECORDS
    if (route === "/care-records" && method === "GET") {
      const patientFilter = clean(req.query?.patientId);
      let data = await rows("care_records", "&order=created_at.desc");
      if (profile.role === "profissional") {
        const allowed = new Set<string>();
        const [assignments, assignedShifts] = await Promise.all([
          rows("professional_patient_assignments", `&professional_id=eq.${enc(profile.professionalId!)}&active=eq.true`),
          rows("shifts", `&or=(professional_id.eq.${enc(profile.professionalId!)},replacement_professional_id.eq.${enc(profile.professionalId!)})&status=neq.cancelado`),
        ]);
        assignments.forEach(x => allowed.add(x.patient_id));
        assignedShifts.forEach(x => allowed.add(x.patient_id));
        data = data.filter(x => allowed.has(x.patient_id));
      } else if (profile.role === "familiar") {
        const links = await rows("patient_family_links", `&family_member_id=eq.${enc(profile.familyMemberId!)}`);
        const allowed = new Set(links.map(x => x.patient_id));
        data = data.filter(x => allowed.has(x.patient_id));
      }
      if (patientFilter) data = data.filter(x => x.patient_id === patientFilter);
      const [patients, pros] = await Promise.all([rows("patients",""), rows("professionals","")]);
      const pMap = new Map(patients.map(x => [x.id,x.full_name]));
      const prMap = new Map(pros.map(x => [x.id,x.full_name]));
      return res.status(200).json({ records: data.map(x => ({ ...x, patient_name:pMap.get(x.patient_id) ?? null, professional_name:prMap.get(x.professional_id) ?? null, professional_category:pros.find(p=>p.id===x.professional_id)?.category ?? null })) });
    }
    if (route === "/care-records" && method === "POST") {
      if (profile.role !== "profissional" || !profile.professionalId) return fail(res,403,"Somente profissionais podem registrar atendimentos.");
      const patientId = clean(body.patientId), title = clean(body.title), textContent = clean(body.content);
      if (!patientId || !title || !textContent) return fail(res,400,"Paciente, título e descrição são obrigatórios.");
      if (!await professionalCanPatient(profile.professionalId,patientId)) return fail(res,403,"Você não está vinculado a este paciente.");
      const isNursing = Boolean(body.isNursingProcedure) || body.recordType === "enfermagem";
      if (isNursing && profile.professionalCategory === "cuidador") return fail(res,403,"Cuidadores não podem registrar procedimentos exclusivos da equipe de enfermagem.");
      const valid = ["evolucao","alimentacao_hidratacao","eliminacoes","enfermagem","retificacao"];
      const now = iso(), id = crypto.randomUUID();
      const pat = (await rows("patients",`&id=eq.${enc(patientId)}&limit=1`))[0];
      if (!pat) return fail(res,404,"Paciente não encontrado.");

      // A evolução deve apontar para um plantão realmente atribuído ao profissional
      // (incluindo substituto). Se o cliente antigo não enviar shiftId, só inferimos
      // quando houver exatamente um plantão recente compatível.
      let linkedShiftId = clean(body.shiftId);
      const professionalShiftFilter = `&patient_id=eq.${enc(patientId)}&or=(replacement_professional_id.eq.${enc(profile.professionalId)},and(replacement_professional_id.is.null,professional_id.eq.${enc(profile.professionalId)}))&status=neq.cancelado&is_demo=eq.false`;
      if (linkedShiftId) {
        const linkedShift = (await rows("shifts", `&id=eq.${enc(linkedShiftId)}${professionalShiftFilter}&limit=1`))[0];
        if (!linkedShift) return fail(res,400,"O plantão selecionado não pertence a este paciente ou não está atribuído a você.");
      } else {
        const recentCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const candidates = await rows("shifts", `${professionalShiftFilter}&start_at=lte.${enc(now)}&end_at=gte.${enc(recentCutoff)}&order=start_at.desc&limit=3`);
        if (candidates.length === 1) linkedShiftId = candidates[0].id;
        else if (candidates.length > 1) return fail(res,409,"Há mais de um plantão recente para este paciente. Selecione o plantão correspondente antes de salvar a evolução.");
      }

      const record = {
        id, patient_id:patientId, professional_id:profile.professionalId, shift_id:linkedShiftId,
        record_type:valid.includes(body.recordType) ? body.recordType : "evolucao",
        title, content:textContent, feeding_status:clean(body.feedingStatus),
        hydration_ml:typeof body.hydrationMl==="number" ? body.hydrationMl : null,
        elimination_notes:clean(body.eliminationNotes), is_nursing_procedure:isNursing,
        released_to_family:true, is_finalized:true, parent_record_id:clean(body.parentRecordId),
        is_demo:false, created_at:now, updated_at:now,
      };
      await adminRest("care_records",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(record)});
      await audit(profile,body.parentRecordId?"CARE_RECORD_AMENDMENT":"CARE_RECORD_CREATED","care_records",id,title);
      const managers = await rows("profiles","&role=eq.gestao&status=eq.ativo");
      for (const manager of managers) await notify(manager.id,"gestao",patientId,"novo_registro","Novo registro de atendimento",`${profile.fullName} registrou "${title}" para ${pat.full_name}.`);
      await notify(profile.id, "profissional", patientId, "registro_confirmado", "Registro salvo", `Seu registro "${title}" para ${pat.full_name} foi salvo no prontuário.`);
      return res.status(201).json({ record });
    }
    const releaseCare = route.match(/^\/care-records\/([^/]+)\/release$/);
    if (releaseCare && method === "PATCH") {
      if (profile.role !== "gestao") return fail(res,403,"Apenas a Gestão pode liberar registros.");
      const id=releaseCare[1]!, released=body.releasedToFamily===true;
      await adminRest(`care_records?id=eq.${enc(id)}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({released_to_family:released,updated_at:iso()})});
      await audit(profile,released?"CARE_RECORD_RELEASED":"CARE_RECORD_HIDDEN","care_records",id);
      return res.status(200).json({releasedToFamily:released});
    }

    const immutableCareRecordId = path[0] === "care-records" && path.length === 2 ? path[1] : null;
    if (immutableCareRecordId && (method === "PUT" || method === "DELETE")) {
      return fail(res, 403, "Registros de atendimento finalizados são imutáveis. Utilize uma retificação vinculada.");
    }

    // VITAL SIGNS
    if (route === "/vital-signs" && method === "GET") {
      const patientFilter=clean(req.query?.patientId);
      let data=await rows("vital_signs","&order=created_at.desc");
      if(profile.role==="profissional"){
        const [assignments,assignedShifts]=await Promise.all([
          rows("professional_patient_assignments",`&professional_id=eq.${enc(profile.professionalId!)}&active=eq.true`),
          rows("shifts",`&or=(professional_id.eq.${enc(profile.professionalId!)},replacement_professional_id.eq.${enc(profile.professionalId!)})&status=neq.cancelado`)
        ]);
        const allowed=new Set([...assignments,...assignedShifts].map(x=>x.patient_id));
        data=data.filter(x=>allowed.has(x.patient_id));
      } else if(profile.role==="familiar"){
        const links=await rows("patient_family_links",`&family_member_id=eq.${enc(profile.familyMemberId!)}`);
        const allowed=new Set(links.map(x=>x.patient_id));
        data=data.filter(x=>allowed.has(x.patient_id));
      }
      if(patientFilter)data=data.filter(x=>x.patient_id===patientFilter);
      const [patients,pros]=await Promise.all([rows("patients",""),rows("professionals","")]);
      return res.status(200).json({vitals:data.map(x=>({...x,patient_name:patients.find(p=>p.id===x.patient_id)?.full_name??null,professional_name:pros.find(p=>p.id===x.professional_id)?.full_name??null}))});
    }
    if(route==="/vital-signs"&&method==="POST"){
      if(profile.role!=="profissional"||!profile.professionalId)return fail(res,403,"Somente profissionais podem registrar sinais vitais.");
      const patientId=clean(body.patientId);
      if(!patientId)return fail(res,400,"Selecione o paciente.");
      if(!await professionalCanPatient(profile.professionalId,patientId))return fail(res,403,"Você não está vinculado a este paciente.");
      
      const now=iso(),id=crypto.randomUUID();
      const vital={id,patient_id:patientId,professional_id:profile.professionalId,shift_id:clean(body.shiftId),
        blood_pressure:clean(body.bloodPressure),heart_rate:body.heartRate?Number(body.heartRate):null,
        temperature:body.temperature?Number(body.temperature):null,oxygen_saturation:body.oxygenSaturation?Number(body.oxygenSaturation):null,
        respiratory_rate:body.respiratoryRate?Number(body.respiratoryRate):null,capillary_glucose:body.capillaryGlucose?Number(body.capillaryGlucose):null,
        notes:clean(body.notes),released_to_family:true,is_finalized:true,is_demo:false,created_at:now,updated_at:now};
      await adminRest("vital_signs",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(vital)});
      await audit(profile,"VITAL_SIGNS_CREATED","vital_signs",id);
      const [managers, patient] = await Promise.all([
        rows("profiles", "&role=eq.gestao&status=eq.ativo"),
        rows("patients", `&id=eq.${enc(patientId)}&limit=1`),
      ]);
      const patientName = patient[0]?.full_name ?? "Paciente";
      for (const manager of managers) await notify(manager.id, "gestao", patientId, "sinais_vitais_registrados", "Sinais vitais registrados", `${profile.fullName} registrou novos sinais vitais para ${patientName}.`);
      await notify(profile.id, "profissional", patientId, "sinais_vitais_confirmados", "Sinais vitais salvos", `Os sinais vitais de ${patientName} foram salvos no prontuário.`);
      return res.status(201).json({vital});
    }
    const releaseVital=route.match(/^\/vital-signs\/([^/]+)\/release$/);
    if(releaseVital&&method==="PATCH"){
      if(profile.role!=="gestao")return fail(res,403,"Apenas a Gestão pode liberar sinais vitais.");
      const id=releaseVital[1]!,released=body.releasedToFamily===true;
      await adminRest(`vital_signs?id=eq.${enc(id)}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({released_to_family:released,updated_at:iso()})});
      await audit(profile,released?"VITAL_SIGNS_RELEASED":"VITAL_SIGNS_HIDDEN","vital_signs",id);
      return res.status(200).json({releasedToFamily:released});
    }

    // INCIDENTS
    if(route==="/incidents"&&method==="GET"){
      let data=await rows("incidents","&order=created_at.desc");
      if(profile.role==="profissional"){
        const [assignments,assignedShifts]=await Promise.all([
          rows("professional_patient_assignments",`&professional_id=eq.${enc(profile.professionalId!)}&active=eq.true`),
          rows("shifts",`&or=(professional_id.eq.${enc(profile.professionalId!)},replacement_professional_id.eq.${enc(profile.professionalId!)})&status=neq.cancelado`)
        ]);
        const allowed=new Set([...assignments,...assignedShifts].map(x=>x.patient_id));data=data.filter(x=>allowed.has(x.patient_id));
      }else if(profile.role==="familiar"){
        const links=await rows("patient_family_links",`&family_member_id=eq.${enc(profile.familyMemberId!)}`);
        const allowed=new Set(links.map(x=>x.patient_id));data=data.filter(x=>allowed.has(x.patient_id));
      }
      const [patients,pros]=await Promise.all([rows("patients",""),rows("professionals","")]);
      return res.status(200).json({incidents:data.map(x=>({...x,patient_name:patients.find(p=>p.id===x.patient_id)?.full_name??null,professional_name:pros.find(p=>p.id===x.professional_id)?.full_name??null}))});
    }
    if(route==="/incidents"&&method==="POST"){
      if(!["gestao","profissional"].includes(profile.role))return fail(res,403,"Acesso não permitido.");
      const patientId=clean(body.patientId),title=clean(body.title),description=clean(body.description);
      if(!patientId||!title||!description)return fail(res,400,"Paciente, título e descrição são obrigatórios.");
      if(profile.role==="profissional"&&(!profile.professionalId||!await professionalCanPatient(profile.professionalId,patientId)))return fail(res,403,"Acesso negado a este paciente.");
      const now=iso(),id=crypto.randomUUID();
      const incident={id,patient_id:patientId,professional_id:profile.professionalId??null,shift_id:clean(body.shiftId),
        severity:clean(body.severity)??"media",title,description,action_taken:clean(body.actionTaken),status:"aberta",
        released_to_family:true,is_finalized:true,is_demo:false,created_at:now,updated_at:now};
      await adminRest("incidents",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(incident)});
      await audit(profile,"INCIDENT_CREATED","incidents",id,title);
      if (profile.role === "profissional") {
        const managers=await rows("profiles","&role=eq.gestao&status=eq.ativo");
        for(const manager of managers)await notify(manager.id,"gestao",patientId,"nova_ocorrencia","Nova ocorrência registrada",`${profile.fullName}: ${title}`);
      } else {
        const [assignments, shifts] = await Promise.all([
          rows("professional_patient_assignments", `&patient_id=eq.${enc(patientId)}&active=eq.true`),
          rows("shifts", `&patient_id=eq.${enc(patientId)}&status=neq.cancelado`),
        ]);
        const professionalIds = [...new Set([...assignments.map(x => x.professional_id), ...shifts.flatMap(x => [x.professional_id, x.replacement_professional_id])].filter(Boolean))];
        if (professionalIds.length) {
          const professionals = await rows("professionals", `&id=in.(${professionalIds.map(enc).join(",")})&status=eq.ativo`);
          for (const professional of professionals) if (professional.profile_id) await notify(professional.profile_id, "profissional", patientId, "ocorrencia_atualizada", "Atualização sobre paciente", `A Gestão registrou uma atualização relacionada a ${pat?.full_name ?? "um paciente vinculado"}.`);
        }
      }
      return res.status(201).json({incident});
    }

    const incidentId = path[0] === "incidents" && path.length === 2 ? path[1] : null;
    if (incidentId && method === "PATCH") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode atualizar ocorrências.");
      const id = incidentId;
      const existing = (await rows("incidents", `&id=eq.${enc(id)}&limit=1`))[0];
      if (!existing) return fail(res, 404, "Ocorrência não encontrada.");
      const status = ["aberta", "em_analise", "resolvida"].includes(String(body.status)) ? String(body.status) : "aberta";
      const released = body.releasedToFamily === true;
      await adminRest(`incidents?id=eq.${enc(id)}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status, resolution_notes: clean(body.resolutionNotes), released_to_family: released, updated_at: iso() }),
      });
      if (released) {
        const links = await rows("patient_family_links", `&patient_id=eq.${enc(existing.patient_id)}`);
        const familyIds = links.map(x => x.family_member_id).filter(Boolean);
        if (familyIds.length) {
          const members = await rows("family_members", `&id=in.(${familyIds.map(enc).join(",")})&status=eq.ativo`);
          for (const member of members) {
            if (member.profile_id) await notify(member.profile_id, "familiar", existing.patient_id, "ocorrencia_liberada", "Atualização de ocorrência", `Há uma atualização sobre a ocorrência "${existing.title}" referente ao paciente vinculado.`);
          }
        }
      }
      await audit(profile, "INCIDENT_UPDATED", "incidents", id, `Status: ${status} · Liberado família: ${released}`);
      const updated = (await rows("incidents", `&id=eq.${enc(id)}&limit=1`))[0];
      return res.status(200).json({ incident: updated });
    }

    // HANDOVERS
    if(route==="/handovers"&&method==="GET"){
      if(profile.role==="familiar")return fail(res,403,"Passagens de plantão são restritas à equipe.");
      let data=await rows("handovers","&order=created_at.desc");
      if(profile.role==="profissional"){
        const [assignments,assignedShifts]=await Promise.all([
          rows("professional_patient_assignments",`&professional_id=eq.${enc(profile.professionalId!)}&active=eq.true`),
          rows("shifts",`&or=(professional_id.eq.${enc(profile.professionalId!)},replacement_professional_id.eq.${enc(profile.professionalId!)})&status=neq.cancelado`)
        ]);
        const allowed=new Set([...assignments,...assignedShifts].map(x=>x.patient_id));data=data.filter(x=>allowed.has(x.patient_id));
      }
      const [patients,pros]=await Promise.all([rows("patients",""),rows("professionals","")]);
      return res.status(200).json({handovers:data.map(x=>({...x,patient_name:patients.find(p=>p.id===x.patient_id)?.full_name??null,from_professional_name:pros.find(p=>p.id===x.from_professional_id)?.full_name??null}))});
    }
    if(route==="/handovers"&&method==="POST"){
      if(profile.role!=="profissional"||!profile.professionalId)return fail(res,403,"Somente profissionais podem registrar passagem de plantão.");
      const shiftId=clean(body.shiftId),patientId=clean(body.patientId),summary=clean(body.summary);
      if(!shiftId||!patientId||!summary)return fail(res,400,"Plantão, paciente e resumo são obrigatórios.");
      if(!await professionalCanPatient(profile.professionalId,patientId))return fail(res,403,"Acesso negado a este paciente.");
      const now=iso(),id=crypto.randomUUID();
      const handover={id,shift_id:shiftId,patient_id:patientId,from_professional_id:profile.professionalId,to_professional_id:null,
        summary,pending_tasks:clean(body.pendingTasks),medication_alerts:clean(body.medicationAlerts),is_finalized:true,is_demo:false,created_at:now,updated_at:now};
      await adminRest("handovers",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(handover)});
      await audit(profile,"HANDOVER_CREATED","handovers",id);
      const [managers, patient] = await Promise.all([
        rows("profiles", "&role=eq.gestao&status=eq.ativo"),
        rows("patients", `&id=eq.${enc(patientId)}&limit=1`),
      ]);
      for (const manager of managers) await notify(manager.id, "gestao", patientId, "passagem_plantao_registrada", "Passagem de plantão registrada", `${profile.fullName} registrou uma passagem de plantão para ${patient[0]?.full_name ?? "Paciente"}.`);
      await notify(profile.id, "profissional", patientId, "passagem_plantao_confirmada", "Passagem de plantão salva", "Sua passagem de plantão foi registrada com sucesso.");
      return res.status(201).json({handover});
    }


    if(route==="/reports"&&method==="GET"){
      if(profile.role!=="gestao")return fail(res,403,"Apenas a Gestão pode gerar relatórios.");
      const patientId=clean(req.query?.patientId),professionalId=clean(req.query?.professionalId);
      const startDate=clean(req.query?.startDate),endDate=clean(req.query?.endDate);
      const [shifts,attendance,careRecords,incidents,vitalSigns,patients,pros]=await Promise.all([
        rows("shifts","&order=start_at.desc"),rows("shift_attendance",""),
        rows("care_records","&order=created_at.desc"),rows("incidents","&order=created_at.desc"),
        rows("vital_signs","&order=created_at.desc"),rows("patients",""),rows("professionals","")
      ]);
      const patientMap=new Map(patients.map(x=>[x.id,x.full_name]));
      const proMap=new Map(pros.map(x=>[x.id,x.full_name]));
      const inRange=(value:string)=>{const date=String(value??"").slice(0,10);return (!startDate||date>=startDate)&&(!endDate||date<=endDate);};
      const selected=(x:Row)=> (!patientId||x.patient_id===patientId)&&(!professionalId||(x.professional_id===professionalId||x.replacement_professional_id===professionalId));
      const attMap=new Map(attendance.map(x=>[x.shift_id,x]));
      const reportShifts=shifts.filter(x=>x.status!=="cancelado"&&selected(x)&&inRange(x.start_at)).map(x=>{
        const a=attMap.get(x.id)??{};
        return {...x,patient_name:patientMap.get(x.patient_id)??null,professional_name:proMap.get(x.replacement_professional_id)??proMap.get(x.professional_id)??null,
          check_in_at:a.check_in_at??null,check_out_at:a.check_out_at??null,
          check_in_address:a.check_in_address??null,check_out_address:a.check_out_address??null,
          delay_minutes:a.delay_minutes??0,final_notes:a.final_notes??null};
      });
      const reportCare=careRecords.filter(x=>selected(x)&&inRange(x.created_at)).map(x=>({...x,patient_name:patientMap.get(x.patient_id)??null,professional_name:proMap.get(x.professional_id)??null}));
      const reportIncidents=incidents.filter(x=>selected(x)&&inRange(x.created_at)).map(x=>({...x,patient_name:patientMap.get(x.patient_id)??null,professional_name:proMap.get(x.professional_id)??null}));
      const reportVitals=vitalSigns.filter(x=>selected(x)&&inRange(x.created_at)).map(x=>({...x,patient_name:patientMap.get(x.patient_id)??null,professional_name:proMap.get(x.professional_id)??null}));
      return res.status(200).json({shifts:reportShifts,careRecords:reportCare,incidents:reportIncidents,vitalSigns:reportVitals});
    }


    // PRIVATE DOCUMENT STORAGE
    if(route==="/documents"&&method==="GET"&&req.query?.action==="file"){
      const id=clean(req.query?.id);
      if(!id)return fail(res,400,"Documento não especificado.");
      const doc=(await rows("documents",`&id=eq.${enc(id)}&limit=1`))[0];
      if(!doc||!doc.storage_path)return fail(res,404,"Arquivo não encontrado.");
      let allowed=profile.role==="gestao";
      if(profile.role==="profissional"){
        allowed=doc.category==="comunicado"||doc.professional_id===profile.professionalId;
        if(doc.patient_id&&profile.professionalId)allowed=allowed||await professionalCanPatient(profile.professionalId,doc.patient_id);
      }
      if(profile.role==="familiar"&&doc.released_to_family){
        if(doc.category==="comunicado")allowed=true;
        else if(doc.patient_id){
          const links=await rows("patient_family_links",`&family_member_id=eq.${enc(profile.familyMemberId!)}&patient_id=eq.${enc(doc.patient_id)}&limit=1`);
          allowed=links.length>0;
        }
      }
      if(!allowed)return fail(res,403,"Você não tem permissão para abrir este documento.");
      const cfg=(await import("../supabase-api.ts")).supabaseConfig();
      const fileResponse=await fetch(`${cfg.url}/storage/v1/object/sl-acolher-documents/${String(doc.storage_path).split("/").map(encodeURIComponent).join("/")}`,{
        headers:{apikey:cfg.serviceKey,Authorization:`Bearer ${cfg.serviceKey}`}
      });
      if(!fileResponse.ok)return fail(res,502,"Não foi possível recuperar o arquivo do armazenamento.");
      const bytes=Buffer.from(await fileResponse.arrayBuffer());
      const rawRes=res as any;
      rawRes.setHeader("Content-Type",doc.mime_type||"application/octet-stream");
      rawRes.setHeader("Content-Disposition",`inline; filename="${encodeURIComponent(doc.file_name||"documento")}"`);
      rawRes.setHeader("Cache-Control","private, no-store");
      rawRes.status(200).send(bytes);
      return;
    }
    if(route==="/documents"&&method==="GET"){
      let data=await rows("documents","&order=created_at.desc");
      if(profile.role==="profissional"){
        data=data.filter(x=>x.category==="comunicado"||x.professional_id===profile.professionalId);
        const patientDocs=await rows("documents","&patient_id=not.is.null");
        for(const doc of patientDocs){
          if(profile.professionalId&&await professionalCanPatient(profile.professionalId,doc.patient_id)&&!data.some(x=>x.id===doc.id))data.push(doc);
        }
      }else if(profile.role==="familiar"){
        const links=await rows("patient_family_links",`&family_member_id=eq.${enc(profile.familyMemberId!)}`);
        const allowed=new Set(links.map(x=>x.patient_id));
        data=data.filter(x=>x.released_to_family&&(x.category==="comunicado"||allowed.has(x.patient_id)));
      }
      const [patients,pros,profiles]=await Promise.all([rows("patients",""),rows("professionals",""),rows("profiles","")]);
      return res.status(200).json({documents:data.map(x=>({...x,patient_name:patients.find(p=>p.id===x.patient_id)?.full_name??null,professional_name:pros.find(p=>p.id===x.professional_id)?.full_name??null,uploaded_by_name:profiles.find(p=>p.id===x.uploaded_by_profile_id)?.full_name??null}))});
    }
    if(route==="/documents"&&method==="POST"){
      if(!["gestao","profissional"].includes(profile.role))return fail(res,403,"Apenas a equipe pode publicar documentos.");
      const title=clean(body.title),category=clean(body.category);
      const allowedCategories=["documento_paciente","documento_profissional","foto_atendimento","comunicado"];
      if(!title||!category||!allowedCategories.includes(category))return fail(res,400,"Informe título e categoria válidos.");
      const patientId=clean(body.patientId),professionalId=clean(body.professionalId);
      if(profile.role==="profissional"&&patientId&&(!profile.professionalId||!await professionalCanPatient(profile.professionalId,patientId)))return fail(res,403,"Você não está vinculado a este paciente.");
      if(profile.role==="profissional"&&category==="documento_profissional"&&professionalId!==profile.professionalId)return fail(res,403,"Você só pode enviar documentos do seu próprio perfil.");
      const expirationDate = clean(body.expirationDate);
      if (expirationDate && category !== "documento_profissional") return fail(res, 400, "A validade só pode ser informada para documentos profissionais.");
      if (expirationDate && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(expirationDate) || Number.isNaN(Date.parse(`${expirationDate}T00:00:00`)))) return fail(res, 400, "Informe uma data de validade válida.");
      const fileBase64=typeof body.fileBase64==="string"?body.fileBase64:"";
      const fileName=clean(body.fileName),mimeType=clean(body.mimeType);
      let storagePath:string|null=null,fileSize:number|null=null;
      if(fileBase64){
        if(!fileName||!mimeType||!["application/pdf","image/jpeg","image/png","image/webp"].includes(mimeType))return fail(res,400,"Arquivo deve ser PDF, JPEG, PNG ou WebP.");
        const bytes=Buffer.from(fileBase64,"base64");
        if(bytes.length>3*1024*1024)return fail(res,413,"Para este envio, o arquivo deve ter até 3 MB.");
        const safeName=fileName.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"arquivo";
        storagePath=`${patientId??"geral"}/${crypto.randomUUID()}-${safeName}`;
        const cfg=(await import("../supabase-api.ts")).supabaseConfig();
        const upload=await fetch(`${cfg.url}/storage/v1/object/sl-acolher-documents/${storagePath.split("/").map(encodeURIComponent).join("/")}`,{
          method:"POST",headers:{apikey:cfg.serviceKey,Authorization:`Bearer ${cfg.serviceKey}`,"Content-Type":mimeType,"x-upsert":"false"},body:bytes
        });
        if(!upload.ok){const msg=await upload.text();throw new Error(`Falha ao enviar arquivo ao Storage: ${msg.slice(0,250)}`);}
        fileSize=bytes.length;
      } else if(category!=="comunicado")return fail(res,400,"Anexe um arquivo para esta categoria.");
      const now=iso(),id=crypto.randomUUID();
      const document={id,patient_id:patientId,professional_id:professionalId??(profile.role==="profissional"?profile.professionalId:null),
        uploaded_by_profile_id:profile.id,category,title,description:clean(body.description),file_name:fileName,mime_type:mimeType,
        file_size:fileSize,storage_path:storagePath,expiration_date:expirationDate||null,released_to_family:profile.role==="gestao"&&body.releasedToFamily===true,is_demo:false,created_at:now,updated_at:now};
      await adminRest("documents",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(document)});
      await audit(profile,"DOCUMENT_UPLOADED","documents",id,title);
      if (profile.role === "gestao") {
        if (category === "comunicado") {
          const professionals = await rows("professionals", "&status=eq.ativo");
          const profileIds = [...new Set(professionals.map(x => x.profile_id).filter(Boolean))];
          for (const profileId of profileIds) await notify(profileId, "profissional", patientId, "novo_comunicado", "Novo comunicado da Gestão", title);
        } else if (category === "documento_profissional" && professionalId) {
          const professional = (await rows("professionals", `&id=eq.${enc(professionalId)}&limit=1`))[0];
          if (professional?.profile_id) await notify(professional.profile_id, "profissional", patientId, "documento_disponivel", "Documento atualizado", title);
        } else if (patientId) {
          const [assignments, shifts] = await Promise.all([
            rows("professional_patient_assignments", `&patient_id=eq.${enc(patientId)}&active=eq.true`),
            rows("shifts", `&patient_id=eq.${enc(patientId)}&status=neq.cancelado`),
          ]);
          const ids = [...new Set([...assignments.map(x => x.professional_id), ...shifts.flatMap(x => [x.professional_id, x.replacement_professional_id])].filter(Boolean))];
          if (ids.length) {
            const professionals = await rows("professionals", `&id=in.(${ids.map(enc).join(",")})&status=eq.ativo`);
            for (const professional of professionals) if (professional.profile_id) await notify(professional.profile_id, "profissional", patientId, "documento_paciente_atualizado", "Documento de paciente atualizado", title);
          }
        }
      }
      return res.status(201).json({document});
    }
    const documentReleaseId = path[0] === "documents" && path.length === 3 && path[2] === "release" ? path[1] : null;
    if (documentReleaseId && method === "PATCH") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode liberar documentos.");
      const id = documentReleaseId;
      const released = body.releasedToFamily === true;
      await adminRest(`documents?id=eq.${enc(id)}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ released_to_family: released, updated_at: iso() }),
      });
      await audit(profile, released ? "DOCUMENT_RELEASED" : "DOCUMENT_HIDDEN", "documents", id);
      return res.status(200).json({ releasedToFamily: released });
    }

    if(route==="/documents"&&method==="PATCH"){
      if(profile.role!=="gestao")return fail(res,403,"Apenas a Gestão pode liberar documentos.");
      const id=clean(req.query?.id);
      if(!id)return fail(res,400,"Documento não especificado.");
      const released=body.releasedToFamily===true;
      await adminRest(`documents?id=eq.${enc(id)}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({released_to_family:released,updated_at:iso()})});
      await audit(profile,released?"DOCUMENT_RELEASED":"DOCUMENT_HIDDEN","documents",id);
      return res.status(200).json({releasedToFamily:released});
    }

    // GLOBAL STAFF / FAMILY HISTORY PURGE — Gestor only, transactional DB function.
    if (route === "/settings/purge-preview" && method === "GET") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode consultar esta operação.");
      const preview = await adminRest<Row>("rpc/purge_staff_family_history_preview", { method: "POST", body: JSON.stringify({}) });
      return res.status(200).json({ preview });
    }
    if (route === "/settings/purge-staff-family" && method === "POST") {
      if (profile.role !== "gestao" || profile.status !== "ativo") return fail(res, 403, "Apenas um gestor ativo pode executar esta operação.");
      if (body.confirmation !== "APAGAR TUDO") return fail(res, 400, "Digite APAGAR TUDO para confirmar a exclusão.");
      const result = await adminRest<{ profiles_deleted: number; clinical_history_deleted: boolean; document_paths?: string[]; avatar_paths?: string[] }>(
        "rpc/purge_staff_family_history",
        { method: "POST", body: JSON.stringify({ p_actor_profile_id: profile.id }) },
      );
      let storageWarning: string | null = null;
      const cfg = supabaseConfig();
      const storageGroups = [
        { bucket: "sl-acolher-documents", paths: Array.isArray(result.document_paths) ? result.document_paths : [] },
        { bucket: "sl-acolher-avatars", paths: Array.isArray(result.avatar_paths) ? result.avatar_paths : [] },
      ];
      for (const group of storageGroups) {
        if (!group.paths.length) continue;
        const storageResponse = await fetch(`${cfg.url}/storage/v1/object/${group.bucket}`, {
          method: "DELETE",
          headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes: group.paths }),
        });
        if (!storageResponse.ok) storageWarning = "Os registros do banco foram removidos, mas alguns arquivos do armazenamento precisam de verificação manual.";
      }
      await audit(profile, "GLOBAL_STAFF_FAMILY_PURGE_COMPLETED", "system", "staff-family-history", "Cadastros, vínculos, histórico clínico e arquivos associados removidos.");
      return res.status(200).json({
        message: "Limpeza geral concluída. Cadastros de profissionais e familiares, vínculos, registros operacionais e histórico clínico foram removidos. Pacientes e contas da Gestão foram preservados.",
        profilesDeleted: result.profiles_deleted,
        clinicalHistoryDeleted: result.clinical_history_deleted,
        storageWarning,
      });
    }

    // NOTIFICATIONS / SETTINGS / AUDIT
    if (route === "/notifications" && method === "GET") {
      if (profile.role === "gestao") await scanUncoveredShiftAlerts(profile);
      const notifications = await rows("notifications", `&recipient_profile_id=eq.${enc(profile.id)}&order=created_at.desc&limit=40`);
      return res.status(200).json({ notifications });
    }
    if (route === "/notifications/read-all" && method === "PATCH") {
      await adminRest(`notifications?recipient_profile_id=eq.${enc(profile.id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ is_read: true }) });
      return res.status(200).json({ ok: true });
    }
    const notificationRead = route.match(/^\/notifications\/([^/]+)\/read$/);
    if (notificationRead && method === "PATCH") {
      await adminRest(`notifications?id=eq.${enc(notificationRead[1]!)}&recipient_profile_id=eq.${enc(profile.id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ is_read: true }) });
      return res.status(200).json({ ok: true });
    }
    if (route === "/audit-logs" && method === "GET") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode consultar auditoria.");
      const logs = await rows("audit_logs", "&order=created_at.desc&limit=100");
      return res.status(200).json({ logs });
    }
    if (route === "/settings" && method === "GET") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode consultar configurações.");
      const settings = await rows("system_settings", "");
      return res.status(200).json({ settings: Object.fromEntries(settings.map(x => [x.key, x.value])) });
    }
    if (route === "/settings" && method === "PUT") {
      if (profile.role !== "gestao") return fail(res, 403, "Apenas a Gestão pode alterar configurações.");
      const allowed = ["companyName","supportPhone","shiftToleranceMinutes","allowGeolocation","autoReleaseVitalsToFamily"];
      for (const key of allowed) if (body[key] !== undefined) {
        await adminRest("system_settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key, value: String(body[key]), updated_at: iso() }) });
      }
      await audit(profile, "SETTINGS_UPDATED", "system_settings", "global");
      const settings = await rows("system_settings", "");
      return res.status(200).json({ settings: Object.fromEntries(settings.map(x => [x.key, x.value])) });
    }

    return fail(res, 404, "Rota ainda não migrada para o Supabase: " + route);
  } catch (error) {
    console.error("S&L Acolher API error:", error);
    return fail(res, 502, error instanceof Error ? error.message : "Erro interno ao processar solicitação.");
  }
}
