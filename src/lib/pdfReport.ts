import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CareRecord, DocumentItem, Handover, Incident, Patient, Shift, VitalSign } from '../types.ts';
import { formatDateTimeBr, recordTypeLabel, shiftStatusLabel } from './api.ts';

interface ReportExportInput {
  title: string;
  filtersSummary: string;
  shifts: Shift[];
  careRecords: CareRecord[];
  vitalSigns: VitalSign[];
  incidents: Incident[];
}

export function exportOperationalReportPdf(input: ReportExportInput): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Header
  doc.setFillColor(253, 248, 250);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setDrawColor(217, 139, 167);
  doc.setLineWidth(0.6);
  doc.line(14, 32, 196, 32);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(57, 51, 58);
  doc.text('S&L ACOLHER — Relatório Operacional', 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(137, 129, 138);
  doc.text('Gestão inteligente. Cuidado presente.', 14, 21);
  doc.text(`Emitido em ${new Date().toLocaleString('pt-BR')} · ${input.filtersSummary}`, 14, 27);

  let currentY = 40;

  // Section 1: Plantões & Check-in/Check-out
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(57, 51, 58);
  doc.text(`1. Plantões e Frequência (${input.shifts.length})`, 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [57, 51, 58] },
    headStyles: { fillColor: [247, 232, 238], textColor: [57, 51, 58], fontStyle: 'bold' },
    head: [['Paciente', 'Profissional', 'Previsto', 'Check-in / Check-out', 'Status']],
    body:
      input.shifts.length > 0
        ? input.shifts.map((s) => [
            s.patient_name,
            s.replacement_name || s.professional_name || 'Sem cobertura',
            `${formatDateTimeBr(s.start_at)}\n${formatDateTimeBr(s.end_at)}`,
            `Entrada: ${formatDateTimeBr(s.check_in_at)}\nSaída: ${formatDateTimeBr(s.check_out_at)}`,
            shiftStatusLabel(s.status),
          ])
        : [['Nenhum plantão encontrado no filtro selecionado.', '', '', '', '']],
  });

  currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // Section 2: Registros de Atendimento
  if (currentY > 250) {
    doc.addPage();
    currentY = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`2. Registros de Atendimento (${input.careRecords.length})`, 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [57, 51, 58] },
    headStyles: { fillColor: [247, 232, 238], textColor: [57, 51, 58], fontStyle: 'bold' },
    head: [['Data/Hora', 'Paciente', 'Profissional', 'Tipo', 'Descrição']],
    body:
      input.careRecords.length > 0
        ? input.careRecords.map((r) => [
            formatDateTimeBr(r.created_at),
            r.patient_name,
            r.professional_name,
            recordTypeLabel(r.record_type),
            `${r.title}: ${r.content}`.slice(0, 180),
          ])
        : [['Nenhum registro no período.', '', '', '', '']],
  });

  currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // Section 3: Sinais Vitais
  if (currentY > 250) {
    doc.addPage();
    currentY = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`3. Sinais Vitais (${input.vitalSigns.length})`, 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [57, 51, 58] },
    headStyles: { fillColor: [247, 232, 238], textColor: [57, 51, 58], fontStyle: 'bold' },
    head: [['Data/Hora', 'Paciente', 'PA', 'FC', 'Temp', 'SpO2', 'Glicemia']],
    body:
      input.vitalSigns.length > 0
        ? input.vitalSigns.map((v) => [
            formatDateTimeBr(v.created_at),
            v.patient_name,
            v.blood_pressure || '—',
            v.heart_rate ? `${v.heart_rate} bpm` : '—',
            v.temperature ? `${v.temperature} °C` : '—',
            v.oxygen_saturation ? `${v.oxygen_saturation}%` : '—',
            v.capillary_glucose ? `${v.capillary_glucose} mg/dL` : '—',
          ])
        : [['Nenhum sinal vital registrado no período.', '', '', '', '', '', '']],
  });

  currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // Section 4: Ocorrências
  if (currentY > 250) {
    doc.addPage();
    currentY = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`4. Ocorrências (${input.incidents.length})`, 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [57, 51, 58] },
    headStyles: { fillColor: [247, 232, 238], textColor: [57, 51, 58], fontStyle: 'bold' },
    head: [['Data/Hora', 'Paciente', 'Gravidade', 'Título', 'Status']],
    body:
      input.incidents.length > 0
        ? input.incidents.map((inc) => [
            formatDateTimeBr(inc.created_at),
            inc.patient_name,
            inc.severity.toUpperCase(),
            `${inc.title} — ${inc.description}`.slice(0, 140),
            inc.status,
          ])
        : [['Nenhuma ocorrência registrada no período.', '', '', '', '']],
  });

  doc.save(`SL-Acolher-Relatorio-${new Date().toISOString().slice(0, 10)}.pdf`);
}


