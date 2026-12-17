import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import {
  getFamilyLinkForPatient,
  hashPassword,
  isProfessionalAssignedToPatient,
  loadAuthProfileById,
  requireAuth,
  requireRole,
  signSessionToken,
  verifyPassword,
  type AuthRequest,
  type UserRole,
} from './auth.ts';
import {
  createNotification,
  db,
  getSettingsMap,
  newId,
  notifyGestaoAndLinkedFamily,
  nowIso,
  UPLOADS_DIR,
  writeAuditLog,
} from './db.ts';
import { clearDemoEnvironment, hasDemoData, seedDemoEnvironment } from './demo.ts';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

const MIME_EXT_MAP: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'text/plain': '.txt',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function hasGestaoAccount(): boolean {
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM profiles WHERE role = 'gestao'")
    .get() as { cnt: number };
  return row.cnt > 0;
}

function findShiftConflict(
  professionalId: string,
  startAt: string,
  endAt: string,
  excludeShiftId?: string,
) {
  return db
    .prepare(
      `SELECT s.id, s.start_at, s.end_at, p.full_name as patient_name
       FROM shifts s
       JOIN patients p ON p.id = s.patient_id
       WHERE (s.professional_id = ? OR s.replacement_professional_id = ?)
         AND s.status NOT IN ('cancelado', 'falta', 'substituido')
         AND s.id != ?
         AND s.start_at < ?
         AND s.end_at > ?`,
    )
    .get(
      professionalId,
      professionalId,
      excludeShiftId ?? '',
      endAt,
      startAt,
    ) as
    | { id: string; start_at: string; end_at: string; patient_name: string }
    | undefined;
}

