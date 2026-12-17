import { supabaseConfig } from "../../src/server/supabase-api.ts";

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
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  if (!email.includes("@") || !code || newPassword.length < 8) {
    response.status(400).json({ error: "Informe e-mail, código e senha com no mínimo 8 caracteres." });
    return;
  }

  try {
    const { url, anonKey } = supabaseConfig();
    const verify = await fetch(`${url}/auth/v1/verify`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, token: code, type: "recovery" }),
    });
    const session = await verify.json() as { access_token?: string };
    if (!verify.ok || !session.access_token) {
      response.status(400).json({ error: "Código inválido ou expirado." });
      return;
    }

    const update = await fetch(`${url}/auth/v1/user`, {
      method: "PUT",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: newPassword }),
    });
    if (!update.ok) {
      response.status(400).json({ error: "Não foi possível atualizar a senha. Solicite um novo código." });
      return;
    }
    response.status(200).json({ message: "Senha atualizada com sucesso. Você já pode entrar." });
  } catch (error) {
    console.error("S&L Acolher password reset error:", error);
    response.status(502).json({ error: "Não foi possível redefinir a senha agora." });
  }
}
