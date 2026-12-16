import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'sl_acolher.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('gestao', 'profissional', 'familiar')),
    status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
    phone TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    reset_token_hash TEXT,
    reset_expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS patients (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    birth_date TEXT,
    cpf_masked TEXT,
    phone TEXT,
    address TEXT NOT NULL,
    city_state TEXT,
    emergency_contact TEXT,
    emergency_phone TEXT,
    clinical_notes TEXT,
    care_plan TEXT,
    internal_management_notes TEXT,
    status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS professionals (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('cuidador', 'tecnico_enfermagem')),
    registration_number TEXT,
    phone TEXT,
    email TEXT NOT NULL,
    specialties TEXT,
    availability TEXT,
    status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS family_members (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    relationship TEXT,
    phone TEXT,
    email TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'suspenso')),
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS patient_family_links (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    family_member_id TEXT NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
    can_view_schedule INTEGER NOT NULL DEFAULT 1,
    can_view_attendance INTEGER NOT NULL DEFAULT 1,
    can_view_care_records INTEGER NOT NULL DEFAULT 1,
    can_view_vital_signs INTEGER NOT NULL DEFAULT 1,
    can_view_incidents INTEGER NOT NULL DEFAULT 1,
    can_view_documents INTEGER NOT NULL DEFAULT 1,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (patient_id, family_member_id)
  );

  CREATE TABLE IF NOT EXISTS professional_patient_assignments (
    id TEXT PRIMARY KEY,
    professional_id TEXT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    is_primary INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (professional_id, patient_id)
  );

  CREATE TABLE IF NOT EXISTS shifts (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    professional_id TEXT REFERENCES professionals(id) ON DELETE SET NULL,
    shift_type TEXT NOT NULL CHECK (shift_type IN ('12x36', '24h', 'personalizado')),
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado', 'em_andamento', 'concluido', 'descoberto', 'falta', 'substituido', 'cancelado')),
    replacement_professional_id TEXT REFERENCES professionals(id) ON DELETE SET NULL,
    notes TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shift_attendance (
    id TEXT PRIMARY KEY,
    shift_id TEXT NOT NULL UNIQUE REFERENCES shifts(id) ON DELETE CASCADE,
    professional_id TEXT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    check_in_at TEXT,
    check_in_lat REAL,
    check_in_lng REAL,
    check_in_location_note TEXT,
    check_out_at TEXT,
    check_out_lat REAL,
    check_out_lng REAL,
    check_out_location_note TEXT,
    final_notes TEXT,
    delay_minutes INTEGER NOT NULL DEFAULT 0,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS care_records (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    professional_id TEXT NOT NULL REFERENCES professionals(id) ON DELETE RESTRICT,
    shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
    record_type TEXT NOT NULL CHECK (record_type IN ('evolucao', 'alimentacao_hidratacao', 'eliminacoes', 'enfermagem', 'retificacao')),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    feeding_status TEXT,
    hydration_ml INTEGER,
    elimination_notes TEXT,
    is_nursing_procedure INTEGER NOT NULL DEFAULT 0,
    released_to_family INTEGER NOT NULL DEFAULT 0,
    is_finalized INTEGER NOT NULL DEFAULT 1,
    parent_record_id TEXT REFERENCES care_records(id) ON DELETE RESTRICT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vital_signs (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    professional_id TEXT NOT NULL REFERENCES professionals(id) ON DELETE RESTRICT,
    shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
    blood_pressure TEXT,
    heart_rate INTEGER,
    temperature REAL,
    oxygen_saturation INTEGER,
    respiratory_rate INTEGER,
    capillary_glucose INTEGER,
    notes TEXT,
    released_to_family INTEGER NOT NULL DEFAULT 0,
    is_finalized INTEGER NOT NULL DEFAULT 1,
    parent_record_id TEXT REFERENCES vital_signs(id) ON DELETE RESTRICT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    professional_id TEXT REFERENCES professionals(id) ON DELETE SET NULL,
    shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
    severity TEXT NOT NULL CHECK (severity IN ('baixa', 'media', 'alta', 'critica')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    action_taken TEXT,
    status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'em_analise', 'resolvida')),
    released_to_family INTEGER NOT NULL DEFAULT 0,
    resolution_notes TEXT,
    is_finalized INTEGER NOT NULL DEFAULT 1,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS handovers (
    id TEXT PRIMARY KEY,
    shift_id TEXT NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    from_professional_id TEXT NOT NULL REFERENCES professionals(id) ON DELETE RESTRICT,
    to_professional_id TEXT REFERENCES professionals(id) ON DELETE SET NULL,
    summary TEXT NOT NULL,
    pending_tasks TEXT,
    medication_alerts TEXT,
    is_finalized INTEGER NOT NULL DEFAULT 1,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    patient_id TEXT REFERENCES patients(id) ON DELETE CASCADE,
    professional_id TEXT REFERENCES professionals(id) ON DELETE CASCADE,
    uploaded_by_profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
    category TEXT NOT NULL CHECK (category IN ('documento_paciente', 'documento_profissional', 'foto_atendimento', 'comunicado')),
    title TEXT NOT NULL,
    description TEXT,
    file_name TEXT,
    mime_type TEXT,
    file_size INTEGER,
    storage_path TEXT,
    released_to_family INTEGER NOT NULL DEFAULT 0,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    recipient_profile_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
    recipient_role TEXT CHECK (recipient_role IN ('gestao', 'profissional', 'familiar')),
    patient_id TEXT REFERENCES patients(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_profile_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_shifts_patient_start ON shifts(patient_id, start_at);
  CREATE INDEX IF NOT EXISTS idx_shifts_prof_start ON shifts(professional_id, start_at);
  CREATE INDEX IF NOT EXISTS idx_care_records_patient ON care_records(patient_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_vital_signs_patient ON vital_signs(patient_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_profile_id, is_read);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
`);

export const newId = (): string => crypto.randomUUID();
export const nowIso = (): string => new Date().toISOString();

const defaultSettings: Record<string, string> = {
  companyName: 'S&L Acolher Home Care',
  supportPhone: '(11) 99999-0000',
  shiftToleranceMinutes: '15',
  allowGeolocation: 'true',
  autoReleaseVitalsToFamily: 'false',
};

const insertSettingStmt = db.prepare(
  'INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)',
);
for (const [key, value] of Object.entries(defaultSettings)) {
  insertSettingStmt.run(key, value, nowIso());
}

export function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM system_settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const out: Record<string, string> = {};
  for (const row of rows) {
    out[row.key] = row.value;
  }
  return out;
}

export function writeAuditLog(params: {
  actorProfileId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: string;
}): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_profile_id, actor_name, actor_role, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    newId(),
    params.actorProfileId,
    params.actorName,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId,
    params.details ?? null,
    nowIso(),
  );
}

export function createNotification(params: {
  recipientProfileId?: string | null;
  recipientRole?: 'gestao' | 'profissional' | 'familiar' | null;
  patientId?: string | null;
  eventType: string;
  title: string;
  message: string;
  isDemo?: boolean;
}): void {
  db.prepare(
    `INSERT INTO notifications (id, recipient_profile_id, recipient_role, patient_id, event_type, title, message, is_read, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(
    newId(),
    params.recipientProfileId ?? null,
    params.recipientRole ?? null,
    params.patientId ?? null,
    params.eventType,
    params.title,
    params.message,
    params.isDemo ? 1 : 0,
    nowIso(),
  );
}

export function notifyGestaoAndLinkedFamily(params: {
  patientId: string;
  eventType: string;
  title: string;
  familyMessage: string;
  gestaoMessage: string;
  isDemo?: boolean;
}): void {
  const gestaoUsers = db
    .prepare("SELECT id FROM profiles WHERE role = 'gestao' AND status = 'ativo'")
    .all() as Array<{ id: string }>;
  for (const g of gestaoUsers) {
    createNotification({
      recipientProfileId: g.id,
      recipientRole: 'gestao',
      patientId: params.patientId,
      eventType: params.eventType,
      title: params.title,
      message: params.gestaoMessage,
      isDemo: params.isDemo,
    });
  }

  const familyUsers = db
    .prepare(
      `SELECT fm.profile_id
       FROM patient_family_links pfl
       JOIN family_members fm ON fm.id = pfl.family_member_id
       JOIN profiles p ON p.id = fm.profile_id
       WHERE pfl.patient_id = ? AND fm.status = 'ativo' AND p.status = 'ativo'`,
    )
    .all(params.patientId) as Array<{ profile_id: string }>;

  for (const f of familyUsers) {
    createNotification({
      recipientProfileId: f.profile_id,
      recipientRole: 'familiar',
      patientId: params.patientId,
      eventType: params.eventType,
      title: params.title,
      message: params.familyMessage,
      isDemo: params.isDemo,
    });
  }
}
