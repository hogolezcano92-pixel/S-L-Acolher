import {
  adminRest,
  getAuthenticatedProfile,
  supabaseConfig,
} from "../../supabase-api.ts";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

type ApiRequest = {
  method?: string;
  body?: unknown;
  headers?: { authorization?: string };
};

type RegistrationRequest = {
  id: string;
  profile_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: "pendente" | "aprovado" | "rejeitado";
  created_at: string;
};

async function confirmAuthUser(userId: string): Promise<void> {
  const { url, serviceKey } = supabaseConfig();
  const result = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: "PUT",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email_confirm: true }),
  });
  if (!result.ok) {
    const detail = await result.text();
    throw new Error(`Não foi possível liberar a autenticação do gestor: ${detail.slice(0, 300)}`);
  }
}

export default async function handler(
  request: ApiRequest,
  response: ApiResponse,
): Promise<void> {
  if (request.method !== "GET" && request.method !== "PATCH" && request.method !== "DELETE") {
    response.status(405).json({ error: "Método não permitido." });
    return;
  }

  try {
    const actor = await getAuthenticatedProfile(request.headers?.authorization);
    if (!actor || actor.role !== "gestao" || !actor.isPrimaryAdmin) {
      response.status(403).json({ error: "Somente o gestor principal pode acessar as aprovações." });
      return;
    }

    if (request.method === "GET") {
      const [requests, managerRows] = await Promise.all([
        adminRest<RegistrationRequest[]>("admin_registration_requests?select=id,profile_id,full_name,email,phone,status,created_at&order=created_at.desc"),
        adminRest<Array<{id:string;full_name:string;email:string;phone:string|null;status:string;is_primary_admin:boolean}>>("profiles?select=id,full_name,email,phone,status,is_primary_admin&role=eq.gestao&deleted_at=is.null&order=full_name.asc"),
      ]);
      response.status(200).json({ requests, managers: managerRows.filter((item) => !item.is_primary_admin) });
      return;
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const profileId = typeof body.profileId === "string" ? body.profileId : "";
    if (request.method === "PATCH" || request.method === "DELETE") {
      if (!profileId) { response.status(400).json({ error: "Identificador do gestor ausente." }); return; }
      const managers = await adminRest<Array<{id:string;full_name:string;is_primary_admin:boolean;deleted_at:string|null}>>("profiles?select=id,full_name,is_primary_admin,deleted_at&id=eq." + encodeURIComponent(profileId) + "&role=eq.gestao&limit=1");
      const manager = managers[0];
      if (!manager || manager.deleted_at) { response.status(404).json({ error: "Gestor não encontrado ou já removido." }); return; }
      if (manager.is_primary_admin || manager.id === actor.id) { response.status(403).json({ error: "O gestor principal e a própria conta não podem ser bloqueados ou removidos por esta área." }); return; }
      const now = new Date().toISOString();
      if (request.method === "DELETE") {
        await adminRest("profiles?id=eq." + encodeURIComponent(profileId) + "&deleted_at=is.null", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "inativo", deleted_at: now, updated_at: now }) });
      } else {
        const status = body.status === "ativo" ? "ativo" : body.status === "inativo" ? "inativo" : null;
        if (!status) { response.status(400).json({ error: "Informe se o acesso deve ficar ativo ou bloqueado." }); return; }
        await adminRest("profiles?id=eq." + encodeURIComponent(profileId) + "&deleted_at=is.null", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status, updated_at: now }) });
      }
      await adminRest("audit_logs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ actor_profile_id: actor.id, actor_name: actor.fullName, actor_role: "gestao", action: request.method === "DELETE" ? "GESTOR_REMOVIDO" : body.status === "ativo" ? "GESTOR_ACESSO_LIBERADO" : "GESTOR_ACESSO_BLOQUEADO", entity_type: "profiles", entity_id: profileId, details: manager.full_name + " — " + (request.method === "DELETE" ? "cadastro removido com histórico preservado" : body.status === "ativo" ? "acesso reativado" : "acesso bloqueado") + "." }) });
      response.status(200).json({ message: request.method === "DELETE" ? "Gestor removido. O histórico de auditoria foi preservado." : body.status === "ativo" ? "Acesso do gestor reativado." : "Acesso do gestor bloqueado." });
      return;
    }
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    const decision = body.decision;
    if (!requestId || (decision !== "aprovado" && decision !== "rejeitado")) {
      response.status(400).json({ error: "Informe a solicitação e a decisão de aprovação ou rejeição." });
      return;
    }

    const pending = await adminRest<RegistrationRequest[]>(
      `admin_registration_requests?select=id,profile_id,full_name,email,phone,status,created_at&id=eq.${encodeURIComponent(requestId)}&status=eq.pendente&limit=1`,
    );
    const item = pending[0];
    if (!item) {
      response.status(404).json({ error: "Solicitação não encontrada ou já analisada." });
      return;
    }

    if (decision === "aprovado") {
      await confirmAuthUser(item.profile_id);
      await adminRest("profiles?id=eq." + encodeURIComponent(item.profile_id), {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "ativo", updated_at: new Date().toISOString() }),
      });
    } else {
      await adminRest("profiles?id=eq." + encodeURIComponent(item.profile_id), {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "inativo", updated_at: new Date().toISOString() }),
      });
    }

    await adminRest("admin_registration_requests?id=eq." + encodeURIComponent(requestId) + "&status=eq.pendente", {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        status: decision,
        reviewed_by: actor.id,
        reviewed_at: new Date().toISOString(),
      }),
    });

    try {
      await adminRest("audit_logs", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          actor_profile_id: actor.id,
          actor_name: actor.fullName,
          actor_role: "gestao",
          action: decision === "aprovado" ? "aprovar_gestor_operacional" : "rejeitar_gestor_operacional",
          entity_type: "admin_registration_request",
          entity_id: requestId,
          details: `${item.full_name} (${item.email}) — ${decision} pelo gestor principal.`,
        }),
      });
    } catch (auditError) {
      console.error("S&L Acolher approval audit log error:", auditError);
    }

    response.status(200).json({
      message: decision === "aprovado"
        ? "Gestor operacional aprovado e acesso liberado."
        : "Solicitação rejeitada. O acesso permanece bloqueado.",
    });
  } catch (error) {
    console.error("S&L Acolher admin approval error:", error);
    response.status(500).json({
      error: error instanceof Error ? error.message : "Não foi possível processar a solicitação.",
    });
  }
}
