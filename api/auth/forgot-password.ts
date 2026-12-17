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
  if (!email.includes("@")) {
    response.status(400).json({ error: "Informe um e-mail válido." });
    return;
  }

  try {
    const { url, anonKey } = supabaseConfig();
    const result = await fetch(`${url}/auth/v1/recover`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (!result.ok) {
      const detail = await result.text();
      console.error("Supabase recovery request failed:", result.status, detail.slice(0, 300));
    }
    response.status(200).json({
      message: "Se o e-mail estiver cadastrado, você receberá as instruções de recuperação. Verifique sua caixa de entrada e spam.",
    });
  } catch (error) {
    console.error("S&L Acolher recovery request error:", error);
    response.status(502).json({ error: "Não foi possível solicitar a recuperação agora." });
  }
}
