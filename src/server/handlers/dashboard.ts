import {
  adminRest,
  getAuthenticatedProfile,
} from "../supabase-api.ts";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

type ShiftRow = {
  id: string;
  patient_id: string;
  professional_id: string | null;
  replacement_professional_id: string | null;
  status: string;
  start_at: string;
  end_at: string;
  [key: string]: unknown;
};
type PatientRow = { id: string; full_name: string };
type ProfessionalRow = { id: string; full_name: string; category?: string };
type AttendanceRow = {
  shift_id: string;
  check_in_at: string | null;
  check_out_at: string | null;
  delay_minutes?: number;
};
type IncidentRow = {
  id: string;
  patient_id: string;
  professional_id: string | null;
  [key: string]: unknown;
};

const inFilter = (ids: string[]) => `in.(${ids.join(",")})`;

export default async function handler(
  request: { method?: string; headers: { authorization?: string } },
  response: ApiResponse,
): Promise<void> {
  if (request.method !== "GET") {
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
      response.status(403).json({ error: "Acesso restrito à Gestão Operacional." });
      return;
    }

    const now = new Date();
    // São Paulo permanece em UTC-3; os limites abaixo representam meia-noite local.
    const localDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);
    const [localYear, localMonth, localDay] = localDate.split("-").map(Number);
    const todayStart = new Date(Date.UTC(localYear, localMonth - 1, localDay, 3)).toISOString();
    const tomorrowStart = new Date(Date.UTC(localYear, localMonth - 1, localDay + 1, 3)).toISOString();
    const nowIso = now.toISOString();

    const [
      patients,
      professionals,
      todayShifts,
      activeShifts,
      uncovered,
      pendingCheckInShifts,
      pendingCheckOutAttendance,
      openIncidents,
      recentShifts,
      pendingConfirmationsList,
      expiringProfessionalDocuments,
      recentlyCompletedShifts,
    ] = await Promise.all([
      adminRest<PatientRow[]>("patients?select=id,full_name&status=eq.ativo&is_demo=eq.false"),
      adminRest<ProfessionalRow[]>("professionals?select=id&status=eq.ativo&is_demo=eq.false"),
      adminRest<ShiftRow[]>(`shifts?select=id&and=(start_at.gte.${todayStart},start_at.lt.${tomorrowStart})&status=neq.cancelado&is_demo=eq.false`),
      adminRest<ShiftRow[]>("shifts?select=id&status=eq.em_andamento&is_demo=eq.false"),
      adminRest<ShiftRow[]>("shifts?select=id&or=(status.eq.descoberto,professional_id.is.null)&status=neq.cancelado&is_demo=eq.false"),
      adminRest<ShiftRow[]>(`shifts?select=id,start_at&status=eq.agendado&professional_id=not.is.null&is_demo=eq.false&start_at=lte.${nowIso}`),
      adminRest<AttendanceRow[]>("shift_attendance?select=shift_id&check_in_at=not.is.null&check_out_at=is.null&is_demo=eq.false"),
      adminRest<IncidentRow[]>("incidents?select=id,patient_id,professional_id&status=in.(aberta,em_analise)&is_demo=eq.false&order=created_at.desc&limit=6"),
      adminRest<ShiftRow[]>("shifts?select=*&status=neq.cancelado&is_demo=eq.false&order=start_at.desc&limit=12"),
      adminRest<ShiftRow[]>(`shifts?select=id,start_at&status=eq.agendado&is_demo=eq.false&professional_confirmed_at=is.null&or=(professional_id.not.is.null,replacement_professional_id.not.is.null)&and=(start_at.gte.${nowIso},start_at.lte.${new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()})`),
      adminRest<Array<{ id: string }>>(`documents?select=id&category=eq.documento_profissional&expiration_date=not.is.null&expiration_date=lte.${new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10)}&is_demo=eq.false`),
      adminRest<ShiftRow[]>(`shifts?select=id&status=eq.concluido&is_demo=eq.false&end_at=gte.${new Date(now.getTime() - 7 * 86400000).toISOString()}&order=end_at.desc`),
    ]);

    const uncoveredWithoutProfessional = await adminRest<ShiftRow[]>(
      "shifts?select=id&professional_id=is.null&status=neq.cancelado&is_demo=eq.false",
    );

    const pendingCheckInIds = pendingCheckInShifts.map((s) => s.id);
    const pendingCheckInAttendance = pendingCheckInIds.length
      ? await adminRest<AttendanceRow[]>(
          `shift_attendance?select=shift_id,check_in_at&shift_id=${inFilter(pendingCheckInIds)}`,
        )
      : [];
    const pendingInSet = new Set(
      pendingCheckInAttendance.filter((a) => a.check_in_at).map((a) => a.shift_id),
    );
    const pendingCheckIns = pendingCheckInShifts.filter((s) => !pendingInSet.has(s.id)).length;

    const completedShiftIds = recentlyCompletedShifts.map((s) => s.id);
    const completedWithEvolution = completedShiftIds.length
      ? await adminRest<Array<{ shift_id: string }>>(`care_records?select=shift_id&record_type=eq.evolucao&is_finalized=eq.true&is_demo=eq.false&shift_id=${inFilter(completedShiftIds)}`)
      : [];
    const shiftsMissingEvolution = completedShiftIds.filter((id) => !completedWithEvolution.some((record) => record.shift_id === id)).length;

    const pendingOutShiftIds = pendingCheckOutAttendance.map((a) => a.shift_id);
    const pendingOutShifts = pendingOutShiftIds.length
      ? await adminRest<ShiftRow[]>(
          `shifts?select=id&end_at=lte.${nowIso}&is_demo=eq.false&id=${inFilter(pendingOutShiftIds)}`,
        )
      : [];

    const recentPatientIds = [...new Set(recentShifts.map((s) => s.patient_id))];
    const recentProfessionalIds = [...new Set(
      recentShifts.flatMap((s) => [s.professional_id, s.replacement_professional_id].filter((id): id is string => Boolean(id))),
    )];
    const recentShiftIds = recentShifts.map((s) => s.id);
    const incidentPatientIds = [...new Set(openIncidents.map((i) => i.patient_id))];
    const incidentProfessionalIds = [...new Set(openIncidents.map((i) => i.professional_id).filter((id): id is string => Boolean(id)))];

    const [recentPatients, recentProfessionals, recentAttendance, incidentPatients, incidentProfessionals] = await Promise.all([
      recentPatientIds.length ? adminRest<PatientRow[]>(`patients?select=id,full_name&id=${inFilter(recentPatientIds)}`) : [],
      recentProfessionalIds.length ? adminRest<ProfessionalRow[]>(`professionals?select=id,full_name,category&id=${inFilter(recentProfessionalIds)}`) : [],
      recentShiftIds.length ? adminRest<AttendanceRow[]>(`shift_attendance?select=shift_id,check_in_at,check_out_at,delay_minutes&shift_id=${inFilter(recentShiftIds)}`) : [],
      incidentPatientIds.length ? adminRest<PatientRow[]>(`patients?select=id,full_name&id=${inFilter(incidentPatientIds)}`) : [],
      incidentProfessionalIds.length ? adminRest<ProfessionalRow[]>(`professionals?select=id,full_name&id=${inFilter(incidentProfessionalIds)}`) : [],
    ]);

    const patientMap = new Map(recentPatients.map((p) => [p.id, p.full_name]));
    const professionalMap = new Map(recentProfessionals.map((p) => [p.id, p]));
    const attendanceMap = new Map(recentAttendance.map((a) => [a.shift_id, a]));
    const recentShiftOutput = recentShifts.map((s) => {
      const activeProfessionalId = s.replacement_professional_id || s.professional_id;
      const professional = activeProfessionalId ? professionalMap.get(activeProfessionalId) : undefined;
      const attendance = attendanceMap.get(s.id);
      return {
        ...s,
        patient_name: patientMap.get(s.patient_id) ?? "Paciente",
        professional_name: professional?.full_name ?? null,
        professional_category: professional?.category ?? null,
        check_in_at: attendance?.check_in_at ?? null,
        check_out_at: attendance?.check_out_at ?? null,
        delay_minutes: attendance?.delay_minutes ?? 0,
      };
    });

    const incidentPatientMap = new Map(incidentPatients.map((p) => [p.id, p.full_name]));
    const incidentProfessionalMap = new Map(incidentProfessionals.map((p) => [p.id, p.full_name]));
    const openIncidentOutput = openIncidents.map((incident) => ({
      ...incident,
      patient_name: incidentPatientMap.get(incident.patient_id) ?? "Paciente",
      professional_name: incident.professional_id
        ? incidentProfessionalMap.get(incident.professional_id) ?? null
        : null,
    }));

    response.status(200).json({
      kpis: {
        activePatients: patients.length,
        totalProfessionals: professionals.length,
        todayShifts: todayShifts.length,
        activeShiftsCount: activeShifts.length,
        uncoveredShifts: Math.max(uncovered.length, uncoveredWithoutProfessional.length),
        pendingCheckIns,
        pendingCheckOuts: pendingOutShifts.length,
        pendingConfirmations: pendingConfirmationsList.length,
        expiringProfessionalDocuments: expiringProfessionalDocuments.length,
        shiftsMissingEvolution,
        openIncidents: openIncidents.length,
      },
      recentShifts: recentShiftOutput,
      openIncidentList: openIncidentOutput,
    });
  } catch (error) {
    console.error("S&L Acolher manager dashboard error:", error);
    response.status(502).json({ error: "Não foi possível carregar o painel da Gestão." });
  }
}
