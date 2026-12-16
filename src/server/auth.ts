import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const SESSION_SECRET =
  process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

export type UserRole = 'gestao' | 'profissional' | 'familiar';

export interface AuthProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: 'ativo' | 'inativo';
  phone: string | null;
  professionalId?: string | null;
  professionalCategory?: 'cuidador' | 'tecnico_enfermagem' | null;
  familyMemberId?: string | null;
  familyStatus?: 'ativo' | 'suspenso' | null;
}

export interface AuthRequest extends Request {
  authProfile?: AuthProfile;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  const expectedBuffer = Buffer.from(expectedHex, 'hex');
  if (derivedBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(derivedBuffer, expectedBuffer);
}

export function signSessionToken(profileId: string, role: UserRole): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: profileId,
      role,
      exp: Date.now() + TOKEN_TTL_MS,
    }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string,
): { sub: string; role: UserRole; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { sub: string; role: UserRole; exp: number };
    if (!parsed.sub || !parsed.role || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function loadAuthProfileById(profileId: string): AuthProfile | null {
  const row = db
    .prepare(
      `SELECT id, email, full_name, role, status, phone
       FROM profiles
       WHERE id = ?`,
    )
    .get(profileId) as
    | {
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        status: 'ativo' | 'inativo';
        phone: string | null;
      }
    | undefined;

  if (!row || row.status !== 'ativo') return null;

  const profile: AuthProfile = {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    status: row.status,
    phone: row.phone,
  };

  if (row.role === 'profissional') {
    const prof = db
      .prepare(
        'SELECT id, category, status FROM professionals WHERE profile_id = ?',
      )
      .get(row.id) as
      | { id: string; category: 'cuidador' | 'tecnico_enfermagem'; status: string }
      | undefined;
    if (!prof || prof.status !== 'ativo') return null;
    profile.professionalId = prof.id;
    profile.professionalCategory = prof.category;
  }

  if (row.role === 'familiar') {
    const fam = db
      .prepare('SELECT id, status FROM family_members WHERE profile_id = ?')
      .get(row.id) as { id: string; status: 'ativo' | 'suspenso' } | undefined;
    if (!fam || fam.status !== 'ativo') return null;
    profile.familyMemberId = fam.id;
    profile.familyStatus = fam.status;
  }

  return profile;
}

export function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sessão não autenticada.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const decoded = verifySessionToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Entre novamente.' });
    return;
  }
  const profile = loadAuthProfileById(decoded.sub);
  if (!profile) {
    res.status(403).json({
      error: 'Conta inativa ou suspensa pela gestão operacional.',
    });
    return;
  }
  req.authProfile = profile;
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authProfile) {
      res.status(401).json({ error: 'Sessão não autenticada.' });
      return;
    }
    if (!roles.includes(req.authProfile.role)) {
      res.status(403).json({
        error: 'Você não possui permissão para executar esta ação.',
      });
      return;
    }
    next();
  };
}

export function isProfessionalAssignedToPatient(
  professionalId: string,
  patientId: string,
): boolean {
  const assign = db
    .prepare(
      `SELECT 1 FROM professional_patient_assignments
       WHERE professional_id = ? AND patient_id = ? AND active = 1`,
    )
    .get(professionalId, patientId);
  if (assign) return true;

  const shift = db
    .prepare(
      `SELECT 1 FROM shifts
       WHERE (professional_id = ? OR replacement_professional_id = ?)
         AND patient_id = ?
         AND status != 'cancelado'`,
    )
    .get(professionalId, professionalId, patientId);
  return Boolean(shift);
}

export interface FamilyLinkPermissions {
  id: string;
  patient_id: string;
  family_member_id: string;
  can_view_schedule: number;
  can_view_attendance: number;
  can_view_care_records: number;
  can_view_vital_signs: number;
  can_view_incidents: number;
  can_view_documents: number;
}

export function getFamilyLinkForPatient(
  familyMemberId: string,
  patientId: string,
): FamilyLinkPermissions | null {
  const row = db
    .prepare(
      `SELECT pfl.*
       FROM patient_family_links pfl
       JOIN family_members fm ON fm.id = pfl.family_member_id
       WHERE pfl.family_member_id = ? AND pfl.patient_id = ? AND fm.status = 'ativo'`,
    )
    .get(familyMemberId, patientId) as FamilyLinkPermissions | undefined;
  return row ?? null;
}
