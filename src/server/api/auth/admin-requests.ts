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
  if (request.method !== "GET" && request.method !== "PATCH") {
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
      const requests = await adminRest<RegistrationRequest[]>(
        "admin_registration_requests?select=id,profile_id,full_name,email,phone,status,created_at&order=created_at.desc",
      );
      response.status(200).json({ requests });
      return;
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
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
