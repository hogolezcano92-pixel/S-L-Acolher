import {
  adminRest,
  getAuthenticatedProfile,
} from "../supabase-api.ts";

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
      response.status(403).json({ error: "Apenas a Gestão pode editar pacientes." });
      return;
    }
    const id = Array.isArray(request.query?.id) ? request.query.id[0] : request.query?.id;
    if (!id) {
      response.status(400).json({ error: "Identificador do paciente ausente." });
      return;
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    const fullName = clean(body.fullName);
    const address = clean(body.address);
    if (!fullName || !address) {
      response.status(400).json({ error: "Nome completo e endereço são obrigatórios." });
      return;
    }

    const now = new Date().toISOString();
    await adminRest("patients?id=eq." + encodeURIComponent(id) + "&deleted_at=is.null", {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        full_name: fullName,
        birth_date: clean(body.birthDate),
        cpf_masked: clean(body.cpfMasked),
        phone: clean(body.phone),
        address,
        city_state: clean(body.cityState),
        emergency_contact: clean(body.emergencyContact),
        emergency_phone: clean(body.emergencyPhone),
        clinical_notes: clean(body.clinicalNotes),
        care_plan: clean(body.carePlan),
        internal_management_notes: clean(body.internalManagementNotes),
        sex: clean(body.sex),
        blood_type: clean(body.bloodType),
        allergies: clean(body.allergies),
        diagnoses: clean(body.diagnoses),
        comorbidities: clean(body.comorbidities),
        surgeries: clean(body.surgeries),
        hospitalizations: clean(body.hospitalizations),
        medications: clean(body.medications),
        mobility: clean(body.mobility),
        functional_dependency: clean(body.functionalDependency),
        fall_risk: clean(body.fallRisk),
        diet: clean(body.diet),
        swallowing: clean(body.swallowing),
        skin_wounds: clean(body.skinWounds),
        assistive_devices: clean(body.assistiveDevices),
        physician_name: clean(body.physicianName),
        physician_phone: clean(body.physicianPhone),
        special_care: clean(body.specialCare),
        care_goals: clean(body.careGoals),
        status: body.status === "inativo" ? "inativo" : "ativo",
        updated_at: now,
      }),
    });

    const rows = await adminRest<Array<Record<string, unknown>>>(
      "patients?select=*&id=eq." + encodeURIComponent(id) + "&deleted_at=is.null&limit=1",
    );
    if (!rows[0]) {
      response.status(404).json({ error: "Paciente não encontrado." });
      return;
    }
    await adminRest("audit_logs", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        actor_profile_id: profile.id,
        actor_name: profile.fullName,
        actor_role: profile.role,
        action: "PATIENT_UPDATED",
        entity_type: "patients",
        entity_id: id,
        details: fullName + (body.status === "inativo" ? " (inativo)" : " (ativo)"),
      }),
    });
    response.status(200).json({ patient: rows[0] });
  } catch (error) {
    console.error("S&L Acolher patient update error:", error);
    response.status(502).json({ error: "Não foi possível atualizar o paciente." });
  }
}
