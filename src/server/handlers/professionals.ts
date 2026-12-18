import crypto from "node:crypto";
import {
  adminRest,
  createAuthUser,
  getAuthenticatedProfile,
  type ApiProfile,
  createPhotoSignedUrl,
} from "../supabase-api.ts";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

const clean = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

async function writeAudit(profile: ApiProfile, action: string, id: string, details?: string) {
  await adminRest("audit_logs", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      actor_profile_id: profile.id,
      actor_name: profile.fullName,
      actor_role: profile.role,
      action,
      entity_type: "professionals",
      entity_id: id,
      details: details ?? null,
    }),
  });
}

export default async function handler(
  request: {
    method?: string;
    body?: unknown;
    headers: { authorization?: string };
    query?: { id?: string | string[] };
  },
  response: ApiResponse,
): Promise<void> {
  try {
    const profile = await getAuthenticatedProfile(request.headers.authorization);
    if (!profile) {
      response.status(401).json({ error: "Sessão não autenticada ou expirada." });
      return;
    }

    if (request.method === "GET") {
      if (profile.role === "profissional") {
        if (!profile.professionalId) {
          response.status(403).json({ error: "Perfil profissional não vinculado." });
          return;
        }
        const professionals = await adminRest<Array<Record<string, unknown>>>(
          `professionals?select=*&id=eq.${encodeURIComponent(profile.professionalId)}&limit=1`,
        );
        const profileRows = await adminRest<Array<{id:string;photo_path:string|null}>>(
          `profiles?select=id,photo_path&id=eq.${encodeURIComponent(profile.id)}&limit=1`,
        );
        const photoUrl = profileRows[0]?.photo_path ? await createPhotoSignedUrl(profileRows[0].photo_path) : null;
        response.status(200).json({ professionals: await Promise.all(professionals.map(async (item) => ({ ...item, photo_url: photoUrl }))), assignments: [] });
        return;
      }
      if (profile.role !== "gestao") {
        response.status(403).json({ error: "Acesso não permitido." });
        return;
      }

      const [professionals, assignments] = await Promise.all([
        adminRest<Array<Record<string, unknown>>>(
          "professionals?select=*&deleted_at=is.null&order=status.asc,full_name.asc",
        ),
        adminRest<Array<Record<string, unknown>>>(
          "professional_patient_assignments?select=*,patients(full_name)&active=eq.true",
        ),
      ]);
      const profileIds = professionals.map((item) => String(item.profile_id));
      const profileRows = profileIds.length ? await adminRest<Array<{id:string;photo_path:string|null}>>(`profiles?select=id,photo_path&id=in.(${profileIds.join(",")})`) : [];
      const photoMap = new Map(await Promise.all(profileRows.map(async (item) => [item.id, item.photo_path ? await createPhotoSignedUrl(item.photo_path) : null] as const)));
      const normalizedProfessionals = professionals.map((item) => ({ ...item, photo_url: photoMap.get(String(item.profile_id)) ?? null }));
      const normalizedAssignments = assignments.map((item) => {
        const patient = item.patients as { full_name?: string } | null;
        const { patients: _patients, ...assignment } = item;
        return { ...assignment, patient_name: patient?.full_name ?? null };
      });
      response.status(200).json({
        professionals: normalizedProfessionals,
        assignments: normalizedAssignments,
      });
      return;
    }


    if (request.method === "DELETE") {
      if (profile.role !== "gestao") {
        response.status(403).json({ error: "Apenas a Gestão pode remover profissionais." });
        return;
      }
      const rawId = request.query?.id;
      const id = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!id) {
        response.status(400).json({ error: "Identificador do profissional ausente." });
        return;
      }
      const existing = await adminRest<Array<{ id: string; profile_id: string; full_name: string; deleted_at: string | null }>>(
        `professionals?select=id,profile_id,full_name,deleted_at&id=eq.${encodeURIComponent(id)}&limit=1`,
      );
      if (!existing[0] || existing[0].deleted_at) {
        response.status(404).json({ error: "Profissional não encontrado ou já removido." });
        return;
      }
      const now = new Date().toISOString();
      await adminRest(`professionals?id=eq.${encodeURIComponent(id)}&deleted_at=is.null`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "inativo", deleted_at: now, updated_at: now }),
      });
      await adminRest(`profiles?id=eq.${encodeURIComponent(existing[0].profile_id)}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "inativo", deleted_at: now, updated_at: now }),
      });
      await writeAudit(profile, "PROFESSIONAL_REMOVED", id, `${existing[0].full_name} — cadastro removido; histórico preservado.`);
      response.status(200).json({ message: "Cadastro removido. Os históricos e registros assistenciais foram preservados." });
      return;
    }

    if (request.method === "PUT") {
      if (profile.role !== "gestao") {
        response.status(403).json({ error: "Apenas a Gestão pode editar profissionais." });
        return;
      }
      const rawId = request.query?.id;
      const id = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!id) {
        response.status(400).json({ error: "Identificador do profissional ausente." });
        return;
      }
      const existing = await adminRest<Array<{ id: string; profile_id: string }>>(
        `professionals?select=id,profile_id&id=eq.${encodeURIComponent(id)}&limit=1`,
      );
      if (!existing[0]) {
        response.status(404).json({ error: "Profissional não encontrado." });
        return;
      }
      const body = (request.body ?? {}) as Record<string, unknown>;
      const fullName = clean(body.fullName);
      const category = body.category === "tecnico_enfermagem"
        ? "tecnico_enfermagem"
        : body.category === "cuidador" ? "cuidador" : null;
      if (!fullName || !category) {
        response.status(400).json({ error: "Nome e categoria profissional válidos são obrigatórios." });
        return;
      }
      const phone = clean(body.phone);
      const status = body.status === "inativo" ? "inativo" : "ativo";
      const now = new Date().toISOString();
      await adminRest(`professionals?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          full_name: fullName,
          category,
          registration_number: clean(body.registrationNumber),
          phone,
          specialties: clean(body.specialties),
          availability: clean(body.availability),
          status,
          updated_at: now,
        }),
      });
      await adminRest(`profiles?id=eq.${encodeURIComponent(existing[0].profile_id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ full_name: fullName, phone, status, updated_at: now }),
      });
      const rows = await adminRest<Array<Record<string, unknown>>>(
        `professionals?select=*&id=eq.${encodeURIComponent(id)}&limit=1`,
      );
      await writeAudit(profile, "PROFESSIONAL_UPDATED", id, `${fullName} · ${status}`);
      response.status(200).json({ professional: rows[0] });
      return;
    }

    if (request.method === "POST") {
      if (profile.role !== "gestao") {
        response.status(403).json({ error: "Apenas a Gestão pode cadastrar profissionais." });
        return;
      }
      const body = (request.body ?? {}) as Record<string, unknown>;
      const fullName = clean(body.fullName);
      const email = clean(body.email)?.toLowerCase() ?? "";
      const password = typeof body.password === "string" ? body.password : "";
      const category = body.category;
      if (!fullName || !email.includes("@") || password.length < 8 ||
          !["cuidador", "tecnico_enfermagem"].includes(String(category))) {
        response.status(400).json({
          error: "Preencha nome, e-mail válido, senha inicial (mín. 8 caracteres) e categoria profissional.",
        });
        return;
      }

      const duplicate = await adminRest<Array<{ id: string }>>(
        `profiles?select=id&email=eq.${encodeURIComponent(email)}&limit=1`,
      );
      if (duplicate.length) {
        response.status(409).json({ error: "Já existe uma conta cadastrada com este e-mail." });
        return;
      }

      const phone = clean(body.phone);
      const profileId = await createAuthUser({
        email,
        password,
        fullName,
        phone: phone ?? undefined,
        role: "profissional",
      });
      const professionalId = crypto.randomUUID();
      const now = new Date().toISOString();

      try {
        await adminRest("professionals", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            id: professionalId,
            profile_id: profileId,
            full_name: fullName,
            category,
            registration_number: clean(body.registrationNumber),
            phone,
            email,
            specialties: clean(body.specialties),
            availability: clean(body.availability),
            status: "ativo",
            is_demo: false,
            created_at: now,
            updated_at: now,
          }),
        });
      } catch (error) {
        const { url, serviceKey } = (await import("../supabase-api.ts")).supabaseConfig();
        await fetch(`${url}/auth/v1/admin/users/${profileId}`, {
          method: "DELETE",
          headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        }).catch(() => undefined);
        throw error;
      }

      const rows = await adminRest<Array<Record<string, unknown>>>(
        `professionals?select=*&id=eq.${professionalId}&limit=1`,
      );
      await writeAudit(profile, "PROFESSIONAL_CREATED", professionalId, `${fullName} (${category})`);
      response.status(201).json({ professional: rows[0] });
      return;
    }

    response.status(405).json({ error: "Método não permitido." });
  } catch (error) {
    console.error("S&L Acolher professionals API error:", error);
    const message = error instanceof Error ? error.message : "Não foi possível processar profissionais.";
    response.status(502).json({ error: message });
  }
}
