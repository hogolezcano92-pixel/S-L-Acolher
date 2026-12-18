import {
  adminRest,
  createAuthUser,
  loadApiProfile,
  signInWithPassword,
} from "../../supabase-api.ts";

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
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : undefined;
  const passcode = typeof body.bootstrapPasscode === "string" ? body.bootstrapPasscode : "";
  const requiredPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();

  if (requiredPasscode && passcode !== requiredPasscode) {
    response.status(403).json({ error: "Código de ativação inválido." });
    return;
  }
  if (fullName.length < 2 || !email.includes("@") || password.length < 8) {
    response.status(400).json({
      error: "Informe nome completo, e-mail válido e senha com no mínimo 8 caracteres.",
    });
    return;
  }

  try {
    const existing = await adminRest<Array<{ id: string }>>(
      "profiles?select=id&role=eq.gestao&limit=1",
    );
    if (existing.length > 0) {
      response.status(409).json({
        error: "A conta principal de Gestão Operacional já foi configurada.",
      });
      return;
    }

    const userId = await createAuthUser({
      email,
      password,
      fullName,
      phone,
      role: "gestao",
    });

    await adminRest(`profiles?id=eq.${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ is_primary_admin: true, updated_at: new Date().toISOString() }),
    });

    const profile = await loadApiProfile(userId);
    if (!profile) {
      response.status(500).json({
        error: "A conta foi criada, mas o perfil não foi provisionado corretamente. Não tente criar outra conta; contate o suporte.",
      });
      return;
    }

    const session = await signInWithPassword(email, password);
    response.status(201).json({
      token: session.token,
      refreshToken: session.refreshToken,
      profile,
      redirectedNotice: "Conta principal da Gestão Operacional ativada.",
    });
  } catch (error) {
    console.error("S&L Acolher bootstrap error:", error);
    const message = error instanceof Error ? error.message : "Não foi possível criar a conta inicial.";
    response.status(400).json({ error: message });
  }
}
