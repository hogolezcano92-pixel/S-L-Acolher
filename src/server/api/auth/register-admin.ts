import { createAuthUser, loadApiProfile } from "../../supabase-api.ts";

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

  if (!requiredPasscode) {
    response.status(503).json({ error: "O cadastro de gestores adicionais ainda não foi habilitado. A administração precisa configurar o código de ativação no servidor." });
    return;
  }
  if (passcode !== requiredPasscode) {
    response.status(403).json({ error: "Código de ativação inválido." });
    return;
  }
  if (fullName.length < 2 || !email.includes("@") || password.length < 8) {
    response.status(400).json({ error: "Informe nome completo, e-mail válido e senha com no mínimo 8 caracteres." });
    return;
  }

  try {
    const userId = await createAuthUser({ email, password, fullName, phone, role: "gestao" });
    const profile = await loadApiProfile(userId);
    if (!profile || profile.role !== "gestao") {
      response.status(500).json({ error: "O usuário foi criado, mas o perfil de Gestão não foi confirmado. Contate o suporte antes de tentar novamente." });
      return;
    }
    response.status(201).json({ message: "Gestor operacional cadastrado com sucesso. Já pode entrar com seu e-mail e senha." });
  } catch (error) {
    console.error("S&L Acolher additional admin registration error:", error);
    const message = error instanceof Error ? error.message : "Não foi possível cadastrar o gestor operacional.";
    response.status(400).json({ error: message });
  }
}
