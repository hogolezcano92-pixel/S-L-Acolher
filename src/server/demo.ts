import { hashPassword } from './auth.ts';
import { db, newId, nowIso, writeAuditLog } from './db.ts';

export function hasDemoData(): boolean {
  const row = db
    .prepare('SELECT COUNT(*) as cnt FROM patients WHERE is_demo = 1')
    .get() as { cnt: number };
  return row.cnt > 0;
}

export function clearDemoEnvironment(actor: {
  id: string;
  fullName: string;
  role: string;
}): void {
  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare('DELETE FROM notifications WHERE is_demo = 1').run();
    db.prepare('DELETE FROM documents WHERE is_demo = 1').run();
    db.prepare('DELETE FROM handovers WHERE is_demo = 1').run();
    db.prepare('DELETE FROM incidents WHERE is_demo = 1').run();
    db.prepare('DELETE FROM vital_signs WHERE is_demo = 1').run();
    db.prepare('DELETE FROM care_records WHERE is_demo = 1').run();
    db.prepare('DELETE FROM shift_attendance WHERE is_demo = 1').run();
    db.prepare('DELETE FROM shifts WHERE is_demo = 1').run();
    db.prepare('DELETE FROM professional_patient_assignments WHERE is_demo = 1').run();
    db.prepare('DELETE FROM patient_family_links WHERE is_demo = 1').run();
    db.prepare('DELETE FROM family_members WHERE is_demo = 1').run();
    db.prepare('DELETE FROM professionals WHERE is_demo = 1').run();
    db.prepare('DELETE FROM patients WHERE is_demo = 1').run();
    db.prepare('DELETE FROM profiles WHERE is_demo = 1').run();
    db.exec('COMMIT;');

    writeAuditLog({
      actorProfileId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'DEMO_CLEARED',
      entityType: 'system',
      entityId: 'demo',
      details: 'Registros de demonstração removidos sem alterar dados reais.',
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function seedDemoEnvironment(
  demoPassword: string,
  actor: { id: string; fullName: string; role: string },
): {
  accounts: Array<{ roleLabel: string; email: string }>;
} {
  if (hasDemoData()) {
    throw new Error('Os dados de demonstração já estão carregados.');
  }

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const ts = nowIso();
  const passHash = hashPassword(demoPassword);

  const prof1ProfileId = newId();
  const prof2ProfileId = newId();
  const fam1ProfileId = newId();

  const prof1Id = newId();
  const prof2Id = newId();
  const fam1Id = newId();

  const pat1Id = newId();
  const pat2Id = newId();

  const shift1Id = newId();
  const shift2Id = newId();
  const shift3Id = newId();

  const startToday07 = `${todayStr}T07:00:00.000Z`;
  const endToday19 = `${todayStr}T19:00:00.000Z`;
  const startToday19 = `${todayStr}T19:00:00.000Z`;
  const tomorrow = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const endTomorrow07 = `${tomorrow}T07:00:00.000Z`;

  db.exec('BEGIN TRANSACTION;');
  try {
    // Profiles (all flagged is_demo = 1)
    const insertProfile = db.prepare(
      `INSERT INTO profiles (id, email, password_hash, full_name, role, status, phone, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'ativo', ?, 1, ?, ?)`,
    );
    insertProfile.run(
      prof1ProfileId,
      'tecnica.demo@slacolher.com.br',
      passHash,
      'Camila Ferreira (Demo)',
      'profissional',
      '(11) 98811-2020',
      ts,
      ts,
    );
    insertProfile.run(
      prof2ProfileId,
      'cuidador.demo@slacolher.com.br',
      passHash,
      'Rafael Oliveira (Demo)',
      'profissional',
      '(11) 98822-3030',
      ts,
      ts,
    );
    insertProfile.run(
      fam1ProfileId,
      'familia.demo@slacolher.com.br',
      passHash,
      'Helena Almeida (Demo)',
      'familiar',
      '(11) 97744-5050',
      ts,
      ts,
    );

    // Professionals
    const insertProf = db.prepare(
      `INSERT INTO professionals (id, profile_id, full_name, category, registration_number, phone, email, specialties, availability, status, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativo', 1, ?, ?)`,
    );
    insertProf.run(
      prof1Id,
      prof1ProfileId,
      'Camila Ferreira (Demo)',
      'tecnico_enfermagem',
      'COREN-SP 482910',
      '(11) 98811-2020',
      'tecnica.demo@slacolher.com.br',
      'Curativos complexos, monitorização de sinais vitais, administração prescrita',
      'Diurno 12x36 · Seg a Dom',
      ts,
      ts,
    );
    insertProf.run(
      prof2Id,
      prof2ProfileId,
      'Rafael Oliveira (Demo)',
      'cuidador',
      'Certificado Cuidador 240h',
      '(11) 98822-3030',
      'cuidador.demo@slacolher.com.br',
      'Apoio em AVDs, higiene e conforto, estímulo cognitivo, deambulação assistida',
      'Noturno 12x36 e finais de semana',
      ts,
      ts,
    );

    // Family member
    db.prepare(
      `INSERT INTO family_members (id, profile_id, full_name, relationship, phone, email, status, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ativo', 1, ?, ?)`,
    ).run(
      fam1Id,
      fam1ProfileId,
      'Helena Almeida (Demo)',
      'Filha responsável',
      '(11) 97744-5050',
      'familia.demo@slacolher.com.br',
      ts,
      ts,
    );

    // Patients
    const insertPatient = db.prepare(
      `INSERT INTO patients (id, full_name, birth_date, cpf_masked, phone, address, city_state, emergency_contact, emergency_phone, clinical_notes, care_plan, internal_management_notes, status, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativo', 1, ?, ?)`,
    );
    insertPatient.run(
      pat1Id,
      'Dona Aurora Almeida (Demo)',
      '1942-05-18',
      '***.412.890-**',
      '(11) 3042-1122',
      'Rua das Magnólias, 240, Apto 62 — Jardins',
      'São Paulo / SP',
      'Helena Almeida',
      '(11) 97744-5050',
      'Hipertensão controlada, mobilidade reduzida com andador. Alergia a dipirona.',
      'Aferição de PA 2x ao turno, hidratação fracionada a cada 2h, mudança de decúbito assistida.',
      'Nota interna da gestão: família prefere atualização ao final de cada turno após 19h.',
      ts,
      ts,
    );
    insertPatient.run(
      pat2Id,
      'Sr. Antônio Monteiro (Demo)',
      '1938-11-04',
      '***.908.331-**',
      '(11) 3255-8899',
      'Alameda Lorena, 890, Casa 3 — Cerqueira César',
      'São Paulo / SP',
      'Marcos Monteiro',
      '(11) 96655-4411',
      'Pós-operatório ortopédico em reabilitação fisioterápica. Dieta pastosa.',
      'Auxílio na alimentação, controle glicêmico capilar pré-refeições, prevenção de quedas.',
      'Nota interna da gestão: verificar cobertura do plantão noturno com antecedência.',
      ts,
      ts,
    );

    // Assignments
    const insertAssign = db.prepare(
      `INSERT INTO professional_patient_assignments (id, professional_id, patient_id, is_primary, active, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 1, ?, ?)`,
    );
    insertAssign.run(newId(), prof1Id, pat1Id, 1, ts, ts);
    insertAssign.run(newId(), prof2Id, pat1Id, 0, ts, ts);
    insertAssign.run(newId(), prof1Id, pat2Id, 1, ts, ts);

    // Family link
    db.prepare(
      `INSERT INTO patient_family_links (id, patient_id, family_member_id, can_view_schedule, can_view_attendance, can_view_care_records, can_view_vital_signs, can_view_incidents, can_view_documents, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, 1, 1, 1, 1, 1, 1, 1, ?, ?)`,
    ).run(newId(), pat1Id, fam1Id, ts, ts);

    // Shifts
    const insertShift = db.prepare(
      `INSERT INTO shifts (id, patient_id, professional_id, shift_type, start_at, end_at, status, notes, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    );
    insertShift.run(
      shift1Id,
      pat1Id,
      prof1Id,
      '12x36',
      startToday07,
      endToday19,
      'em_andamento',
      'Plantão diurno de assistência integral.',
      ts,
      ts,
    );
    insertShift.run(
      shift2Id,
      pat1Id,
      prof2Id,
      '12x36',
      startToday19,
      endTomorrow07,
      'agendado',
      'Plantão noturno — apoio e vigilância.',
      ts,
      ts,
    );
    insertShift.run(
      shift3Id,
      pat2Id,
      null,
      '24h',
      startToday07,
      endTomorrow07,
      'descoberto',
      'Plantão aguardando designação de profissional.',
      ts,
      ts,
    );

    // Attendance for shift 1 (checked in)
    db.prepare(
      `INSERT INTO shift_attendance (id, shift_id, professional_id, patient_id, check_in_at, check_in_location_note, delay_minutes, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 4, 1, ?, ?)`,
    ).run(
      newId(),
      shift1Id,
      prof1Id,
      pat1Id,
      startToday07,
      'Check-in confirmado no domicílio (registro de demonstração)',
      ts,
      ts,
    );

    // Care record
    db.prepare(
      `INSERT INTO care_records (id, patient_id, professional_id, shift_id, record_type, title, content, feeding_status, hydration_ml, is_nursing_procedure, released_to_family, is_finalized, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'evolucao', ?, ?, ?, ?, 0, 1, 1, 1, ?, ?)`,
    ).run(
      newId(),
      pat1Id,
      prof1Id,
      shift1Id,
      'Evolução matinal e aceitação alimentar',
      'Paciente despertou tranquila, orientada e colaborativa. Realizada higiene matinal sem intercorrências e aceitou bem o café da manhã.',
      'Boa aceitação (100%)',
      350,
      ts,
      ts,
    );

    // Vital signs
    db.prepare(
      `INSERT INTO vital_signs (id, patient_id, professional_id, shift_id, blood_pressure, heart_rate, temperature, oxygen_saturation, respiratory_rate, capillary_glucose, notes, released_to_family, is_finalized, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, ?, ?)`,
    ).run(
      newId(),
      pat1Id,
      prof1Id,
      shift1Id,
      '120/80',
      74,
      36.5,
      97,
      17,
      104,
      'Parâmetros estáveis em repouso.',
      ts,
      ts,
    );

    // Incident
    db.prepare(
      `INSERT INTO incidents (id, patient_id, professional_id, shift_id, severity, title, description, action_taken, status, released_to_family, is_finalized, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'baixa', ?, ?, ?, 'aberta', 0, 1, 1, ?, ?)`,
    ).run(
      newId(),
      pat1Id,
      prof1Id,
      shift1Id,
      'Estoque baixo de compressas estéreis',
      'Restam apenas 4 pacotes de gaze estéril no armário de cuidados.',
      'Solicitada reposição preventiva à coordenação.',
      ts,
      ts,
    );

    // Announcement (comunicado)
    db.prepare(
      `INSERT INTO documents (id, uploaded_by_profile_id, category, title, description, released_to_family, is_demo, created_at, updated_at)
       VALUES (?, ?, 'comunicado', ?, ?, 1, 1, ?, ?)`,
    ).run(
      newId(),
      actor.id,
      'Boas-vindas ao Portal S&L Acolher (Demo)',
      'Canal oficial de acompanhamento assistencial. Em caso de dúvidas sobre a escala ou registros, entre em contato com nossa coordenação.',
      ts,
      ts,
    );

    db.exec('COMMIT;');

    writeAuditLog({
      actorProfileId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'DEMO_SEEDED',
      entityType: 'system',
      entityId: 'demo',
      details: 'Dados de demonstração carregados pela gestão operacional.',
    });

    return {
      accounts: [
        { roleLabel: 'Técnica de Enfermagem (Demo)', email: 'tecnica.demo@slacolher.com.br' },
        { roleLabel: 'Cuidador (Demo)', email: 'cuidador.demo@slacolher.com.br' },
        { roleLabel: 'Familiar (Demo)', email: 'familia.demo@slacolher.com.br' },
      ],
    };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
