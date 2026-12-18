import { adminRest, createAuthUser } from "../../supabase-api.ts";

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
  if (fullName.length < 2 || !email.includes("@") || password.length < 8) {
    response.status(400).json({ error: "Informe nome completo, e-mail válido e senha com no mínimo 8 caracteres." });
    return;
  }

  try {
    const userId = await createAuthUser({ email, password, fullName, phone, role: "gestao", emailConfirmed: false, initialStatus: "inativo" });
    await adminRest("admin_registration_requests", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ profile_id: userId, full_name: fullName, email, phone: phone || null, status: "pendente" }),
    });
    try {
      const primaryAdmins = await adminRest<Array<{ id: string }>>(
        "profiles?select=id&is_primary_admin=eq.true&status=eq.ativo&limit=1",
      );
      if (primaryAdmins[0]) {
        await adminRest("notifications", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            recipient_profile_id: primaryAdmins[0].id,
            event_type: "admin_registration_request",
            title: "Nova solicitação de gestor",
            message: `${fullName} solicitou acesso à Gestão Operacional. Acesse Aprovação de gestores para analisar.`,
            is_read: false,
          }),
        });
      }
    } catch (notificationError) {
      console.error("S&L Acolher admin request notification error:", notificationError);
    }
    response.status(201).json({ message: "Solicitação enviada. Seu acesso ficará disponível após a aprovação do gestor principal." });
  } catch (error) {
    console.error("S&L Acolher admin registration request error:", error);
    const message = error instanceof Error ? error.message : "Não foi possível cadastrar o gestor operacional.";
    response.status(400).json({ error: message });
  }
}
