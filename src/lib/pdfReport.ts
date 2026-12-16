import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CareRecord, Incident, Shift, VitalSign } from '../types.ts';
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