interface PatientCareReportInput {
  patient: Patient;
  periodStart: string;
  periodEnd: string;
  shifts: Shift[];
  careRecords: CareRecord[];
  vitalSigns: VitalSign[];
  incidents: Incident[];
}

export function createPatientCareReportPdf(input: PatientCareReportInput): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const period = input.periodStart || input.periodEnd
    ? `${input.periodStart || 'Início'} até ${input.periodEnd || 'Hoje'}`
    : 'Histórico completo';
  doc.setFillColor(253, 248, 250);
  doc.rect(0, 0, 210, 39, 'F');
  doc.setDrawColor(217, 139, 167);
  doc.setLineWidth(0.6);
  doc.line(14, 39, 196, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(57, 51, 58);
  doc.text('S&L ACOLHER — Relatório do Paciente', 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Paciente: ${input.patient.full_name}`, 14, 24);
  doc.setFontSize(8.5);
  doc.setTextColor(110, 102, 111);
  doc.text(`Período: ${period} · Emitido em ${new Date().toLocaleString('pt-BR')}`, 14, 31);
  let y = 47;
  const section = (title: string, head: string[], body: string[][]) => {
    if (y > 255) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(57, 51, 58);
    doc.text(title, 14, y);
    autoTable(doc, {
      startY: y + 3,
      margin: { left: 14, right: 14 },
      styles: { fontSize: 7.5, cellPadding: 2, overflow: 'linebreak', textColor: [57, 51, 58] },
      headStyles: { fillColor: [247, 232, 238], textColor: [57, 51, 58], fontStyle: 'bold' },
      head: [head],
      body: body.length ? body : [['Nenhum registro no período.', ...head.slice(1).map(() => '')]],
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  };
  section(`1. Evoluções e registros (${input.careRecords.length})`, ['Data/Hora', 'Profissional', 'Tipo', 'Registro'], input.careRecords.map(r => [formatDateTimeBr(r.created_at), r.professional_name || '—', recordTypeLabel(r.record_type), `${r.title}: ${r.content}`]));
  section(`2. Sinais vitais (${input.vitalSigns.length})`, ['Data/Hora', 'Profissional', 'PA', 'FC', 'Temp.', 'SpO₂', 'FR', 'Glicemia', 'Observações'], input.vitalSigns.map(v => [formatDateTimeBr(v.created_at), v.professional_name || '—', v.blood_pressure || '—', v.heart_rate ? `${v.heart_rate} bpm` : '—', v.temperature ? `${v.temperature} °C` : '—', v.oxygen_saturation ? `${v.oxygen_saturation}%` : '—', v.respiratory_rate ? `${v.respiratory_rate} irpm` : '—', v.capillary_glucose ? `${v.capillary_glucose} mg/dL` : '—', v.notes || '—']));
  section(`3. Plantões e frequência (${input.shifts.length})`, ['Início / fim', 'Profissional', 'Check-in', 'Check-out', 'Status'], input.shifts.map(s => [`${formatDateTimeBr(s.start_at)} / ${formatDateTimeBr(s.end_at)}`, s.replacement_name || s.professional_name || 'Sem profissional', s.check_in_at ? formatDateTimeBr(s.check_in_at) : '—', s.check_out_at ? formatDateTimeBr(s.check_out_at) : '—', shiftStatusLabel(s.status)]));
  section(`4. Ocorrências (${input.incidents.length})`, ['Data/Hora', 'Gravidade', 'Título / descrição', 'Providência', 'Status'], input.incidents.map(i => [formatDateTimeBr(i.created_at), i.severity, `${i.title}: ${i.description}`, i.action_taken || '—', i.status]));
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(137, 129, 138);
    doc.text('Documento confidencial — acesso conforme permissões da S&L Acolher', 14, 289);
    doc.text(`Página ${page} de ${pageCount}`, 196, 289, { align: 'right' });
  }
  return doc.output('blob');
}


interface CompletePatientRecordPdfInput {
  patient: Patient;
  careRecords: CareRecord[];
  vitalSigns: VitalSign[];
  shifts: Shift[];
  incidents: Incident[];
  handovers: Handover[];
  documents: DocumentItem[];
}

export function createCompletePatientRecordPdf(input: CompletePatientRecordPdfInput): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const p = input.patient;
  const value = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : 'Não informado';
  const date = (v: string | null | undefined) => v ? formatDateTimeBr(v) : '—';
  doc.setFillColor(253, 248, 250);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setDrawColor(217, 139, 167);
  doc.line(14, 34, 196, 34);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(57, 51, 58);
  doc.text('S&L ACOLHER — Prontuário completo', 14, 15);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(110, 102, 111);
  doc.text(`Paciente: ${p.full_name}`, 14, 22);
  doc.text(`Emitido em ${new Date().toLocaleString('pt-BR')}`, 14, 28);
  let y = 42;
  const sectionTitle = (title: string) => {
    if (y > 265) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(57, 51, 58);
    doc.text(title, 14, y); y += 2;
  };
  const table = (head: string[], body: string[][]) => {
    autoTable(doc, {
      startY: y + 1, margin: { left: 14, right: 14 },
      styles: { fontSize: 7.5, cellPadding: 2, overflow: 'linebreak', textColor: [57, 51, 58] },
      headStyles: { fillColor: [247, 232, 238], textColor: [57, 51, 58], fontStyle: 'bold' },
      head: [head], body: body.length ? body : [['Nenhum registro encontrado.', ...head.slice(1).map(() => '')]],
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  };
  sectionTitle('1. Identificação e contatos');
  table(['Campo', 'Informação'], [
    ['Nome completo', value(p.full_name)], ['Nascimento', value(p.birth_date)], ['Sexo', value(p.sex)],
    ['CPF', value(p.cpf_masked)], ['Telefone', value(p.phone)], ['Endereço', value(p.address)],
    ['Cidade / UF', value(p.city_state)], ['Contato de emergência', value(p.emergency_contact)],
    ['Telefone de emergência', value(p.emergency_phone)], ['Responsável médico', value(p.physician_name)],
    ['Telefone médico', value(p.physician_phone)],
  ]);
  sectionTitle('2. Histórico e perfil clínico');
  table(['Informação', 'Dados registrados'], [
    ['Tipo sanguíneo', value(p.blood_type)], ['Alergias', value(p.allergies)],
    ['Diagnósticos', value(p.diagnoses)], ['Comorbidades', value(p.comorbidities)],
    ['Cirurgias', value(p.surgeries)], ['Internações', value(p.hospitalizations)],
    ['Medicamentos e horários', value(p.medications)], ['Mobilidade', value(p.mobility)],
    ['Dependência funcional', value(p.functional_dependency)], ['Risco de queda', value(p.fall_risk)],
    ['Alimentação / dieta', value(p.diet)], ['Deglutição', value(p.swallowing)],
    ['Pele / feridas', value(p.skin_wounds)], ['Dispositivos assistivos', value(p.assistive_devices)],
    ['Cuidados especiais', value(p.special_care)], ['Objetivos de cuidado', value(p.care_goals)],
    ['Informações clínicas adicionais', value(p.clinical_notes)], ['Plano de cuidados e rotina', value(p.care_plan)],
  ]);
  sectionTitle(`3. Evoluções e registros (${input.careRecords.length})`);
  table(['Data/Hora', 'Profissional', 'Tipo', 'Registro'], input.careRecords.map(r => [date(r.created_at), value(r.professional_name), recordTypeLabel(r.record_type), `${r.title}: ${r.content}`]));
  sectionTitle(`4. Sinais vitais (${input.vitalSigns.length})`);
  table(['Data/Hora', 'Profissional', 'PA', 'FC', 'Temp.', 'SpO₂', 'FR', 'Glicemia', 'Observações'], input.vitalSigns.map(v => [date(v.created_at), value(v.professional_name), value(v.blood_pressure), v.heart_rate != null ? `${v.heart_rate} bpm` : '—', v.temperature != null ? `${v.temperature} °C` : '—', v.oxygen_saturation != null ? `${v.oxygen_saturation}%` : '—', v.respiratory_rate != null ? `${v.respiratory_rate} irpm` : '—', v.capillary_glucose != null ? `${v.capillary_glucose} mg/dL` : '—', value(v.notes)]));
  sectionTitle(`5. Plantões e frequência (${input.shifts.length})`);
  table(['Período', 'Profissional', 'Entrada', 'Saída', 'Status', 'Observações'], input.shifts.map(s => [`${date(s.start_at)} / ${date(s.end_at)}`, value(s.replacement_name || s.professional_name), date(s.check_in_at), date(s.check_out_at), shiftStatusLabel(s.status), value(s.final_notes || s.notes)]));
  sectionTitle(`6. Ocorrências (${input.incidents.length})`);
  table(['Data/Hora', 'Gravidade', 'Descrição', 'Conduta', 'Status'], input.incidents.map(i => [date(i.created_at), i.severity, `${i.title}: ${i.description}`, value(i.action_taken || i.resolution_notes), i.status]));
  sectionTitle(`7. Passagens de plantão (${input.handovers.length})`);
  table(['Data/Hora', 'Profissional', 'Resumo', 'Pendências', 'Alertas'], input.handovers.map(h => [date(h.created_at), value(h.from_professional_name), h.summary, value(h.pending_tasks), value(h.medication_alerts)]));
  sectionTitle(`8. Documentos vinculados (${input.documents.length})`);
  table(['Data', 'Documento', 'Categoria', 'Descrição'], input.documents.map(d => [date(d.created_at), d.title, d.category, value(d.description)]));
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(137, 129, 138);
    doc.text('Documento confidencial — acesso restrito conforme permissões da S&L Acolher', 14, 289);
    doc.text(`Página ${page} de ${pages}`, 196, 289, { align: 'right' });
  }
  return doc.output('blob');
}
