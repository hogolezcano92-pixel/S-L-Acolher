-- S&L ACOLHER — Schema Relacional Completo para Supabase (PostgreSQL + RLS + Storage)
-- Executar no SQL Editor do Supabase para provisionamento em produção.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILES (vinculado a auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('gestao', 'profissional', 'familiar')),
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  phone TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PATIENTS
CREATE TABLE IF NOT EXISTS public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  birth_date DATE,
  cpf_masked TEXT,
  phone TEXT,
  address TEXT NOT NULL,
  city_state TEXT,
  emergency_contact TEXT,
  emergency_phone TEXT,
  clinical_notes TEXT,
  care_plan TEXT,
  internal_management_notes TEXT,
  sex TEXT,
  blood_type TEXT,
  allergies TEXT,
  diagnoses TEXT,
  comorbidities TEXT,
  surgeries TEXT,
  hospitalizations TEXT,
  medications TEXT,
  mobility TEXT,
  functional_dependency TEXT,
  fall_risk TEXT,
  diet TEXT,
  swallowing TEXT,
  skin_wounds TEXT,
  assistive_devices TEXT,
  physician_name TEXT,
  physician_phone TEXT,
  special_care TEXT,
  care_goals TEXT,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. PROFESSIONALS
CREATE TABLE IF NOT EXISTS public.professionals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('cuidador', 'tecnico_enfermagem')),
  registration_number TEXT,
  phone TEXT,
  email TEXT NOT NULL,
  specialties TEXT,
  availability TEXT,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. FAMILY MEMBERS
CREATE TABLE IF NOT EXISTS public.family_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  relationship TEXT,
  phone TEXT,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'suspenso')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. PATIENT FAMILY LINKS (permissões granulares)
CREATE TABLE IF NOT EXISTS public.patient_family_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  family_member_id UUID NOT NULL REFERENCES public.family_members(id) ON DELETE CASCADE,
  can_view_schedule BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_attendance BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_care_records BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_vital_signs BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_incidents BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_documents BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (patient_id, family_member_id)
);

-- 6. PROFESSIONAL PATIENT ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.professional_patient_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (professional_id, patient_id)
);

-- 7. SHIFTS
CREATE TABLE IF NOT EXISTS public.shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professionals(id) ON DELETE SET NULL,
  shift_type TEXT NOT NULL CHECK (shift_type IN ('12x36', '24h', 'personalizado')),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado', 'em_andamento', 'concluido', 'descoberto', 'falta', 'substituido', 'cancelado')),
  replacement_professional_id UUID REFERENCES public.professionals(id) ON DELETE SET NULL,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_at > start_at)
);

-- 8. SHIFT ATTENDANCE
CREATE TABLE IF NOT EXISTS public.shift_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL UNIQUE REFERENCES public.shifts(id) ON DELETE CASCADE,
  professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  check_in_at TIMESTAMPTZ,
  check_in_lat DOUBLE PRECISION,
  check_in_lng DOUBLE PRECISION,
  check_in_location_note TEXT,
  check_in_address TEXT,
  check_out_at TIMESTAMPTZ,
  check_out_lat DOUBLE PRECISION,
  check_out_lng DOUBLE PRECISION,
  check_out_location_note TEXT,
  check_out_address TEXT,
  final_notes TEXT,
  delay_minutes INTEGER NOT NULL DEFAULT 0,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. CARE RECORDS (imutável após finalização; correções via parent_record_id)
CREATE TABLE IF NOT EXISTS public.care_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE RESTRICT,
  shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('evolucao', 'alimentacao_hidratacao', 'eliminacoes', 'enfermagem', 'retificacao')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  feeding_status TEXT,
  hydration_ml INTEGER,
  elimination_notes TEXT,
  is_nursing_procedure BOOLEAN NOT NULL DEFAULT FALSE,
  released_to_family BOOLEAN NOT NULL DEFAULT FALSE,
  is_finalized BOOLEAN NOT NULL DEFAULT TRUE,
  parent_record_id UUID REFERENCES public.care_records(id) ON DELETE RESTRICT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. VITAL SIGNS
