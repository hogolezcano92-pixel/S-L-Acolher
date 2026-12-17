import {
  loadApiProfile,
  signInWithPassword,
  type UserRole,
} from "../../src/server/supabase-api.ts";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

export default async function handler(
  request: { method?: string; body?: unknown },
  response: ApiResponse,
): Promise<void> {
  if (request.method !== "POST") {
    response.status(405).json({ error: "Método não permitido." });
    return;
  }

  const body = (request.body ?? {}) as Record<string, unknown>;
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const selectedRole = body.selectedRole;

  if (!email.includes("@") || !password) {
    response.status(400).json({ error: "Informe e-mail e senha para entrar." });
    return;
  }

  try {
    const session = await signInWithPassword(email, password);
    const profile = await loadApiProfile(session.userId);
    if (!profile) {
      response.status(403).json({
        error: "Seu acesso está inativo ou ainda não foi vinculado a um perfil do S&L Acolher.",
      });
      return;
    }

    const roleLabels: Record<UserRole, string> = {
      gestao: "Gestão Operacional",
      profissional: "Profissional",
      familiar: "Familiar",
    };
    const redirectedNotice =
      selectedRole && selectedRole !== profile.role
        ? `Sua conta pertence ao perfil ${roleLabels[profile.role]}. Você foi direcionado automaticamente conforme a permissão cadastrada.`
        : null;

    response.status(200).json({
      token: session.token,
      refreshToken: session.refreshToken,
      profile,
      redirectedNotice,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível entrar.";
    response.status(401).json({ error: message });
  }
}
