export type UserRole = 'gestao' | 'profissional' | 'familiar';
export type ProfessionalCategory = 'cuidador' | 'tecnico_enfermagem';

export interface AuthProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: 'ativo' | 'inativo';
  phone: string | null;
  professionalId?: string | null;
  professionalCategory?: ProfessionalCategory | null;
  familyMemberId?: string | null;
  familyStatus?: 'ativo' | 'suspenso' | null;
  photoUrl?: string | null;
  isPrimaryAdmin: boolean;
}

export interface Patient {
  id: string;
  full_name: string;
  birth_date: string | null;
  cpf_masked: string | null;
  phone: string | null;
  address: string;
  city_state: string | null;
  emergency_contact: string | null;
  emergency_phone: string | null;
  clinical_notes: string | null;
  care_plan: string | null;
  internal_management_notes?: string | null;
  sex?: string | null;
  blood_type?: string | null;
  allergies?: string | null;
  diagnoses?: string | null;
  comorbidities?: string | null;
  surgeries?: string | null;
  hospitalizations?: string | null;
  medications?: string | null;
  mobility?: string | null;
  functional_dependency?: string | null;
  fall_risk?: string | null;
  diet?: string | null;
  swallowing?: string | null;
  skin_wounds?: string | null;
  assistive_devices?: string | null;
  physician_name?: string | null;
  physician_phone?: string | null;
  special_care?: string | null;
  care_goals?: string | null;
  status: 'ativo' | 'inativo';
  is_demo: number;
  photo_url?: string | null;
  created_at: string;
  updated_at: string;
  // Present when queried as familiar
  can_view_schedule?: number;
  can_view_attendance?: number;
  can_view_care_records?: number;
  can_view_vital_signs?: number;
  can_view_incidents?: number;
  can_view_documents?: number;
}

export interface Professional {
  id: string;
  profile_id: string;
  full_name: string;
  category: ProfessionalCategory;
  registration_number: string | null;
  phone: string | null;
  email: string;
  specialties: string | null;
  availability: string | null;
  status: 'ativo' | 'inativo';
  is_demo: number;
  photo_url?: string | null;
  created_at: string;
}

export interface ProfessionalAssignment {
  id: string;
  professional_id: string;
  patient_id: string;
  patient_name: string;
  is_primary: number;
  active: number;
}

export interface FamilyMember {
  id: string;
  profile_id: string;
  full_name: string;
  relationship: string | null;
  phone: string | null;
  email: string;
  status: 'ativo' | 'suspenso';
  is_demo: number;
  photo_url?: string | null;
  created_at: string;
}

export interface PatientFamilyLink {
  id: string;
  patient_id: string;
  patient_name: string;
  family_member_id: string;
  can_view_schedule: number;
  can_view_attendance: number;
  can_view_care_records: number;
  can_view_vital_signs: number;
  can_view_incidents: number;
  can_view_documents: number;
}

export type ShiftStatus =
  | 'agendado'
  | 'em_andamento'
  | 'concluido'
  | 'descoberto'
  | 'falta'
  | 'substituido'
  | 'cancelado';

export interface Shift {
  id: string;
  patient_id: string;
  patient_name: string;
  patient_address?: string;
  professional_id: string | null;
  professional_name: string | null;
  professional_category: ProfessionalCategory | null;
  replacement_professional_id: string | null;
  replacement_name?: string | null;
  shift_type: '12x36' | '24h' | 'personalizado';
  start_at: string;
  end_at: string;
  status: ShiftStatus;
  professional_confirmed_at?: string | null;
  professional_confirmation_requested_at?: string | null;
  notes: string | null;
  absence_request?: {
    id: string;
    status: 'pendente' | 'aprovada' | 'recusada';
    reason: string;
    professional_id: string;
    created_at: string;
  } | null;
  check_in_at: string | null;
  check_in_lat?: number | null;
  check_in_lng?: number | null;
  check_in_address?: string | null;
  check_in_location_note?: string | null;
  check_out_at: string | null;
  check_out_lat?: number | null;
  check_out_lng?: number | null;
  check_out_address?: string | null;
  check_out_location_note?: string | null;
  attendance_professional_id?: string | null;
  attendance_professional_name?: string | null;
  final_notes?: string | null;
  delay_minutes?: number;
  is_demo: number;
}

export interface CareRecord {
  id: string;
  patient_id: string;
  patient_name: string;
  professional_id: string;
  professional_name: string;
  professional_category: ProfessionalCategory;
  shift_id: string | null;
  record_type:
    | 'evolucao'
    | 'alimentacao_hidratacao'
    | 'eliminacoes'
    | 'enfermagem'
    | 'retificacao';
  title: string;
  content: string;
  feeding_status: string | null;
  hydration_ml: number | null;
  elimination_notes: string | null;
  is_nursing_procedure: number;
  released_to_family: number;
  is_finalized: number;
  parent_record_id: string | null;
  is_demo: number;
  created_at: string;
}

export interface VitalSign {
  id: string;
  patient_id: string;
  patient_name: string;
  professional_id: string;
  professional_name: string;
  shift_id: string | null;
  blood_pressure: string | null;
  heart_rate: number | null;
  temperature: number | null;
  oxygen_saturation: number | null;
  respiratory_rate: number | null;
  capillary_glucose: number | null;
  notes: string | null;
  released_to_family: number;
  is_finalized: number;
  is_demo: number;
  created_at: string;
}

export interface Incident {
  id: string;
  patient_id: string;
  patient_name: string;
  professional_id: string | null;
  professional_name: string | null;
  shift_id: string | null;
  severity: 'baixa' | 'media' | 'alta' | 'critica';
  title: string;
  description: string;
  action_taken: string | null;
  status: 'aberta' | 'em_analise' | 'resolvida';
  released_to_family: number;
  resolution_notes: string | null;
  is_demo: number;
  created_at: string;
}

export interface Handover {
  id: string;
  shift_id: string;
  patient_id: string;
  patient_name: string;
  from_professional_id: string;
  from_professional_name: string;
  summary: string;
  pending_tasks: string | null;
  medication_alerts: string | null;
  is_demo: number;
  created_at: string;
}

export interface DocumentItem {
  id: string;
  patient_id: string | null;
  patient_name: string | null;
  professional_id: string | null;
  professional_name: string | null;
  uploaded_by_name: string;
  category:
    | 'documento_paciente'
    | 'documento_profissional'
    | 'foto_atendimento'
    | 'comunicado';
  title: string;
  description: string | null;
  expiration_date?: string | null;
  file_name: string | null;
  mime_type: string | null;
  file_size: number | null;
  released_to_family: number;
  is_demo: number;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  event_type: string;
  title: string;
  message: string;
  is_read: number;
  is_demo: number;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string | null;
  created_at: string;
}
