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
  const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken : "";
  if (!refreshToken) {
    response.status(400).json({ error: "Token de renovação ausente." });
    return;
  }

  try {
    const { url, anonKey } = supabaseConfig();
    const result = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    const data = await result.json() as {
      access_token?: string;
      refresh_token?: string;
    };
    if (!result.ok || !data.access_token || !data.refresh_token) {
      response.status(401).json({ error: "Sessão expirada. Entre novamente." });
      return;
    }
    response.status(200).json({
      token: data.access_token,
      refreshToken: data.refresh_token,
    });
  } catch (error) {
    console.error("S&L Acolher token refresh error:", error);
    response.status(502).json({ error: "Não foi possível renovar a sessão." });
  }
}
