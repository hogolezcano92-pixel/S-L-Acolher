import {
  adminRest,
  getAuthenticatedProfile,
  type ApiProfile,
} from "../../src/server/supabase-api.ts";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

const clean = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export default async function handler(
  request: {
    method?: string;
    body?: unknown;
    headers: { authorization?: string };
    query?: { id?: string | string[] };
  },
  response: ApiResponse,
): Promise<void> {
  if (request.method !== "PUT") {
    response.status(405).json({ error: "Método não permitido." });
    return;
  }

  try {
    const profile = await getAuthenticatedProfile(request.headers.authorization);
    if (!profile) {
      response.status(401).json({ error: "Sessão não autenticada ou expirada." });
      return;
    }
    if (profile.role !== "gestao") {
      response.status(403).json({ error: "Apenas a Gestão pode editar profissionais." });
      return;
    }

    const id = Array.isArray(request.query?.id) ? request.query.id[0] : request.query?.id;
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
    if (!fullName) {
      response.status(400).json({ error: "Nome completo é obrigatório." });
      return;
    }
    const category = body.category === "tecnico_enfermagem"
      ? "tecnico_enfermagem"
      : body.category === "cuidador" ? "cuidador" : null;
    if (!category) {
      response.status(400).json({ error: "Categoria profissional inválida." });
      return;
    }

    const status = body.status === "inativo" ? "inativo" : "ativo";
    const phone = clean(body.phone);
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
      body: JSON.stringify({
        full_name: fullName,
        phone,
        status,
        updated_at: now,
      }),
    });

    const rows = await adminRest<Array<Record<string, unknown>>>(
      `professionals?select=*&id=eq.${encodeURIComponent(id)}&limit=1`,
    );
    await adminRest("audit_logs", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        actor_profile_id: profile.id,
        actor_name: profile.fullName,
        actor_role: profile.role,
        action: "PROFESSIONAL_UPDATED",
        entity_type: "professionals",
        entity_id: id,
        details: `${fullName} · ${status}`,
      }),
    });
    response.status(200).json({ professional: rows[0] });
  } catch (error) {
    console.error("S&L Acolher professional update error:", error);
    response.status(502).json({ error: "Não foi possível atualizar o profissional." });
  }
}
