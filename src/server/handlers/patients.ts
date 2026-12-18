import {
  adminRest,
  getAuthenticatedProfile,
  createPhotoSignedUrl,
} from "../supabase-api.ts";
import { randomUUID } from "node:crypto";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};
type Patient = {
  id: string;
  full_name: string;
  status: string;
  [key: string]: unknown;
};
type Assignment = { patient_id: string };
type Shift = { patient_id: string };
type FamilyLink = {
  patient_id: string;
  can_view_schedule: boolean;
  can_view_attendance: boolean;
  can_view_care_records: boolean;
  can_view_vital_signs: boolean;
  can_view_incidents: boolean;
  can_view_documents: boolean;
};
const inFilter = (ids: string[]) => `in.(${ids.join(",")})`;
const clean = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

async function writeAudit(profile: NonNullable<Awaited<ReturnType<typeof getAuthenticatedProfile>>>, action: string, id: string, details?: string) {
  await adminRest("audit_logs", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      actor_profile_id: profile.id,
      actor_name: profile.fullName,
      actor_role: profile.role,
      action,
      entity_type: "patients",
      entity_id: id,
      details: details ?? null,
    }),
  });
}

export default async function handler(
  request: {
    method?: string;
    body?: unknown;
    headers: { authorization?: string };
    query?: { id?: string | string[] };
  },
  response: ApiResponse,
): Promise<void> {
  try {
    const profile = await getAuthenticatedProfile(request.headers.authorization);
    if (!profile) {
      response.status(401).json({ error: "Sessão não autenticada ou expirada." });
      return;
    }

    if (request.method === "GET") {
      if (profile.role === "gestao") {
        const patients = await adminRest<Patient[]>(
          "patients?select=*&deleted_at=is.null&order=status.asc,full_name.asc",
        );
        response.status(200).json({ patients: await Promise.all(patients.map(async (patient) => ({ ...patient, photo_url: patient.photo_path ? await createPhotoSignedUrl(String(patient.photo_path)) : null }))) });
        return;
      }

      if (profile.role === "profissional") {
        const professionalId = profile.professionalId;
        if (!professionalId) {
          response.status(403).json({ error: "Perfil profissional não vinculado." });
          return;
        }
        const [assignments, shifts] = await Promise.all([
          adminRest<Assignment[]>(
            `professional_patient_assignments?select=patient_id&professional_id=eq.${professionalId}&active=eq.true`,
          ),
          adminRest<Shift[]>(
            `shifts?select=patient_id&or=(professional_id.eq.${professionalId},replacement_professional_id.eq.${professionalId})&status=neq.cancelado`,
          ),
        ]);
        const ids = [...new Set([...assignments, ...shifts].map((row) => row.patient_id))];
        const patients = ids.length
          ? await adminRest<Patient[]>(
              `patients?select=id,full_name,birth_date,cpf_masked,phone,address,city_state,emergency_contact,emergency_phone,clinical_notes,care_plan,sex,blood_type,allergies,diagnoses,comorbidities,surgeries,hospitalizations,medications,mobility,functional_dependency,fall_risk,diet,swallowing,skin_wounds,assistive_devices,physician_name,physician_phone,special_care,care_goals,status,is_demo,photo_path,created_at,updated_at&id=${inFilter(ids)}&deleted_at=is.null&order=full_name.asc`,
            )
          : [];
        response.status(200).json({ patients: await Promise.all(patients.map(async (patient) => ({ ...patient, photo_url: patient.photo_path ? await createPhotoSignedUrl(String(patient.photo_path)) : null }))) });
        return;
      }

      const links = await adminRest<FamilyLink[]>(
        `patient_family_links?select=patient_id,can_view_schedule,can_view_attendance,can_view_care_records,can_view_vital_signs,can_view_incidents,can_view_documents&family_member_id=eq.${profile.familyMemberId}`,
      );
      const ids = links.map((link) => link.patient_id);
      const patients = ids.length
        ? await adminRest<Patient[]>(
            `patients?select=id,full_name,birth_date,phone,city_state,status,is_demo,photo_path&id=${inFilter(ids)}&deleted_at=is.null&order=full_name.asc`,
          )
        : [];
      const linkMap = new Map(links.map((link) => [link.patient_id, link]));
      response.status(200).json({
        patients: await Promise.all(patients.map(async (patient) => ({
          ...patient,
          photo_url: patient.photo_path ? await createPhotoSignedUrl(String(patient.photo_path)) : null,
          ...linkMap.get(patient.id),
        }))),
      });
      return;
    }

    if (request.method === "DELETE") {
      if (profile.role !== "gestao") {
        response.status(403).json({ error: "Apenas a Gestão pode remover pacientes." });
        return;
      }
      const rawId = request.query?.id;
      const id = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!id) {
        response.status(400).json({ error: "Identificador do paciente ausente." });
        return;
      }
      const existing = await adminRest<Patient[]>(
        "patients?select=id,full_name,deleted_at&id=eq." + encodeURIComponent(id) + "&deleted_at=is.null&limit=1",
      );
      if (!existing[0]) {
        response.status(404).json({ error: "Paciente não encontrado ou já removido." });
        return;
      }
      const now = new Date().toISOString();
      await adminRest("patients?id=eq." + encodeURIComponent(id) + "&deleted_at=is.null", {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "inativo", deleted_at: now, updated_at: now }),
      });
      await adminRest("professional_patient_assignments?patient_id=eq." + encodeURIComponent(id) + "&active=eq.true", {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ active: false, updated_at: now }),
      });
      await adminRest("patient_family_links?patient_id=eq." + encodeURIComponent(id), {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          can_view_schedule: false, can_view_attendance: false, can_view_care_records: false,
          can_view_vital_signs: false, can_view_incidents: false, can_view_documents: false,
          updated_at: now,
        }),
      });
      await writeAudit(profile, "PATIENT_REMOVED", id, existing[0].full_name + " — cadastro removido; prontuário e histórico preservados.");
      response.status(200).json({ message: "Paciente removido das listas ativas. O prontuário e os históricos foram preservados." });
      return;
    }

    if (request.method === "POST") {
      if (profile.role !== "gestao") {
        response.status(403).json({ error: "Apenas a Gestão pode cadastrar pacientes." });
        return;
      }
      const body = (request.body ?? {}) as Record<string, unknown>;
      const fullName = clean(body.fullName);
      const address = clean(body.address);
      if (!fullName || !address) {
        response.status(400).json({ error: "Nome completo e endereço do paciente são obrigatórios." });
        return;
      }
      const id = randomUUID();
      const now = new Date().toISOString();
      await adminRest("patients", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          id,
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
          status: "ativo",
          is_demo: false,
          created_at: now,
          updated_at: now,
        }),
      });
      await writeAudit(profile, "PATIENT_CREATED", id, fullName);
      const rows = await adminRest<Patient[]>(`patients?select=*&id=eq.${id}&limit=1`);
      response.status(201).json({ patient: rows[0] });
      return;
    }

    response.status(405).json({ error: "Método não permitido." });
  } catch (error) {
    console.error("S&L Acolher patients API error:", error);
    response.status(502).json({ error: "Não foi possível processar os dados dos pacientes." });
  }
}