export function createApiRouter() {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'sl-acolher' });
  });

  // ==========================================
  // AUTH & FIRST-RUN BOOTSTRAP
  // ==========================================

  router.get('/auth/status', (_req, res) => {
    res.json({
      hasAdmin: hasGestaoAccount(),
      hasDemoData: hasDemoData(),
      supabaseConfigured: Boolean(
        process.env['VITE_SUPABASE_URL'] &&
          process.env['VITE_SUPABASE_ANON_KEY'],
      ),
    });
  });

  router.post('/auth/bootstrap-admin', (req: Request, res: Response) => {
    if (hasGestaoAccount()) {
      res.status(409).json({
        error: 'A conta principal de Gestão Operacional já foi configurada.',
      });
      return;
    }
    const { fullName, email, password, phone, bootstrapPasscode } = req.body ?? {};
    const requiredPasscode = process.env['ADMIN_BOOTSTRAP_PASSCODE']?.trim();
    if (requiredPasscode && bootstrapPasscode !== requiredPasscode) {
      res.status(403).json({
        error: 'Código de ativação inválido.',
      });
      return;
    }
    if (
      typeof fullName !== 'string' ||
      fullName.trim().length < 2 ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      res.status(400).json({
        error: 'Informe nome completo, e-mail válido e senha com no mínimo 8 caracteres.',
      });
      return;
    }

    const id = newId();
    const ts = nowIso();
    const cleanEmail = email.trim().toLowerCase();

    try {
      db.prepare(
        `INSERT INTO profiles (id, email, password_hash, full_name, role, status, phone, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'gestao', 'ativo', ?, 0, ?, ?)`,
      ).run(
        id,
        cleanEmail,
        hashPassword(password),
        fullName.trim(),
        typeof phone === 'string' ? phone.trim() : null,
        ts,
        ts,
      );

      writeAuditLog({
        actorProfileId: id,
        actorName: fullName.trim(),
        actorRole: 'gestao',
        action: 'ADMIN_BOOTSTRAPPED',
        entityType: 'profiles',
        entityId: id,
        details: 'Conta inicial da Gestão Operacional criada.',
      });

      const profile = loadAuthProfileById(id)!;
      const token = signSessionToken(profile.id, profile.role);
      res.status(201).json({ token, profile });
    } catch (err) {
      console.error('Bootstrap error:', err);
      res.status(400).json({ error: 'Não foi possível criar a conta inicial.' });
    }
  });

  router.post('/auth/login', (req: Request, res: Response) => {
    const { email, password, selectedRole } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(400).json({ error: 'Informe e-mail e senha para entrar.' });
      return;
    }

    const row = db
      .prepare(
        'SELECT id, email, password_hash, full_name, role, status FROM profiles WHERE email = ?',
      )
      .get(email.trim().toLowerCase()) as
      | {
          id: string;
          email: string;
          password_hash: string;
          full_name: string;
          role: UserRole;
          status: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      return;
    }

    const profile = loadAuthProfileById(row.id);
    if (!profile) {
      res.status(403).json({
        error: 'Seu acesso está inativo ou suspenso. Contate a gestão operacional.',
      });
      return;
    }

    const token = signSessionToken(profile.id, profile.role);
    const redirectedFromPortal =
      selectedRole && selectedRole !== profile.role ? profile.role : null;

    writeAuditLog({
      actorProfileId: profile.id,
      actorName: profile.fullName,
      actorRole: profile.role,
      action: 'LOGIN',
      entityType: 'profiles',
      entityId: profile.id,
    });

    res.json({
      token,
      profile,
      redirectedNotice: redirectedFromPortal
        ? `Sua conta pertence ao perfil ${
            profile.role === 'gestao'
              ? 'Gestão Operacional'
              : profile.role === 'profissional'
                ? 'Profissional'
                : 'Familiar'
          }. Você foi direcionado automaticamente conforme a permissão cadastrada.`
        : null,
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({ profile: req.authProfile });
  });

  router.post('/auth/forgot-password', (req: Request, res: Response) => {
    const { email } = req.body ?? {};
    if (typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }
    const row = db
      .prepare('SELECT id, full_name, role FROM profiles WHERE email = ? AND status = ?')
      .get(email.trim().toLowerCase(), 'ativo') as
      | { id: string; full_name: string; role: string }
      | undefined;

    if (row) {
      const resetToken = crypto.randomBytes(4).toString('hex').toUpperCase();
      const tokenHash = crypto
        .createHash('sha256')
        .update(resetToken)
        .digest('hex');
      const expires = new Date(Date.now() + 1000 * 60 * 30).toISOString();

      db.prepare(
        'UPDATE profiles SET reset_token_hash = ?, reset_expires_at = ?, updated_at = ? WHERE id = ?',
      ).run(tokenHash, expires, nowIso(), row.id);

      // Notify gestao so coordination can securely assist if email relay is absent
      const gestaoList = db
        .prepare("SELECT id FROM profiles WHERE role = 'gestao' AND status = 'ativo'")
        .all() as Array<{ id: string }>;
      for (const g of gestaoList) {
        createNotification({
          recipientProfileId: g.id,
          recipientRole: 'gestao',
          eventType: 'password_reset_request',
          title: 'Solicitação de redefinição de senha',
          message: `${row.full_name} (${email.trim().toLowerCase()}) solicitou recuperação de senha. Código temporário válido por 30 min: ${resetToken}`,
        });
      }

      writeAuditLog({
        actorProfileId: row.id,
        actorName: row.full_name,
        actorRole: row.role,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'profiles',
        entityId: row.id,
      });
    }

    res.json({
      message:
        'Se o e-mail estiver cadastrado e ativo, a solicitação de recuperação foi registrada. Para contas da equipe ou família, a coordenação recebe o código temporário nas notificações internas ou você pode concluí-la com o código recebido.',
    });
  });

  router.post('/auth/reset-password', (req: Request, res: Response) => {
    const { email, code, newPassword } = req.body ?? {};
    if (
      typeof email !== 'string' ||
      typeof code !== 'string' ||
      typeof newPassword !== 'string' ||
      newPassword.length < 8
    ) {
      res.status(400).json({
        error: 'Informe e-mail, código de recuperação e nova senha (mínimo 8 caracteres).',
      });
      return;
    }

    const tokenHash = crypto
      .createHash('sha256')
      .update(code.trim().toUpperCase())
      .digest('hex');

    const row = db
      .prepare(
        'SELECT id, full_name, role, reset_token_hash, reset_expires_at FROM profiles WHERE email = ?',
      )
      .get(email.trim().toLowerCase()) as
      | {
          id: string;
          full_name: string;
          role: string;
          reset_token_hash: string | null;
          reset_expires_at: string | null;
        }
      | undefined;

    if (
      !row ||
      !row.reset_token_hash ||
      !row.reset_expires_at ||
      row.reset_token_hash !== tokenHash ||
      new Date(row.reset_expires_at).getTime() < Date.now()
    ) {
      res.status(400).json({ error: 'Código inválido ou expirado.' });
      return;
    }

    db.prepare(
      `UPDATE profiles
       SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, updated_at = ?
       WHERE id = ?`,
    ).run(hashPassword(newPassword), nowIso(), row.id);

    writeAuditLog({
      actorProfileId: row.id,
      actorName: row.full_name,
      actorRole: row.role,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'profiles',
      entityId: row.id,
    });

    res.json({ message: 'Senha redefinida com sucesso. Faça login com a nova senha.' });
  });

  router.post('/auth/change-password', requireAuth, (req: AuthRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      newPassword.length < 8
    ) {
      res.status(400).json({
        error: 'Informe a senha atual e uma nova senha com pelo menos 8 caracteres.',
      });
      return;
    }

    const row = db
      .prepare('SELECT password_hash FROM profiles WHERE id = ?')
      .get(req.authProfile!.id) as { password_hash: string } | undefined;

    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'A senha atual não confere.' });
      return;
    }

    db.prepare('UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword),
      nowIso(),
      req.authProfile!.id,
    );

    writeAuditLog({
      actorProfileId: req.authProfile!.id,
      actorName: req.authProfile!.fullName,
      actorRole: req.authProfile!.role,
      action: 'PASSWORD_CHANGED',
      entityType: 'profiles',
      entityId: req.authProfile!.id,
    });

    res.json({ message: 'Senha atualizada com sucesso.' });
  });

  // ==========================================
  // DEMO DATA ISOLATION (GESTÃO ONLY)
  // ==========================================

  router.post(
    '/demo/seed',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { demoPassword } = req.body ?? {};
      if (typeof demoPassword !== 'string' || demoPassword.length < 8) {
        res.status(400).json({
          error: 'Defina uma senha temporária de teste com pelo menos 8 caracteres para os usuários de demonstração.',
        });
        return;
      }
      try {
        const result = seedDemoEnvironment(demoPassword, req.authProfile!);
        res.status(201).json(result);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Erro ao carregar dados de demonstração.',
        });
      }
    },
  );

  router.post(
    '/demo/clear',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      clearDemoEnvironment(req.authProfile!);
      res.json({ message: 'Dados de demonstração removidos com segurança.' });
    },
  );

  // ==========================================
  // DASHBOARD GESTÃO OPERACIONAL
  // ==========================================

  router.get(
    '/dashboard/gestao',
    requireAuth,
    requireRole('gestao'),
    (_req: AuthRequest, res: Response) => {
      const todayPrefix = new Date().toISOString().slice(0, 10);

      const activePatients = (
        db.prepare("SELECT COUNT(*) as c FROM patients WHERE status = 'ativo'").get() as {
          c: number;
        }
      ).c;

      const totalProfessionals = (
        db.prepare("SELECT COUNT(*) as c FROM professionals WHERE status = 'ativo'").get() as {
          c: number;
        }
      ).c;

      const todayShifts = (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM shifts WHERE substr(start_at, 1, 10) = ? AND status != 'cancelado'",
          )
          .get(todayPrefix) as { c: number }
      ).c;

      const activeShiftsCount = (
        db.prepare("SELECT COUNT(*) as c FROM shifts WHERE status = 'em_andamento'").get() as {
          c: number;
        }
      ).c;

      const uncoveredShifts = (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM shifts WHERE status = 'descoberto' OR (professional_id IS NULL AND status != 'cancelado')",
          )
          .get() as { c: number }
      ).c;

      const pendingCheckIns = (
        db
          .prepare(
            `SELECT COUNT(*) as c
             FROM shifts s
             LEFT JOIN shift_attendance sa ON sa.shift_id = s.id
             WHERE s.status = 'agendado'
               AND s.professional_id IS NOT NULL
               AND s.start_at <= ?
               AND (sa.check_in_at IS NULL)`,
          )
          .get(nowIso()) as { c: number }
      ).c;

      const pendingCheckOuts = (
        db
          .prepare(
            `SELECT COUNT(*) as c
             FROM shifts s
             JOIN shift_attendance sa ON sa.shift_id = s.id
             WHERE sa.check_in_at IS NOT NULL
               AND sa.check_out_at IS NULL
               AND s.end_at <= ?`,
          )
          .get(nowIso()) as { c: number }
      ).c;

      const openIncidents = (
        db
          .prepare("SELECT COUNT(*) as c FROM incidents WHERE status IN ('aberta', 'em_analise')")
          .get() as { c: number }
      ).c;

      const recentShifts = db
        .prepare(
          `SELECT s.*, p.full_name as patient_name, pr.full_name as professional_name,
                  pr.category as professional_category,
                  sa.check_in_at, sa.check_out_at, sa.delay_minutes
           FROM shifts s
           JOIN patients p ON p.id = s.patient_id
           LEFT JOIN professionals pr ON pr.id = COALESCE(s.replacement_professional_id, s.professional_id)
           LEFT JOIN shift_attendance sa ON sa.shift_id = s.id
           WHERE s.status != 'cancelado'
           ORDER BY s.start_at DESC
           LIMIT 12`,
        )
        .all();

      const openIncidentList = db
        .prepare(
          `SELECT i.*, p.full_name as patient_name, pr.full_name as professional_name
           FROM incidents i
           JOIN patients p ON p.id = i.patient_id
           LEFT JOIN professionals pr ON pr.id = i.professional_id
           WHERE i.status IN ('aberta', 'em_analise')
           ORDER BY i.created_at DESC
           LIMIT 6`,
        )
        .all();

      res.json({
        kpis: {
          activePatients,
          totalProfessionals,
          todayShifts,
          activeShiftsCount,
          uncoveredShifts,
          pendingCheckIns,
          pendingCheckOuts,
          openIncidents,
        },
        recentShifts,
        openIncidentList,
      });
    },
  );

  // ==========================================
  // PATIENTS
  // ==========================================

  router.get('/patients', requireAuth, (req: AuthRequest, res: Response) => {
    const profile = req.authProfile!;

    if (profile.role === 'gestao') {
      const patients = db
        .prepare('SELECT * FROM patients ORDER BY status ASC, full_name ASC')
        .all();
      res.json({ patients });
      return;
    }

    if (profile.role === 'profissional') {
      const patients = db
        .prepare(
          `SELECT DISTINCT p.id, p.full_name, p.birth_date, p.cpf_masked, p.phone, p.address, p.city_state,
                  p.emergency_contact, p.emergency_phone, p.clinical_notes, p.care_plan, p.status, p.is_demo, p.created_at, p.updated_at
           FROM patients p
           LEFT JOIN professional_patient_assignments ppa
             ON ppa.patient_id = p.id AND ppa.professional_id = ? AND ppa.active = 1
           LEFT JOIN shifts s
             ON s.patient_id = p.id AND (s.professional_id = ? OR s.replacement_professional_id = ?) AND s.status != 'cancelado'
           WHERE (ppa.id IS NOT NULL OR s.id IS NOT NULL)
           ORDER BY p.full_name ASC`,
        )
        .all(profile.professionalId!, profile.professionalId!, profile.professionalId!);
      res.json({ patients });
      return;
    }

    // familiar
    const patients = db
      .prepare(
        `SELECT p.id, p.full_name, p.birth_date, p.phone, p.address, p.city_state,
                p.emergency_contact, p.emergency_phone, p.care_plan, p.status, p.is_demo,
                pfl.can_view_schedule, pfl.can_view_attendance, pfl.can_view_care_records,
                pfl.can_view_vital_signs, pfl.can_view_incidents, pfl.can_view_documents
         FROM patients p
         JOIN patient_family_links pfl ON pfl.patient_id = p.id
         WHERE pfl.family_member_id = ?
         ORDER BY p.full_name ASC`,
      )
      .all(profile.familyMemberId!);
    res.json({ patients });
  });

  router.post(
    '/patients',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      if (typeof b.fullName !== 'string' || !b.fullName.trim() || typeof b.address !== 'string' || !b.address.trim()) {
        res.status(400).json({ error: 'Nome completo e endereço do paciente são obrigatórios.' });
        return;
      }

      const id = newId();
      const ts = nowIso();
      db.prepare(
        `INSERT INTO patients (id, full_name, birth_date, cpf_masked, phone, address, city_state, emergency_contact, emergency_phone, clinical_notes, care_plan, internal_management_notes, status, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativo', 0, ?, ?)`,
      ).run(
        id,
        b.fullName.trim(),
        b.birthDate?.trim() || null,
        b.cpfMasked?.trim() || null,
        b.phone?.trim() || null,
        b.address.trim(),
        b.cityState?.trim() || null,
        b.emergencyContact?.trim() || null,
        b.emergencyPhone?.trim() || null,
        b.clinicalNotes?.trim() || null,
        b.carePlan?.trim() || null,
        b.internalManagementNotes?.trim() || null,
        ts,
        ts,
      );

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'PATIENT_CREATED',
        entityType: 'patients',
        entityId: id,
        details: b.fullName.trim(),
      });

      const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
      res.status(201).json({ patient });
    },
  );

  router.put(
    '/patients/:id',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { id } = req.params;
      const existing = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Paciente não encontrado.' });
        return;
      }
      const b = req.body ?? {};
      if (typeof b.fullName !== 'string' || !b.fullName.trim() || typeof b.address !== 'string' || !b.address.trim()) {
        res.status(400).json({ error: 'Nome completo e endereço são obrigatórios.' });
        return;
      }

      const status = b.status === 'inativo' ? 'inativo' : 'ativo';
      db.prepare(
        `UPDATE patients
         SET full_name = ?, birth_date = ?, cpf_masked = ?, phone = ?, address = ?, city_state = ?,
             emergency_contact = ?, emergency_phone = ?, clinical_notes = ?, care_plan = ?,
             internal_management_notes = ?, status = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        b.fullName.trim(),
        b.birthDate?.trim() || null,
        b.cpfMasked?.trim() || null,
        b.phone?.trim() || null,
        b.address.trim(),
        b.cityState?.trim() || null,
        b.emergencyContact?.trim() || null,
        b.emergencyPhone?.trim() || null,
        b.clinicalNotes?.trim() || null,
        b.carePlan?.trim() || null,
        b.internalManagementNotes?.trim() || null,
        status,
        nowIso(),
        id,
      );

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'PATIENT_UPDATED',
        entityType: 'patients',
        entityId: id,
        details: `${b.fullName.trim()} (${status})`,
      });

      const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
      res.json({ patient });
    },
  );

  // ==========================================
  // PROFESSIONALS & ASSIGNMENTS
  // ==========================================

  router.get(
    '/professionals',
    requireAuth,
    requireRole('gestao', 'profissional'),
    (req: AuthRequest, res: Response) => {
      if (req.authProfile!.role === 'profissional') {
        const self = db
          .prepare('SELECT * FROM professionals WHERE id = ?')
          .all(req.authProfile!.professionalId!);
        res.json({ professionals: self, assignments: [] });
        return;
      }

      const professionals = db
        .prepare('SELECT * FROM professionals ORDER BY status ASC, full_name ASC')
        .all();
      const assignments = db
        .prepare(
          `SELECT ppa.*, p.full_name as patient_name
           FROM professional_patient_assignments ppa
           JOIN patients p ON p.id = ppa.patient_id
           WHERE ppa.active = 1`,
        )
        .all();
      res.json({ professionals, assignments });
    },
  );

  router.post(
    '/professionals',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      if (
        typeof b.fullName !== 'string' ||
        !b.fullName.trim() ||
        typeof b.email !== 'string' ||
        !b.email.includes('@') ||
        typeof b.password !== 'string' ||
        b.password.length < 8 ||
        !['cuidador', 'tecnico_enfermagem'].includes(b.category)
      ) {
        res.status(400).json({
          error:
            'Preencha nome, e-mail válido, senha inicial (mín. 8 caracteres) e categoria profissional.',
        });
        return;
      }

      const cleanEmail = b.email.trim().toLowerCase();
      const dup = db.prepare('SELECT id FROM profiles WHERE email = ?').get(cleanEmail);
      if (dup) {
        res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
        return;
      }

      const profileId = newId();
      const profId = newId();
      const ts = nowIso();

      db.exec('BEGIN TRANSACTION;');
      try {
        db.prepare(
          `INSERT INTO profiles (id, email, password_hash, full_name, role, status, phone, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'profissional', 'ativo', ?, 0, ?, ?)`,
        ).run(
          profileId,
          cleanEmail,
          hashPassword(b.password),
          b.fullName.trim(),
          b.phone?.trim() || null,
          ts,
          ts,
        );

        db.prepare(
          `INSERT INTO professionals (id, profile_id, full_name, category, registration_number, phone, email, specialties, availability, status, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativo', 0, ?, ?)`,
        ).run(
          profId,
          profileId,
          b.fullName.trim(),
          b.category,
          b.registrationNumber?.trim() || null,
          b.phone?.trim() || null,
          cleanEmail,
          b.specialties?.trim() || null,
          b.availability?.trim() || null,
          ts,
          ts,
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'PROFESSIONAL_CREATED',
        entityType: 'professionals',
        entityId: profId,
        details: `${b.fullName.trim()} (${b.category})`,
      });

      const professional = db.prepare('SELECT * FROM professionals WHERE id = ?').get(profId);
      res.status(201).json({ professional });
    },
  );

  router.put(
    '/professionals/:id',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { id } = req.params;
      const existing = db
        .prepare('SELECT * FROM professionals WHERE id = ?')
        .get(id) as { id: string; profile_id: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Profissional não encontrado.' });
        return;
      }
      const b = req.body ?? {};
      const status = b.status === 'inativo' ? 'inativo' : 'ativo';
      const category =
        b.category === 'tecnico_enfermagem' ? 'tecnico_enfermagem' : 'cuidador';
      const ts = nowIso();

      db.exec('BEGIN TRANSACTION;');
      try {
        db.prepare(
          `UPDATE professionals
           SET full_name = ?, category = ?, registration_number = ?, phone = ?, specialties = ?, availability = ?, status = ?, updated_at = ?
           WHERE id = ?`,
        ).run(
          b.fullName?.trim() || '',
          category,
          b.registrationNumber?.trim() || null,
          b.phone?.trim() || null,
          b.specialties?.trim() || null,
          b.availability?.trim() || null,
          status,
          ts,
          id,
        );

        db.prepare(
          'UPDATE profiles SET full_name = ?, phone = ?, status = ?, updated_at = ? WHERE id = ?',
        ).run(b.fullName?.trim() || '', b.phone?.trim() || null, status, ts, existing.profile_id);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'PROFESSIONAL_UPDATED',
        entityType: 'professionals',
        entityId: id,
        details: `${b.fullName?.trim()} · ${status}`,
      });

      const professional = db.prepare('SELECT * FROM professionals WHERE id = ?').get(id);
      res.json({ professional });
    },
  );

  router.post(
    '/assignments',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { professionalId, patientId, isPrimary } = req.body ?? {};
      if (!professionalId || !patientId) {
        res.status(400).json({ error: 'Selecione profissional e paciente.' });
        return;
      }
      const id = newId();
      const ts = nowIso();
      db.prepare(
        `INSERT INTO professional_patient_assignments (id, professional_id, patient_id, is_primary, active, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, 0, ?, ?)
         ON CONFLICT (professional_id, patient_id)
         DO UPDATE SET active = 1, is_primary = excluded.is_primary, updated_at = excluded.updated_at`,
      ).run(id, professionalId, patientId, isPrimary ? 1 : 0, ts, ts);

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'ASSIGNMENT_LINKED',
        entityType: 'professional_patient_assignments',
        entityId: `${professionalId}:${patientId}`,
      });

      res.status(201).json({ ok: true });
    },
  );

  router.delete(
    '/assignments',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { professionalId, patientId } = req.body ?? {};
      if (!professionalId || !patientId) {
        res.status(400).json({ error: 'Profissional e paciente são obrigatórios.' });
        return;
      }
      db.prepare(
        'UPDATE professional_patient_assignments SET active = 0, updated_at = ? WHERE professional_id = ? AND patient_id = ?',
      ).run(nowIso(), professionalId, patientId);

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'ASSIGNMENT_UNLINKED',
        entityType: 'professional_patient_assignments',
        entityId: `${professionalId}:${patientId}`,
      });
      res.json({ ok: true });
    },
  );

  // ==========================================
  // FAMILY MEMBERS & GRANULAR PERMISSIONS
  // ==========================================

  router.get(
    '/family-members',
    requireAuth,
    requireRole('gestao'),
    (_req: AuthRequest, res: Response) => {
      const familyMembers = db
        .prepare('SELECT * FROM family_members ORDER BY status ASC, full_name ASC')
        .all();
      const links = db
        .prepare(
          `SELECT pfl.*, p.full_name as patient_name
           FROM patient_family_links pfl
           JOIN patients p ON p.id = pfl.patient_id`,
        )
        .all();
      res.json({ familyMembers, links });
    },
  );

  router.post(
    '/family-members',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      if (
        typeof b.fullName !== 'string' ||
        !b.fullName.trim() ||
        typeof b.email !== 'string' ||
        !b.email.includes('@') ||
        typeof b.password !== 'string' ||
        b.password.length < 8
      ) {
        res.status(400).json({
          error: 'Informe nome, e-mail válido e senha inicial (mínimo 8 caracteres).',
        });
        return;
      }

      const cleanEmail = b.email.trim().toLowerCase();
      if (db.prepare('SELECT id FROM profiles WHERE email = ?').get(cleanEmail)) {
        res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
        return;
      }

      const profileId = newId();
      const famId = newId();
      const ts = nowIso();

      db.exec('BEGIN TRANSACTION;');
      try {
        db.prepare(
          `INSERT INTO profiles (id, email, password_hash, full_name, role, status, phone, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'familiar', 'ativo', ?, 0, ?, ?)`,
        ).run(
          profileId,
          cleanEmail,
          hashPassword(b.password),
          b.fullName.trim(),
          b.phone?.trim() || null,
          ts,
          ts,
        );

        db.prepare(
          `INSERT INTO family_members (id, profile_id, full_name, relationship, phone, email, status, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'ativo', 0, ?, ?)`,
        ).run(
          famId,
          profileId,
          b.fullName.trim(),
          b.relationship?.trim() || null,
          b.phone?.trim() || null,
          cleanEmail,
          ts,
          ts,
        );

        if (b.patientId) {
          const p = b.permissions ?? {};
          db.prepare(
            `INSERT INTO patient_family_links (id, patient_id, family_member_id, can_view_schedule, can_view_attendance, can_view_care_records, can_view_vital_signs, can_view_incidents, can_view_documents, is_demo, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          ).run(
            newId(),
            b.patientId,
            famId,
            p.canViewSchedule !== false ? 1 : 0,
            p.canViewAttendance !== false ? 1 : 0,
            p.canViewCareRecords !== false ? 1 : 0,
            p.canViewVitalSigns !== false ? 1 : 0,
            p.canViewIncidents !== false ? 1 : 0,
            p.canViewDocuments !== false ? 1 : 0,
            ts,
            ts,
          );
        }
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'FAMILY_CREATED',
        entityType: 'family_members',
        entityId: famId,
        details: b.fullName.trim(),
      });

      const familyMember = db.prepare('SELECT * FROM family_members WHERE id = ?').get(famId);
      res.status(201).json({ familyMember });
    },
  );

  router.patch(
    '/family-members/:id/status',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { id } = req.params;
      const existing = db
        .prepare('SELECT id, profile_id, full_name FROM family_members WHERE id = ?')
        .get(id) as { id: string; profile_id: string; full_name: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Familiar não encontrado.' });
        return;
      }
      const nextStatus = req.body?.status === 'suspenso' ? 'suspenso' : 'ativo';
      const profileStatus = nextStatus === 'ativo' ? 'ativo' : 'inativo';
      const ts = nowIso();

      db.exec('BEGIN TRANSACTION;');
      try {
        db.prepare('UPDATE family_members SET status = ?, updated_at = ? WHERE id = ?').run(
          nextStatus,
          ts,
          id,
        );
        db.prepare('UPDATE profiles SET status = ?, updated_at = ? WHERE id = ?').run(
          profileStatus,
          ts,
          existing.profile_id,
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: nextStatus === 'suspenso' ? 'FAMILY_SUSPENDED' : 'FAMILY_REACTIVATED',
        entityType: 'family_members',
        entityId: id,
        details: existing.full_name,
      });

      res.json({ status: nextStatus });
    },
  );

  router.put(
    '/family-links',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const {
        familyMemberId,
        patientId,
        canViewSchedule,
        canViewAttendance,
        canViewCareRecords,
        canViewVitalSigns,
        canViewIncidents,
        canViewDocuments,
      } = req.body ?? {};
      if (!familyMemberId || !patientId) {
        res.status(400).json({ error: 'Familiar e paciente são obrigatórios.' });
        return;
      }
      const ts = nowIso();
      db.prepare(
        `INSERT INTO patient_family_links (id, patient_id, family_member_id, can_view_schedule, can_view_attendance, can_view_care_records, can_view_vital_signs, can_view_incidents, can_view_documents, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT (patient_id, family_member_id)
         DO UPDATE SET
           can_view_schedule = excluded.can_view_schedule,
           can_view_attendance = excluded.can_view_attendance,
           can_view_care_records = excluded.can_view_care_records,
           can_view_vital_signs = excluded.can_view_vital_signs,
           can_view_incidents = excluded.can_view_incidents,
           can_view_documents = excluded.can_view_documents,
           updated_at = excluded.updated_at`,
      ).run(
        newId(),
        patientId,
        familyMemberId,
        canViewSchedule ? 1 : 0,
        canViewAttendance ? 1 : 0,
        canViewCareRecords ? 1 : 0,
        canViewVitalSigns ? 1 : 0,
        canViewIncidents ? 1 : 0,
        canViewDocuments ? 1 : 0,
        ts,
        ts,
      );

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'FAMILY_PERMISSIONS_UPDATED',
        entityType: 'patient_family_links',
        entityId: `${familyMemberId}:${patientId}`,
      });

      res.json({ ok: true });
    },
  );

  router.delete(
    '/family-links',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { familyMemberId, patientId } = req.body ?? {};
      if (!familyMemberId || !patientId) {
        res.status(400).json({ error: 'Familiar e paciente são obrigatórios.' });
        return;
      }
      db.prepare(
        'DELETE FROM patient_family_links WHERE family_member_id = ? AND patient_id = ?',
      ).run(familyMemberId, patientId);
      res.json({ ok: true });
    },
  );

  // ==========================================
  // SHIFTS & SCHEDULE CONFLICT DETECTION
  // ==========================================

  router.get('/shifts', requireAuth, (req: AuthRequest, res: Response) => {
    const profile = req.authProfile!;

    if (profile.role === 'gestao') {
      const shifts = db
        .prepare(
          `SELECT s.*, p.full_name as patient_name,
                  pr.full_name as professional_name, pr.category as professional_category,
                  rep.full_name as replacement_name,
                  sa.check_in_at, sa.check_in_lat, sa.check_in_lng, sa.check_in_location_note,
                  sa.check_out_at, sa.check_out_lat, sa.check_out_lng, sa.check_out_location_note,
                  sa.final_notes, sa.delay_minutes
           FROM shifts s
           JOIN patients p ON p.id = s.patient_id
           LEFT JOIN professionals pr ON pr.id = s.professional_id
           LEFT JOIN professionals rep ON rep.id = s.replacement_professional_id
           LEFT JOIN shift_attendance sa ON sa.shift_id = s.id
           ORDER BY s.start_at ASC`,
        )
        .all();
      res.json({ shifts });
      return;
    }

    if (profile.role === 'profissional') {
      const shifts = db
        .prepare(
          `SELECT s.*, p.full_name as patient_name, p.address as patient_address,
                  pr.full_name as professional_name, pr.category as professional_category,
                  rep.full_name as replacement_name,
                  sa.check_in_at, sa.check_in_location_note,
                  sa.check_out_at, sa.check_out_location_note,
                  sa.final_notes, sa.delay_minutes
           FROM shifts s
           JOIN patients p ON p.id = s.patient_id
           LEFT JOIN professionals pr ON pr.id = s.professional_id
           LEFT JOIN professionals rep ON rep.id = s.replacement_professional_id
           LEFT JOIN shift_attendance sa ON sa.shift_id = s.id
           WHERE (s.professional_id = ? OR s.replacement_professional_id = ?)
             AND s.status != 'cancelado'
           ORDER BY s.start_at ASC`,
        )
        .all(profile.professionalId!, profile.professionalId!);
      res.json({ shifts });
      return;
    }

    // familiar: only linked patients with can_view_schedule = 1 (and attendance if can_view_attendance = 1)
    const shifts = db
      .prepare(
        `SELECT s.id, s.patient_id, s.shift_type, s.start_at, s.end_at, s.status, s.is_demo,
                p.full_name as patient_name,
                COALESCE(rep.full_name, pr.full_name) as professional_name,
                COALESCE(rep.category, pr.category) as professional_category,
                CASE WHEN pfl.can_view_attendance = 1 THEN sa.check_in_at ELSE NULL END as check_in_at,
                CASE WHEN pfl.can_view_attendance = 1 THEN sa.check_out_at ELSE NULL END as check_out_at
         FROM shifts s
         JOIN patients p ON p.id = s.patient_id
         JOIN patient_family_links pfl ON pfl.patient_id = s.patient_id AND pfl.family_member_id = ?
         LEFT JOIN professionals pr ON pr.id = s.professional_id
         LEFT JOIN professionals rep ON rep.id = s.replacement_professional_id
         LEFT JOIN shift_attendance sa ON sa.shift_id = s.id
         WHERE (pfl.can_view_schedule = 1 OR pfl.can_view_attendance = 1)
           AND s.status != 'cancelado'
         ORDER BY s.start_at ASC`,
      )
      .all(profile.familyMemberId!);
    res.json({ shifts });
  });

  router.post(
    '/shifts',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      if (!b.patientId || !b.startAt || !b.endAt) {
        res.status(400).json({ error: 'Paciente, início e término do plantão são obrigatórios.' });
        return;
      }
      if (new Date(b.endAt).getTime() <= new Date(b.startAt).getTime()) {
        res.status(400).json({ error: 'O horário de término deve ser posterior ao início.' });
        return;
      }
      const shiftType = ['12x36', '24h', 'personalizado'].includes(b.shiftType)
        ? b.shiftType
        : 'personalizado';

      const professionalId = b.professionalId || null;
      if (professionalId) {
        const conflict = findShiftConflict(professionalId, b.startAt, b.endAt);
        if (conflict) {
          res.status(409).json({
            error: `Conflito de horário: este profissional já possui plantão com ${conflict.patient_name} nesse intervalo.`,
          });
          return;
        }
      }

      const id = newId();
      const ts = nowIso();
      const status = professionalId ? 'agendado' : 'descoberto';

      db.prepare(
        `INSERT INTO shifts (id, patient_id, professional_id, shift_type, start_at, end_at, status, notes, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(
        id,
        b.patientId,
        professionalId,
        shiftType,
        b.startAt,
        b.endAt,
        status,
        b.notes?.trim() || null,
        ts,
        ts,
      );

      // Ensure assignment exists when professional is assigned to shift
      if (professionalId) {
        db.prepare(
          `INSERT INTO professional_patient_assignments (id, professional_id, patient_id, is_primary, active, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, 0, 1, 0, ?, ?)
           ON CONFLICT (professional_id, patient_id) DO UPDATE SET active = 1, updated_at = excluded.updated_at`,
        ).run(newId(), professionalId, b.patientId, ts, ts);

        const prof = db
          .prepare('SELECT profile_id FROM professionals WHERE id = ?')
          .get(professionalId) as { profile_id: string } | undefined;
        const pat = db
          .prepare('SELECT full_name FROM patients WHERE id = ?')
          .get(b.patientId) as { full_name: string } | undefined;

        if (prof) {
          createNotification({
            recipientProfileId: prof.profile_id,
            recipientRole: 'profissional',
            patientId: b.patientId,
            eventType: 'novo_plantao',
            title: 'Novo plantão escalado',
            message: `Você foi escalado para ${pat?.full_name ?? 'paciente'} (${shiftType}).`,
          });
        }
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'SHIFT_CREATED',
        entityType: 'shifts',
        entityId: id,
        details: `${shiftType} · ${status}`,
      });

      const shift = db.prepare('SELECT * FROM shifts WHERE id = ?').get(id);
      res.status(201).json({ shift });
    },
  );

  router.patch(
    '/shifts/:id',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { id } = req.params;
      const existing = db.prepare('SELECT * FROM shifts WHERE id = ?').get(id) as
        | {
            id: string;
            patient_id: string;
            professional_id: string | null;
            start_at: string;
            end_at: string;
            status: string;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Plantão não encontrado.' });
        return;
      }

      const b = req.body ?? {};
      const nextProfId =
        b.professionalId !== undefined ? b.professionalId || null : existing.professional_id;
      const nextReplacementId = b.replacementProfessionalId || null;
      const nextStart = b.startAt || existing.start_at;
      const nextEnd = b.endAt || existing.end_at;
      const activeProf = nextReplacementId || nextProfId;

      if (activeProf && b.status !== 'cancelado' && b.status !== 'falta') {
        const conflict = findShiftConflict(activeProf, nextStart, nextEnd, id);
        if (conflict) {
          res.status(409).json({
            error: `Conflito de horário detectado com ${conflict.patient_name}.`,
          });
          return;
        }
      }

      let nextStatus = b.status || existing.status;
      if (!activeProf && !['cancelado', 'falta'].includes(nextStatus)) {
        nextStatus = 'descoberto';
      } else if (activeProf && existing.status === 'descoberto' && !b.status) {
        nextStatus = 'agendado';
      }

      const ts = nowIso();
      db.prepare(
        `UPDATE shifts
         SET professional_id = ?, replacement_professional_id = ?, start_at = ?, end_at = ?, status = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        nextProfId,
        nextReplacementId,
        nextStart,
        nextEnd,
        nextStatus,
        b.notes?.trim() ?? null,
        ts,
        id,
      );

      if (activeProf) {
        db.prepare(
          `INSERT INTO professional_patient_assignments (id, professional_id, patient_id, is_primary, active, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, 0, 1, 0, ?, ?)
           ON CONFLICT (professional_id, patient_id) DO UPDATE SET active = 1, updated_at = excluded.updated_at`,
        ).run(newId(), activeProf, existing.patient_id, ts, ts);

        const prof = db
          .prepare('SELECT profile_id FROM professionals WHERE id = ?')
          .get(activeProf) as { profile_id: string } | undefined;
        if (prof) {
          createNotification({
            recipientProfileId: prof.profile_id,
            recipientRole: 'profissional',
            patientId: existing.patient_id,
            eventType: 'alteracao_escala',
            title: 'Alteração de escala',
            message: `Um plantão sob sua responsabilidade foi atualizado (${nextStatus}).`,
          });
        }
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'SHIFT_UPDATED',
        entityType: 'shifts',
        entityId: id,
        details: `Status: ${nextStatus}`,
      });

      const updated = db.prepare('SELECT * FROM shifts WHERE id = ?').get(id);
      res.json({ shift: updated });
    },
  );

  // ==========================================
  // CHECK-IN & CHECK-OUT (SERVER-TIMESTAMPED)
  // ==========================================

  router.post(
    '/attendance/check-in',
    requireAuth,
    requireRole('profissional'),
    (req: AuthRequest, res: Response) => {
      const { shiftId, lat, lng, locationNote } = req.body ?? {};
      if (!shiftId) {
        res.status(400).json({ error: 'Plantão não especificado.' });
        return;
      }

      const profId = req.authProfile!.professionalId!;
      const shift = db
        .prepare(
          `SELECT s.*, p.full_name as patient_name
           FROM shifts s
           JOIN patients p ON p.id = s.patient_id
           WHERE s.id = ? AND (s.professional_id = ? OR s.replacement_professional_id = ?)`,
        )
        .get(shiftId, profId, profId) as
        | {
            id: string;
            patient_id: string;
            patient_name: string;
            start_at: string;
            status: string;
            is_demo: number;
          }
        | undefined;

      if (!shift) {
        res.status(404).json({ error: 'Plantão não encontrado ou não atribuído a você.' });
        return;
      }
      if (['cancelado', 'concluido', 'falta'].includes(shift.status)) {
        res.status(400).json({ error: 'Este plantão não permite novo check-in.' });
        return;
      }

      const existingAtt = db
        .prepare('SELECT check_in_at FROM shift_attendance WHERE shift_id = ?')
        .get(shiftId) as { check_in_at: string | null } | undefined;
      if (existingAtt?.check_in_at) {
        res.status(409).json({ error: 'Check-in já registrado para este plantão.' });
        return;
      }

      const hasCoords = typeof lat === 'number' && typeof lng === 'number';
      if (!hasCoords && (!locationNote || typeof locationNote !== 'string' || !locationNote.trim())) {
        res.status(400).json({
          error: 'Informe uma justificativa caso a localização pontual não esteja disponível.',
        });
        return;
      }

      const serverNow = nowIso();
      const diffMinutes = Math.max(
        0,
        Math.round(
          (new Date(serverNow).getTime() - new Date(shift.start_at).getTime()) / 60000,
        ),
      );

      db.exec('BEGIN TRANSACTION;');
      try {
        db.prepare(
          `INSERT INTO shift_attendance (id, shift_id, professional_id, patient_id, check_in_at, check_in_lat, check_in_lng, check_in_location_note, delay_minutes, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          newId(),
          shiftId,
          profId,
          shift.patient_id,
          serverNow,
          hasCoords ? lat : null,
          hasCoords ? lng : null,
          typeof locationNote === 'string' && locationNote.trim()
            ? locationNote.trim()
            : hasCoords
              ? 'Localização pontual capturada no check-in'
              : null,
          diffMinutes,
          shift.is_demo,
          serverNow,
          serverNow,
        );

        db.prepare("UPDATE shifts SET status = 'em_andamento', updated_at = ? WHERE id = ?").run(
          serverNow,
          shiftId,
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      notifyGestaoAndLinkedFamily({
        patientId: shift.patient_id,
        eventType: 'check_in',
        title: 'Check-in realizado',
        gestaoMessage: `${req.authProfile!.fullName} iniciou o plantão com ${shift.patient_name}.`,
        familyMessage: `${req.authProfile!.fullName} iniciou o atendimento de ${shift.patient_name}.`,
        isDemo: Boolean(shift.is_demo),
      });

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'SHIFT_CHECK_IN',
        entityType: 'shift_attendance',
        entityId: shiftId,
        details: `Atraso calculado: ${diffMinutes} min`,
      });

      res.status(201).json({ checkInAt: serverNow, delayMinutes: diffMinutes });
    },
  );

  router.post(
    '/attendance/check-out',
    requireAuth,
    requireRole('profissional'),
    (req: AuthRequest, res: Response) => {
      const { shiftId, lat, lng, locationNote, finalNotes, handoverSummary, handoverPending, handoverMeds } =
        req.body ?? {};
      if (!shiftId) {
        res.status(400).json({ error: 'Plantão não especificado.' });
        return;
      }

      const profId = req.authProfile!.professionalId!;
      const shift = db
        .prepare(
          `SELECT s.*, p.full_name as patient_name
           FROM shifts s
           JOIN patients p ON p.id = s.patient_id
           WHERE s.id = ? AND (s.professional_id = ? OR s.replacement_professional_id = ?)`,
        )
        .get(shiftId, profId, profId) as
        | { id: string; patient_id: string; patient_name: string; is_demo: number }
        | undefined;

      if (!shift) {
        res.status(404).json({ error: 'Plantão não encontrado ou não atribuído a você.' });
        return;
      }

      const att = db
        .prepare('SELECT id, check_in_at, check_out_at FROM shift_attendance WHERE shift_id = ?')
        .get(shiftId) as
        | { id: string; check_in_at: string | null; check_out_at: string | null }
        | undefined;

      if (!att || !att.check_in_at) {
        res.status(400).json({ error: 'É necessário realizar o check-in antes do check-out.' });
        return;
      }
      if (att.check_out_at) {
        res.status(409).json({ error: 'Check-out já registrado para este plantão.' });
        return;
      }

      const hasCoords = typeof lat === 'number' && typeof lng === 'number';
      const serverNow = nowIso();

      db.exec('BEGIN TRANSACTION;');
      try {
        db.prepare(
          `UPDATE shift_attendance
           SET check_out_at = ?, check_out_lat = ?, check_out_lng = ?, check_out_location_note = ?, final_notes = ?, updated_at = ?
           WHERE shift_id = ?`,
        ).run(
          serverNow,
          hasCoords ? lat : null,
          hasCoords ? lng : null,
          typeof locationNote === 'string' && locationNote.trim()
            ? locationNote.trim()
            : hasCoords
              ? 'Localização pontual capturada no check-out'
              : 'Localização não capturada no encerramento',
          typeof finalNotes === 'string' && finalNotes.trim() ? finalNotes.trim() : null,
          serverNow,
          shiftId,
        );

        db.prepare("UPDATE shifts SET status = 'concluido', updated_at = ? WHERE id = ?").run(
          serverNow,
          shiftId,
        );

        if (typeof handoverSummary === 'string' && handoverSummary.trim()) {
          db.prepare(
            `INSERT INTO handovers (id, shift_id, patient_id, from_professional_id, summary, pending_tasks, medication_alerts, is_finalized, is_demo, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          ).run(
            newId(),
            shiftId,
            shift.patient_id,
            profId,
            handoverSummary.trim(),
            typeof handoverPending === 'string' ? handoverPending.trim() || null : null,
            typeof handoverMeds === 'string' ? handoverMeds.trim() || null : null,
            shift.is_demo,
            serverNow,
            serverNow,
          );
        }
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      notifyGestaoAndLinkedFamily({
        patientId: shift.patient_id,
        eventType: 'check_out',
        title: 'Check-out realizado',
        gestaoMessage: `${req.authProfile!.fullName} finalizou o plantão com ${shift.patient_name}.`,
        familyMessage: `${req.authProfile!.fullName} concluiu o atendimento de ${shift.patient_name}.`,
        isDemo: Boolean(shift.is_demo),
      });

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'SHIFT_CHECK_OUT',
        entityType: 'shift_attendance',
        entityId: shiftId,
      });

      res.json({ checkOutAt: serverNow });
    },
  );

  // ==========================================
  // CARE RECORDS (IMMUTABLE + CATEGORY GUARD)
  // ==========================================

  router.get('/care-records', requireAuth, (req: AuthRequest, res: Response) => {
    const profile = req.authProfile!;
    const patientIdFilter = typeof req.query['patientId'] === 'string' ? req.query['patientId'] : null;

    if (profile.role === 'gestao') {
      const records = db
        .prepare(
          `SELECT cr.*, p.full_name as patient_name, pr.full_name as professional_name, pr.category as professional_category
           FROM care_records cr
           JOIN patients p ON p.id = cr.patient_id
           JOIN professionals pr ON pr.id = cr.professional_id
           ${patientIdFilter ? 'WHERE cr.patient_id = ?' : ''}
           ORDER BY cr.created_at DESC`,
        )
        .all(...(patientIdFilter ? [patientIdFilter] : []));
      res.json({ records });
      return;
    }

    if (profile.role === 'profissional') {
      const records = db
        .prepare(
          `SELECT DISTINCT cr.*, p.full_name as patient_name, pr.full_name as professional_name, pr.category as professional_category
           FROM care_records cr
           JOIN patients p ON p.id = cr.patient_id
           JOIN professionals pr ON pr.id = cr.professional_id
           LEFT JOIN professional_patient_assignments ppa
             ON ppa.patient_id = cr.patient_id AND ppa.professional_id = ? AND ppa.active = 1
           LEFT JOIN shifts s
             ON s.patient_id = cr.patient_id AND (s.professional_id = ? OR s.replacement_professional_id = ?) AND s.status != 'cancelado'
           WHERE (ppa.id IS NOT NULL OR s.id IS NOT NULL)
             ${patientIdFilter ? 'AND cr.patient_id = ?' : ''}
           ORDER BY cr.created_at DESC`,
        )
        .all(
          profile.professionalId!,
          profile.professionalId!,
          profile.professionalId!,
          ...(patientIdFilter ? [patientIdFilter] : []),
        );
      res.json({ records });
      return;
    }

    // familiar
    const records = db
      .prepare(
        `SELECT cr.*, p.full_name as patient_name, pr.full_name as professional_name, pr.category as professional_category
         FROM care_records cr
         JOIN patients p ON p.id = cr.patient_id
         JOIN professionals pr ON pr.id = cr.professional_id
         JOIN patient_family_links pfl ON pfl.patient_id = cr.patient_id AND pfl.family_member_id = ?
         WHERE pfl.can_view_care_records = 1
           AND cr.released_to_family = 1
           ${patientIdFilter ? 'AND cr.patient_id = ?' : ''}
         ORDER BY cr.created_at DESC`,
      )
      .all(profile.familyMemberId!, ...(patientIdFilter ? [patientIdFilter] : []));
    res.json({ records });
  });

  router.post(
    '/care-records',
    requireAuth,
    requireRole('profissional'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      const profId = req.authProfile!.professionalId!;

      if (!b.patientId || !b.title?.trim() || !b.content?.trim()) {
        res.status(400).json({ error: 'Paciente, título e descrição do registro são obrigatórios.' });
        return;
      }

      if (!isProfessionalAssignedToPatient(profId, b.patientId)) {
        res.status(403).json({
          error: 'Você só pode registrar atendimentos para pacientes vinculados ao seu perfil.',
        });
        return;
      }

      const isNursing = Boolean(b.isNursingProcedure) || b.recordType === 'enfermagem';
      if (isNursing && req.authProfile!.professionalCategory === 'cuidador') {
        res.status(403).json({
          error:
            'Restrição legal: cuidadores não podem registrar procedimentos exclusivos da equipe de enfermagem.',
        });
        return;
      }

      const validTypes = [
        'evolucao',
        'alimentacao_hidratacao',
        'eliminacoes',
        'enfermagem',
        'retificacao',
      ];
      const recordType = validTypes.includes(b.recordType) ? b.recordType : 'evolucao';
      const id = newId();
      const ts = nowIso();

      const pat = db
        .prepare('SELECT full_name, is_demo FROM patients WHERE id = ?')
        .get(b.patientId) as { full_name: string; is_demo: number } | undefined;

      db.prepare(
        `INSERT INTO care_records (id, patient_id, professional_id, shift_id, record_type, title, content, feeding_status, hydration_ml, elimination_notes, is_nursing_procedure, released_to_family, is_finalized, parent_record_id, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?)`,
      ).run(
        id,
        b.patientId,
        profId,
        b.shiftId || null,
        recordType,
        b.title.trim(),
        b.content.trim(),
        b.feedingStatus?.trim() || null,
        typeof b.hydrationMl === 'number' && !Number.isNaN(b.hydrationMl) ? b.hydrationMl : null,
        b.eliminationNotes?.trim() || null,
        isNursing ? 1 : 0,
        b.parentRecordId || null,
        pat?.is_demo ?? 0,
        ts,
        ts,
      );

      // Notify Gestão (family is notified only when Gestão releases the record)
      const gestaoUsers = db
        .prepare("SELECT id FROM profiles WHERE role = 'gestao' AND status = 'ativo'")
        .all() as Array<{ id: string }>;
      for (const g of gestaoUsers) {
        createNotification({
          recipientProfileId: g.id,
          recipientRole: 'gestao',
          patientId: b.patientId,
          eventType: 'novo_registro',
          title: 'Novo registro de atendimento',
          message: `${req.authProfile!.fullName} registrou "${b.title.trim()}" para ${pat?.full_name ?? 'paciente'}.`,
          isDemo: Boolean(pat?.is_demo),
        });
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: b.parentRecordId ? 'CARE_RECORD_AMENDMENT' : 'CARE_RECORD_CREATED',
        entityType: 'care_records',
        entityId: id,
        details: b.title.trim(),
      });

      const record = db.prepare('SELECT * FROM care_records WHERE id = ?').get(id);
      res.status(201).json({ record });
    },
  );

  // Explicit guard: finalized care records cannot be edited or deleted directly
  router.put('/care-records/:id', requireAuth, (_req: AuthRequest, res: Response) => {
    res.status(403).json({
      error:
        'Registros de atendimento finalizados são imutáveis para preservação do histórico clínico. Utilize uma retificação vinculada.',
    });
  });

  router.delete('/care-records/:id', requireAuth, (_req: AuthRequest, res: Response) => {
    res.status(403).json({
      error: 'Não é permitido excluir registros de atendimento finalizados.',
    });
  });

  router.patch(
    '/care-records/:id/release',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { id } = req.params;
      const existing = db
        .prepare(
          `SELECT cr.*, p.full_name as patient_name
           FROM care_records cr
           JOIN patients p ON p.id = cr.patient_id
           WHERE cr.id = ?`,
        )
        .get(id) as
        | { id: string; patient_id: string; patient_name: string; title: string; is_demo: number }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Registro não encontrado.' });
        return;
      }
      const released = req.body?.releasedToFamily ? 1 : 0;
      db.prepare('UPDATE care_records SET released_to_family = ?, updated_at = ? WHERE id = ?').run(
        released,
        nowIso(),
        id,
      );

      if (released === 1) {
        notifyGestaoAndLinkedFamily({
          patientId: existing.patient_id,
          eventType: 'registro_liberado',
          title: 'Novo registro disponível no Portal da Família',
          gestaoMessage: `Registro "${existing.title}" liberado para familiares de ${existing.patient_name}.`,
          familyMessage: `Um novo registro de atendimento de ${existing.patient_name} foi disponibilizado.`,
          isDemo: Boolean(existing.is_demo),
        });
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: released ? 'CARE_RECORD_RELEASED' : 'CARE_RECORD_HIDDEN',
        entityType: 'care_records',
        entityId: id,
      });

      res.json({ releasedToFamily: Boolean(released) });
    },
  );

  // ==========================================
  // VITAL SIGNS
  // ==========================================

  router.get('/vital-signs', requireAuth, (req: AuthRequest, res: Response) => {
    const profile = req.authProfile!;
    const patientIdFilter = typeof req.query['patientId'] === 'string' ? req.query['patientId'] : null;

    if (profile.role === 'gestao') {
      const vitals = db
        .prepare(
          `SELECT vs.*, p.full_name as patient_name, pr.full_name as professional_name
           FROM vital_signs vs
           JOIN patients p ON p.id = vs.patient_id
           JOIN professionals pr ON pr.id = vs.professional_id
           ${patientIdFilter ? 'WHERE vs.patient_id = ?' : ''}
           ORDER BY vs.created_at DESC`,
        )
        .all(...(patientIdFilter ? [patientIdFilter] : []));
      res.json({ vitals });
      return;
    }

    if (profile.role === 'profissional') {
      const vitals = db
        .prepare(
          `SELECT DISTINCT vs.*, p.full_name as patient_name, pr.full_name as professional_name
           FROM vital_signs vs
           JOIN patients p ON p.id = vs.patient_id
           JOIN professionals pr ON pr.id = vs.professional_id
           LEFT JOIN professional_patient_assignments ppa
             ON ppa.patient_id = vs.patient_id AND ppa.professional_id = ? AND ppa.active = 1
           LEFT JOIN shifts s
             ON s.patient_id = vs.patient_id AND (s.professional_id = ? OR s.replacement_professional_id = ?) AND s.status != 'cancelado'
           WHERE (ppa.id IS NOT NULL OR s.id IS NOT NULL)
             ${patientIdFilter ? 'AND vs.patient_id = ?' : ''}
           ORDER BY vs.created_at DESC`,
        )
        .all(
          profile.professionalId!,
          profile.professionalId!,
          profile.professionalId!,
          ...(patientIdFilter ? [patientIdFilter] : []),
        );
      res.json({ vitals });
      return;
    }

    const vitals = db
      .prepare(
        `SELECT vs.*, p.full_name as patient_name, pr.full_name as professional_name
         FROM vital_signs vs
         JOIN patients p ON p.id = vs.patient_id
         JOIN professionals pr ON pr.id = vs.professional_id
         JOIN patient_family_links pfl ON pfl.patient_id = vs.patient_id AND pfl.family_member_id = ?
         WHERE pfl.can_view_vital_signs = 1
           AND vs.released_to_family = 1
           ${patientIdFilter ? 'AND vs.patient_id = ?' : ''}
         ORDER BY vs.created_at DESC`,
      )
      .all(profile.familyMemberId!, ...(patientIdFilter ? [patientIdFilter] : []));
    res.json({ vitals });
  });

  router.post(
    '/vital-signs',
    requireAuth,
    requireRole('profissional'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      const profId = req.authProfile!.professionalId!;
      if (!b.patientId) {
        res.status(400).json({ error: 'Selecione o paciente.' });
        return;
      }
      if (!isProfessionalAssignedToPatient(profId, b.patientId)) {
        res.status(403).json({
          error: 'Você só pode aferir e registrar sinais vitais de pacientes vinculados.',
        });
        return;
      }

      const pat = db
        .prepare('SELECT is_demo FROM patients WHERE id = ?')
        .get(b.patientId) as { is_demo: number } | undefined;
      const settings = getSettingsMap();
      const autoRelease = settings['autoReleaseVitalsToFamily'] === 'true' ? 1 : 0;

      const id = newId();
      const ts = nowIso();
      db.prepare(
        `INSERT INTO vital_signs (id, patient_id, professional_id, shift_id, blood_pressure, heart_rate, temperature, oxygen_saturation, respiratory_rate, capillary_glucose, notes, released_to_family, is_finalized, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      ).run(
        id,
        b.patientId,
        profId,
        b.shiftId || null,
        b.bloodPressure?.trim() || null,
        b.heartRate ? Number(b.heartRate) : null,
        b.temperature ? Number(b.temperature) : null,
        b.oxygenSaturation ? Number(b.oxygenSaturation) : null,
        b.respiratoryRate ? Number(b.respiratoryRate) : null,
        b.capillaryGlucose ? Number(b.capillaryGlucose) : null,
        b.notes?.trim() || null,
        autoRelease,
        pat?.is_demo ?? 0,
        ts,
        ts,
      );

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'VITAL_SIGNS_CREATED',
        entityType: 'vital_signs',
        entityId: id,
      });

      const vital = db.prepare('SELECT * FROM vital_signs WHERE id = ?').get(id);
      res.status(201).json({ vital });
    },
  );

  router.patch(
    '/vital-signs/:id/release',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { id } = req.params;
      const released = req.body?.releasedToFamily ? 1 : 0;
      db.prepare('UPDATE vital_signs SET released_to_family = ?, updated_at = ? WHERE id = ?').run(
        released,
        nowIso(),
        id,
      );
      res.json({ releasedToFamily: Boolean(released) });
    },
  );

  // ==========================================
  // INCIDENTS
  // ==========================================

  router.get('/incidents', requireAuth, (req: AuthRequest, res: Response) => {
    const profile = req.authProfile!;

    if (profile.role === 'gestao') {
      const incidents = db
        .prepare(
          `SELECT i.*, p.full_name as patient_name, pr.full_name as professional_name
           FROM incidents i
           JOIN patients p ON p.id = i.patient_id
           LEFT JOIN professionals pr ON pr.id = i.professional_id
           ORDER BY i.created_at DESC`,
        )
        .all();
      res.json({ incidents });
      return;
    }

    if (profile.role === 'profissional') {
      const incidents = db
        .prepare(
          `SELECT DISTINCT i.*, p.full_name as patient_name, pr.full_name as professional_name
           FROM incidents i
           JOIN patients p ON p.id = i.patient_id
           LEFT JOIN professionals pr ON pr.id = i.professional_id
           LEFT JOIN professional_patient_assignments ppa
             ON ppa.patient_id = i.patient_id AND ppa.professional_id = ? AND ppa.active = 1
           LEFT JOIN shifts s
             ON s.patient_id = i.patient_id AND (s.professional_id = ? OR s.replacement_professional_id = ?) AND s.status != 'cancelado'
           WHERE (ppa.id IS NOT NULL OR s.id IS NOT NULL)
           ORDER BY i.created_at DESC`,
        )
        .all(profile.professionalId!, profile.professionalId!, profile.professionalId!);
      res.json({ incidents });
      return;
    }

    const incidents = db
      .prepare(
        `SELECT i.*, p.full_name as patient_name, pr.full_name as professional_name
         FROM incidents i
         JOIN patients p ON p.id = i.patient_id
         LEFT JOIN professionals pr ON pr.id = i.professional_id
         JOIN patient_family_links pfl ON pfl.patient_id = i.patient_id AND pfl.family_member_id = ?
         WHERE pfl.can_view_incidents = 1
           AND i.released_to_family = 1
         ORDER BY i.created_at DESC`,
      )
      .all(profile.familyMemberId!);
    res.json({ incidents });
  });

  router.post(
    '/incidents',
    requireAuth,
    requireRole('gestao', 'profissional'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      const profile = req.authProfile!;

      if (!b.patientId || !b.title?.trim() || !b.description?.trim()) {
        res.status(400).json({ error: 'Paciente, título e descrição da ocorrência são obrigatórios.' });
        return;
      }

      if (
        profile.role === 'profissional' &&
        !isProfessionalAssignedToPatient(profile.professionalId!, b.patientId)
      ) {
        res.status(403).json({
          error: 'Você só pode registrar ocorrências para pacientes vinculados ao seu perfil.',
        });
        return;
      }

      const severity = ['baixa', 'media', 'alta', 'critica'].includes(b.severity)
        ? b.severity
        : 'media';
      const pat = db
        .prepare('SELECT full_name, is_demo FROM patients WHERE id = ?')
        .get(b.patientId) as { full_name: string; is_demo: number } | undefined;

      const id = newId();
      const ts = nowIso();
      db.prepare(
        `INSERT INTO incidents (id, patient_id, professional_id, shift_id, severity, title, description, action_taken, status, released_to_family, is_finalized, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'aberta', ?, 1, ?, ?, ?)`,
      ).run(
        id,
        b.patientId,
        profile.professionalId ?? null,
        b.shiftId || null,
        severity,
        b.title.trim(),
        b.description.trim(),
        b.actionTaken?.trim() || null,
        profile.role === 'gestao' && b.releasedToFamily ? 1 : 0,
        pat?.is_demo ?? 0,
        ts,
        ts,
      );

      const gestaoUsers = db
        .prepare("SELECT id FROM profiles WHERE role = 'gestao' AND status = 'ativo'")
        .all() as Array<{ id: string }>;
      for (const g of gestaoUsers) {
        createNotification({
          recipientProfileId: g.id,
          recipientRole: 'gestao',
          patientId: b.patientId,
          eventType: 'ocorrencia',
          title: `Ocorrência (${severity.toUpperCase()})`,
          message: `${b.title.trim()} — Paciente: ${pat?.full_name ?? ''}`,
          isDemo: Boolean(pat?.is_demo),
        });
      }

      writeAuditLog({
        actorProfileId: profile.id,
        actorName: profile.fullName,
        actorRole: profile.role,
        action: 'INCIDENT_CREATED',
        entityType: 'incidents',
        entityId: id,
        details: `${severity} · ${b.title.trim()}`,
      });

      const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
      res.status(201).json({ incident });
    },
  );

  router.patch(
    '/incidents/:id',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { id } = req.params;
      const existing = db
        .prepare(
          `SELECT i.*, p.full_name as patient_name
           FROM incidents i
           JOIN patients p ON p.id = i.patient_id
           WHERE i.id = ?`,
        )
        .get(id) as
        | { id: string; patient_id: string; patient_name: string; title: string; is_demo: number }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Ocorrência não encontrada.' });
        return;
      }

      const b = req.body ?? {};
      const status = ['aberta', 'em_analise', 'resolvida'].includes(b.status)
        ? b.status
        : 'aberta';
      const released = b.releasedToFamily ? 1 : 0;

      db.prepare(
        `UPDATE incidents
         SET status = ?, resolution_notes = ?, released_to_family = ?, updated_at = ?
         WHERE id = ?`,
      ).run(status, b.resolutionNotes?.trim() || null, released, nowIso(), id);

      if (released === 1) {
        notifyGestaoAndLinkedFamily({
          patientId: existing.patient_id,
          eventType: 'ocorrencia_liberada',
          title: 'Atualização de ocorrência',
          gestaoMessage: `Ocorrência "${existing.title}" atualizada (${status}) e liberada à família.`,
          familyMessage: `Há uma atualização sobre a ocorrência "${existing.title}" referente a ${existing.patient_name}.`,
          isDemo: Boolean(existing.is_demo),
        });
      }

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'INCIDENT_UPDATED',
        entityType: 'incidents',
        entityId: id,
        details: `Status: ${status} · Liberado família: ${Boolean(released)}`,
      });

      const updated = db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
      res.json({ incident: updated });
    },
  );

  // ==========================================
  // HANDOVERS (PASSAGEM DE PLANTÃO)
  // ==========================================

  router.get(
    '/handovers',
    requireAuth,
    requireRole('gestao', 'profissional'),
    (req: AuthRequest, res: Response) => {
      const profile = req.authProfile!;
      if (profile.role === 'gestao') {
        const handovers = db
          .prepare(
            `SELECT h.*, p.full_name as patient_name, pr.full_name as from_professional_name
             FROM handovers h
             JOIN patients p ON p.id = h.patient_id
             JOIN professionals pr ON pr.id = h.from_professional_id
             ORDER BY h.created_at DESC`,
          )
          .all();
        res.json({ handovers });
        return;
      }

      const handovers = db
        .prepare(
          `SELECT DISTINCT h.*, p.full_name as patient_name, pr.full_name as from_professional_name
           FROM handovers h
           JOIN patients p ON p.id = h.patient_id
           JOIN professionals pr ON pr.id = h.from_professional_id
           LEFT JOIN professional_patient_assignments ppa
             ON ppa.patient_id = h.patient_id AND ppa.professional_id = ? AND ppa.active = 1
           LEFT JOIN shifts s
             ON s.patient_id = h.patient_id AND (s.professional_id = ? OR s.replacement_professional_id = ?) AND s.status != 'cancelado'
           WHERE (ppa.id IS NOT NULL OR s.id IS NOT NULL)
           ORDER BY h.created_at DESC`,
        )
        .all(profile.professionalId!, profile.professionalId!, profile.professionalId!);
      res.json({ handovers });
    },
  );

  router.post(
    '/handovers',
    requireAuth,
    requireRole('profissional'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      const profId = req.authProfile!.professionalId!;
      if (!b.shiftId || !b.patientId || !b.summary?.trim()) {
        res.status(400).json({ error: 'Plantão, paciente e resumo da passagem são obrigatórios.' });
        return;
      }
      if (!isProfessionalAssignedToPatient(profId, b.patientId)) {
        res.status(403).json({ error: 'Acesso negado a este paciente.' });
        return;
      }

      const pat = db
        .prepare('SELECT is_demo FROM patients WHERE id = ?')
        .get(b.patientId) as { is_demo: number } | undefined;
      const id = newId();
      const ts = nowIso();
      db.prepare(
        `INSERT INTO handovers (id, shift_id, patient_id, from_professional_id, summary, pending_tasks, medication_alerts, is_finalized, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      ).run(
        id,
        b.shiftId,
        b.patientId,
        profId,
        b.summary.trim(),
        b.pendingTasks?.trim() || null,
        b.medicationAlerts?.trim() || null,
        pat?.is_demo ?? 0,
        ts,
        ts,
      );

      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'HANDOVER_CREATED',
        entityType: 'handovers',
        entityId: id,
      });

      const handover = db.prepare('SELECT * FROM handovers WHERE id = ?').get(id);
      res.status(201).json({ handover });
    },
  );

  // ==========================================
  // DOCUMENTS, PHOTOS & ANNOUNCEMENTS
  // ==========================================

  router.get('/documents', requireAuth, (req: AuthRequest, res: Response) => {
    const profile = req.authProfile!;

    if (profile.role === 'gestao') {
      const documents = db
        .prepare(
          `SELECT d.*, p.full_name as patient_name, pr.full_name as professional_name, up.full_name as uploaded_by_name
           FROM documents d
           LEFT JOIN patients p ON p.id = d.patient_id
           LEFT JOIN professionals pr ON pr.id = d.professional_id
           JOIN profiles up ON up.id = d.uploaded_by_profile_id
           ORDER BY d.created_at DESC`,
        )
        .all();
      res.json({ documents });
      return;
    }

    if (profile.role === 'profissional') {
      const documents = db
        .prepare(
          `SELECT DISTINCT d.*, p.full_name as patient_name, pr.full_name as professional_name, up.full_name as uploaded_by_name
           FROM documents d
           LEFT JOIN patients p ON p.id = d.patient_id
           LEFT JOIN professionals pr ON pr.id = d.professional_id
           JOIN profiles up ON up.id = d.uploaded_by_profile_id
           LEFT JOIN professional_patient_assignments ppa
             ON ppa.patient_id = d.patient_id AND ppa.professional_id = ? AND ppa.active = 1
           LEFT JOIN shifts s
             ON s.patient_id = d.patient_id AND (s.professional_id = ? OR s.replacement_professional_id = ?) AND s.status != 'cancelado'
           WHERE d.category = 'comunicado'
              OR d.professional_id = ?
              OR (d.patient_id IS NOT NULL AND (ppa.id IS NOT NULL OR s.id IS NOT NULL))
           ORDER BY d.created_at DESC`,
        )
        .all(
          profile.professionalId!,
          profile.professionalId!,
          profile.professionalId!,
          profile.professionalId!,
        );
      res.json({ documents });
      return;
    }

    // familiar
    const documents = db
      .prepare(
        `SELECT d.*, p.full_name as patient_name, up.full_name as uploaded_by_name
         FROM documents d
         LEFT JOIN patients p ON p.id = d.patient_id
         JOIN profiles up ON up.id = d.uploaded_by_profile_id
         LEFT JOIN patient_family_links pfl
           ON pfl.patient_id = d.patient_id AND pfl.family_member_id = ?
         WHERE (d.category = 'comunicado' AND d.released_to_family = 1)
            OR (d.patient_id IS NOT NULL AND pfl.id IS NOT NULL AND pfl.can_view_documents = 1 AND d.released_to_family = 1)
         ORDER BY d.created_at DESC`,
      )
      .all(profile.familyMemberId!);
    res.json({ documents });
  });

  router.post(
    '/documents',
    requireAuth,
    requireRole('gestao', 'profissional'),
    upload.single('file'),
    (req: AuthRequest, res: Response) => {
      const profile = req.authProfile!;
      const body = req.body ?? {};
      const category = body.category;
      const title = typeof body.title === 'string' ? body.title.trim() : '';

      if (!title) {
        res.status(400).json({ error: 'Título é obrigatório.' });
        return;
      }

      if (
        ![
          'documento_paciente',
          'documento_profissional',
          'foto_atendimento',
          'comunicado',
        ].includes(category)
      ) {
        res.status(400).json({ error: 'Categoria inválida.' });
        return;
      }

      if (category === 'comunicado' && profile.role !== 'gestao') {
        res.status(403).json({ error: 'Apenas a gestão pode publicar comunicados.' });
        return;
      }

      if (
        profile.role === 'profissional' &&
        category === 'foto_atendimento' &&
        (!body.patientId || !isProfessionalAssignedToPatient(profile.professionalId!, body.patientId))
      ) {
        res.status(403).json({ error: 'Você só pode anexar fotos de pacientes vinculados.' });
        return;
      }

      let storedFilename: string | null = null;
      let originalName: string | null = null;
      let mimeType: string | null = null;
      let fileSize: number | null = null;

      if (req.file) {
        if (!ALLOWED_MIME_TYPES.has(req.file.mimetype)) {
          res.status(400).json({
            error: 'Tipo de arquivo não permitido. Envie PDF, JPG, PNG, WEBP ou TXT.',
          });
          return;
        }
        const ext = MIME_EXT_MAP[req.file.mimetype] || '.bin';
        storedFilename = `${newId()}${ext}`;
        const resolved = path.resolve(UPLOADS_DIR, storedFilename);
        if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
          res.status(400).json({ error: 'Caminho de arquivo inválido.' });
          return;
        }
        fs.writeFileSync(resolved, req.file.buffer);
        originalName = req.file.originalname;
        mimeType = req.file.mimetype;
        fileSize = req.file.size;
      } else if (category !== 'comunicado') {
        res.status(400).json({ error: 'Selecione um arquivo para envio.' });
        return;
      }

      const id = newId();
      const ts = nowIso();
      const releasedToFamily =
        profile.role === 'gestao' &&
        (body.releasedToFamily === 'true' || body.releasedToFamily === true)
          ? 1
          : 0;

      db.prepare(
        `INSERT INTO documents (id, patient_id, professional_id, uploaded_by_profile_id, category, title, description, file_name, mime_type, file_size, storage_path, released_to_family, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(
        id,
        body.patientId || null,
        body.professionalId || (profile.role === 'profissional' ? profile.professionalId : null),
        profile.id,
        category,
        title,
        typeof body.description === 'string' ? body.description.trim() || null : null,
        originalName,
        mimeType,
        fileSize,
        storedFilename,
        releasedToFamily,
        ts,
        ts,
      );

      if (category === 'comunicado') {
        const recipients = db
          .prepare("SELECT id, role FROM profiles WHERE status = 'ativo' AND id != ?")
          .all(profile.id) as Array<{ id: string; role: UserRole }>;
        for (const r of recipients) {
          if (r.role === 'familiar' && releasedToFamily !== 1) continue;
          createNotification({
            recipientProfileId: r.id,
            recipientRole: r.role,
            eventType: 'comunicado',
            title: `Comunicado: ${title}`,
            message:
              typeof body.description === 'string' && body.description.trim()
                ? body.description.trim().slice(0, 140)
                : 'Novo comunicado publicado pela gestão.',
          });
        }
      }

      writeAuditLog({
        actorProfileId: profile.id,
        actorName: profile.fullName,
        actorRole: profile.role,
        action: 'DOCUMENT_CREATED',
        entityType: 'documents',
        entityId: id,
        details: `${category} · ${title}`,
      });

      const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
      res.status(201).json({ document: doc });
    },
  );

  router.patch(
    '/documents/:id/release',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const { id } = req.params;
      const released = req.body?.releasedToFamily ? 1 : 0;
      db.prepare('UPDATE documents SET released_to_family = ?, updated_at = ? WHERE id = ?').run(
        released,
        nowIso(),
        id,
      );
      res.json({ releasedToFamily: Boolean(released) });
    },
  );

  router.get('/documents/:id/file', requireAuth, (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as
      | {
          id: string;
          patient_id: string | null;
          professional_id: string | null;
          category: string;
          file_name: string | null;
          mime_type: string | null;
          storage_path: string | null;
          released_to_family: number;
        }
      | undefined;

    if (!doc || !doc.storage_path) {
      res.status(404).json({ error: 'Arquivo não encontrado.' });
      return;
    }

    const profile = req.authProfile!;
    let allowed = profile.role === 'gestao';

    if (!allowed && profile.role === 'profissional') {
      if (doc.category === 'comunicado' || doc.professional_id === profile.professionalId) {
        allowed = true;
      } else if (
        doc.patient_id &&
        isProfessionalAssignedToPatient(profile.professionalId!, doc.patient_id)
      ) {
        allowed = true;
      }
    }

    if (!allowed && profile.role === 'familiar') {
      if (doc.category === 'comunicado' && doc.released_to_family === 1) {
        allowed = true;
      } else if (doc.patient_id && doc.released_to_family === 1) {
        const link = getFamilyLinkForPatient(profile.familyMemberId!, doc.patient_id);
        if (link && link.can_view_documents === 1) allowed = true;
      }
    }

    if (!allowed) {
      res.status(403).json({ error: 'Acesso negado a este documento.' });
      return;
    }

    const resolved = path.resolve(UPLOADS_DIR, doc.storage_path);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Arquivo indisponível no armazenamento.' });
      return;
    }

    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(doc.file_name || 'documento')}"`,
    );
    fs.createReadStream(resolved).pipe(res);
  });

  // ==========================================
  // NOTIFICATIONS
  // ==========================================

  router.get('/notifications', requireAuth, (req: AuthRequest, res: Response) => {
    const notifications = db
      .prepare(
        `SELECT * FROM notifications
         WHERE recipient_profile_id = ?
         ORDER BY created_at DESC
         LIMIT 40`,
      )
      .all(req.authProfile!.id);
    res.json({ notifications });
  });

  router.patch('/notifications/read-all', requireAuth, (req: AuthRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE recipient_profile_id = ?').run(
      req.authProfile!.id,
    );
    res.json({ ok: true });
  });

  router.patch('/notifications/:id/read', requireAuth, (req: AuthRequest, res: Response) => {
    db.prepare(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_profile_id = ?',
    ).run(req.params.id, req.authProfile!.id);
    res.json({ ok: true });
  });

  // ==========================================
  // REPORTS (GESTÃO)
  // ==========================================

  router.get(
    '/reports',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const patientId = typeof req.query['patientId'] === 'string' ? req.query['patientId'] : '';
      const professionalId =
        typeof req.query['professionalId'] === 'string' ? req.query['professionalId'] : '';
      const shiftId = typeof req.query['shiftId'] === 'string' ? req.query['shiftId'] : '';
      const startDate = typeof req.query['startDate'] === 'string' ? req.query['startDate'] : '';
      const endDate = typeof req.query['endDate'] === 'string' ? req.query['endDate'] : '';

      const shiftConditions: string[] = ["s.status != 'cancelado'"];
      const shiftParams: string[] = [];
      if (patientId) {
        shiftConditions.push('s.patient_id = ?');
        shiftParams.push(patientId);
      }
      if (professionalId) {
        shiftConditions.push('(s.professional_id = ? OR s.replacement_professional_id = ?)');
        shiftParams.push(professionalId, professionalId);
      }
      if (shiftId) {
        shiftConditions.push('s.id = ?');
        shiftParams.push(shiftId);
      }
      if (startDate) {
        shiftConditions.push('substr(s.start_at, 1, 10) >= ?');
        shiftParams.push(startDate);
      }
      if (endDate) {
        shiftConditions.push('substr(s.start_at, 1, 10) <= ?');
        shiftParams.push(endDate);
      }

      const shifts = db
        .prepare(
          `SELECT s.*, p.full_name as patient_name,
                  COALESCE(rep.full_name, pr.full_name) as professional_name,
                  sa.check_in_at, sa.check_out_at, sa.delay_minutes, sa.final_notes
           FROM shifts s
           JOIN patients p ON p.id = s.patient_id
           LEFT JOIN professionals pr ON pr.id = s.professional_id
           LEFT JOIN professionals rep ON rep.id = s.replacement_professional_id
           LEFT JOIN shift_attendance sa ON sa.shift_id = s.id
           WHERE ${shiftConditions.join(' AND ')}
           ORDER BY s.start_at DESC`,
        )
        .all(...shiftParams);

      const recConds: string[] = ['1=1'];
      const recParams: string[] = [];
      if (patientId) {
        recConds.push('cr.patient_id = ?');
        recParams.push(patientId);
      }
      if (professionalId) {
        recConds.push('cr.professional_id = ?');
        recParams.push(professionalId);
      }
      if (shiftId) {
        recConds.push('cr.shift_id = ?');
        recParams.push(shiftId);
      }
      if (startDate) {
        recConds.push('substr(cr.created_at, 1, 10) >= ?');
        recParams.push(startDate);
      }
      if (endDate) {
        recConds.push('substr(cr.created_at, 1, 10) <= ?');
        recParams.push(endDate);
      }

      const careRecords = db
        .prepare(
          `SELECT cr.*, p.full_name as patient_name, pr.full_name as professional_name
           FROM care_records cr
           JOIN patients p ON p.id = cr.patient_id
           JOIN professionals pr ON pr.id = cr.professional_id
           WHERE ${recConds.join(' AND ')}
           ORDER BY cr.created_at DESC`,
        )
        .all(...recParams);

      const incConds: string[] = ['1=1'];
      const incParams: string[] = [];
      if (patientId) {
        incConds.push('i.patient_id = ?');
        incParams.push(patientId);
      }
      if (professionalId) {
        incConds.push('i.professional_id = ?');
        incParams.push(professionalId);
      }
      if (shiftId) {
        incConds.push('i.shift_id = ?');
        incParams.push(shiftId);
      }
      if (startDate) {
        incConds.push('substr(i.created_at, 1, 10) >= ?');
        incParams.push(startDate);
      }
      if (endDate) {
        incConds.push('substr(i.created_at, 1, 10) <= ?');
        incParams.push(endDate);
      }

      const incidents = db
        .prepare(
          `SELECT i.*, p.full_name as patient_name, pr.full_name as professional_name
           FROM incidents i
           JOIN patients p ON p.id = i.patient_id
           LEFT JOIN professionals pr ON pr.id = i.professional_id
           WHERE ${incConds.join(' AND ')}
           ORDER BY i.created_at DESC`,
        )
        .all(...incParams);

      const vitalConds: string[] = ['1=1'];
      const vitalParams: string[] = [];
      if (patientId) {
        vitalConds.push('vs.patient_id = ?');
        vitalParams.push(patientId);
      }
      if (professionalId) {
        vitalConds.push('vs.professional_id = ?');
        vitalParams.push(professionalId);
      }
      if (shiftId) {
        vitalConds.push('vs.shift_id = ?');
        vitalParams.push(shiftId);
      }
      if (startDate) {
        vitalConds.push('substr(vs.created_at, 1, 10) >= ?');
        vitalParams.push(startDate);
      }
      if (endDate) {
        vitalConds.push('substr(vs.created_at, 1, 10) <= ?');
        vitalParams.push(endDate);
      }

      const vitalSigns = db
        .prepare(
          `SELECT vs.*, p.full_name as patient_name, pr.full_name as professional_name
           FROM vital_signs vs
           JOIN patients p ON p.id = vs.patient_id
           JOIN professionals pr ON pr.id = vs.professional_id
           WHERE ${vitalConds.join(' AND ')}
           ORDER BY vs.created_at DESC`,
        )
        .all(...vitalParams);

      res.json({ shifts, careRecords, incidents, vitalSigns });
    },
  );

  // ==========================================
  // AUDIT LOGS & SETTINGS
  // ==========================================

  router.get(
    '/audit-logs',
    requireAuth,
    requireRole('gestao'),
    (_req: AuthRequest, res: Response) => {
      const logs = db
        .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100')
        .all();
      res.json({ logs });
    },
  );

  router.get(
    '/settings',
    requireAuth,
    requireRole('gestao'),
    (_req: AuthRequest, res: Response) => {
      res.json({ settings: getSettingsMap() });
    },
  );

  router.put(
    '/settings',
    requireAuth,
    requireRole('gestao'),
    (req: AuthRequest, res: Response) => {
      const b = req.body ?? {};
      const allowedKeys = [
        'companyName',
        'supportPhone',
        'shiftToleranceMinutes',
        'allowGeolocation',
        'autoReleaseVitalsToFamily',
      ];
      const ts = nowIso();
      const stmt = db.prepare(
        `INSERT INTO system_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      );
      for (const k of allowedKeys) {
        if (b[k] !== undefined) {
          stmt.run(k, String(b[k]), ts);
        }
      }
      writeAuditLog({
        actorProfileId: req.authProfile!.id,
        actorName: req.authProfile!.fullName,
        actorRole: req.authProfile!.role,
        action: 'SETTINGS_UPDATED',
        entityType: 'system_settings',
        entityId: 'global',
      });
      res.json({ settings: getSettingsMap() });
    },
  );

  return router;
}