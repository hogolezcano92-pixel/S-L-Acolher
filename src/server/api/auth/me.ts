import { loadApiProfile, supabaseConfig } from "../../src/server/supabase-api.ts";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

export default async function handler(
  request: { method?: string; headers: { authorization?: string } },
  response: ApiResponse,
): Promise<void> {
  if (request.method !== "GET") {
    response.status(405).json({ error: "Método não permitido." });
    return;
  }
  const authorization = request.headers.authorization ?? "";
  if (!authorization.startsWith("Bearer ")) {
    response.status(401).json({ error: "Sessão não autenticada." });
    return;
  }

  try {
    const { url, anonKey } = supabaseConfig();
    const userResponse = await fetch(`${url}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: authorization,
      },
    });
    if (!userResponse.ok) {
      response.status(401).json({ error: "Sessão expirada ou inválida. Entre novamente." });
      return;
    }
    const user = await userResponse.json() as { id?: string };
    if (!user.id) {
      response.status(401).json({ error: "Sessão inválida." });
      return;
    }
    const profile = await loadApiProfile(user.id);
    if (!profile) {
      response.status(403).json({ error: "Conta inativa ou sem perfil operacional vinculado." });
      return;
    }
    response.status(200).json({ profile });
  } catch (error) {
    console.error("S&L Acolher auth/me error:", error);
    response.status(502).json({ error: "Não foi possível validar a sessão." });
  }
}
