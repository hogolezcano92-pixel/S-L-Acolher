import { signInWithPassword, supabaseConfig } from "../../src/server/supabase-api.ts";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

export default async function handler(
  request: { method?: string; body?: unknown; headers: { authorization?: string } },
  response: ApiResponse,
): Promise<void> {
  if (request.method !== "POST") {
    response.status(405).json({ error: "Método não permitido." });
    return;
  }
  const authorization = request.headers.authorization ?? "";
  if (!authorization.startsWith("Bearer ")) {
    response.status(401).json({ error: "Sessão não autenticada." });
    return;
  }
  const body = (request.body ?? {}) as Record<string, unknown>;
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  if (newPassword.length < 8) {
    response.status(400).json({ error: "A nova senha deve ter pelo menos 8 caracteres." });
    return;
  }

  try {
    const { url, anonKey } = supabaseConfig();
    const userResponse = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
    });
    if (!userResponse.ok) {
      response.status(401).json({ error: "Sessão expirada. Entre novamente." });
      return;
    }
    const user = await userResponse.json() as { email?: string };
    if (!user.email || !currentPassword) {
      response.status(400).json({ error: "Informe a senha atual." });
      return;
    }

    await signInWithPassword(user.email, currentPassword);
    const update = await fetch(`${url}/auth/v1/user`, {
      method: "PUT",
      headers: { apikey: anonKey, Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ password: newPassword }),
    });
    if (!update.ok) {
      response.status(400).json({ error: "Não foi possível alterar a senha." });
      return;
    }
    response.status(200).json({ message: "Senha atualizada com sucesso." });
  } catch {
    response.status(400).json({ error: "A senha atual está incorreta ou não foi possível alterar a senha." });
  }
}