CREATE TABLE IF NOT EXISTS public.vital_signs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE RESTRICT,
  shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  blood_pressure TEXT,
  heart_rate INTEGER,
  temperature NUMERIC(4,1),
  oxygen_saturation INTEGER,
  respiratory_rate INTEGER,
  capillary_glucose INTEGER,
  notes TEXT,
  released_to_family BOOLEAN NOT NULL DEFAULT FALSE,
  is_finalized BOOLEAN NOT NULL DEFAULT TRUE,
  parent_record_id UUID REFERENCES public.vital_signs(id) ON DELETE RESTRICT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. INCIDENTS
CREATE TABLE IF NOT EXISTS public.incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professionals(id) ON DELETE SET NULL,
  shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  severity TEXT NOT NULL CHECK (severity IN ('baixa', 'media', 'alta', 'critica')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  action_taken TEXT,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'em_analise', 'resolvida')),
  released_to_family BOOLEAN NOT NULL DEFAULT FALSE,
  resolution_notes TEXT,
  is_finalized BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. HANDOVERS
CREATE TABLE IF NOT EXISTS public.handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  from_professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE RESTRICT,
  to_professional_id UUID REFERENCES public.professionals(id) ON DELETE SET NULL,
  summary TEXT NOT NULL,
  pending_tasks TEXT,
  medication_alerts TEXT,
  is_finalized BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. DOCUMENTS & ANNOUNCEMENTS
CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.patients(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professionals(id) ON DELETE CASCADE,
  uploaded_by_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  category TEXT NOT NULL CHECK (category IN ('documento_paciente', 'documento_profissional', 'foto_atendimento', 'comunicado')),
  title TEXT NOT NULL,
  description TEXT,
  file_name TEXT,
  mime_type TEXT,
  file_size BIGINT,
  storage_path TEXT,
  released_to_family BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_role TEXT CHECK (recipient_role IN ('gestao', 'profissional', 'familiar')),
  patient_id UUID REFERENCES public.patients(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. AUDIT LOGS
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_shifts_patient_start ON public.shifts(patient_id, start_at);
CREATE INDEX IF NOT EXISTS idx_shifts_prof_start ON public.shifts(professional_id, start_at);
CREATE INDEX IF NOT EXISTS idx_care_records_patient ON public.care_records(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vital_signs_patient ON public.vital_signs(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON public.incidents(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_profile_id, is_read);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, created_at DESC);

-- RLS ENABLEMENT
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_family_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_patient_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vital_signs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- HELPER FUNCTIONS FOR RLS
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND status = 'ativo';
$$;

CREATE OR REPLACE FUNCTION public.is_gestao()
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT COALESCE(public.current_user_role() = 'gestao', FALSE);
$$;

-- RLS POLICIES (exemplos principais)
CREATE POLICY "gestao_all_profiles" ON public.profiles FOR ALL USING (public.is_gestao());
CREATE POLICY "self_read_profile" ON public.profiles FOR SELECT USING (id = auth.uid());

CREATE POLICY "gestao_all_patients" ON public.patients FOR ALL USING (public.is_gestao());
CREATE POLICY "prof_read_assigned_patients" ON public.patients FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.professional_patient_assignments ppa
    JOIN public.professionals p ON p.id = ppa.professional_id
    WHERE p.profile_id = auth.uid() AND ppa.patient_id = patients.id AND ppa.active = TRUE
  )
);
CREATE POLICY "family_read_linked_patients" ON public.patients FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.patient_family_links pfl
    JOIN public.family_members fm ON fm.id = pfl.family_member_id
    WHERE fm.profile_id = auth.uid() AND fm.status = 'ativo' AND pfl.patient_id = patients.id
  )
);
