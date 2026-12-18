import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CalendarCheck, Clock3, FileDown, Filter, UserX } from 'lucide-react';
import {
  apiFetch,
  formatDateTimeBr,
  recordTypeLabel,
  shiftStatusLabel,
} from '../../lib/api.ts';
import { exportOperationalReportPdf } from '../../lib/pdfReport.ts';
import type {
  CareRecord,
  Incident,
  Patient,
  Professional,
  Shift,
  VitalSign,
} from '../../types.ts';

interface ReportPayload {
  shifts: Shift[];
  careRecords: CareRecord[];
  incidents: Incident[];
  vitalSigns: VitalSign[];
}

export const ReportsView: React.FC = () => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [patientId, setPatientId] = useState('');
  const [professionalId, setProfessionalId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [includeAttendance, setIncludeAttendance] = useState(true);
  const [includeRecords, setIncludeRecords] = useState(true);
  const [includeIncidents, setIncludeIncidents] = useState(true);

  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(false);

  const loadFiltersAndReport = async () => {
    const [patRes, profRes] = await Promise.all([
      apiFetch<{ patients: Patient[] }>('/api/patients'),
      apiFetch<{ professionals: Professional[] }>('/api/professionals'),
    ]);
    setPatients(patRes.patients);
    setProfessionals(profRes.professionals);
    await fetchReport();
  };

  const fetchReport = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (patientId) params.set('patientId', patientId);
      if (professionalId) params.set('professionalId', professionalId);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const data = await apiFetch<ReportPayload>(`/api/reports?${params.toString()}`);
      setReport(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFiltersAndReport();
  }, []);

  const visibleShifts = includeAttendance ? report?.shifts ?? [] : [];
  const visibleRecords = includeRecords ? report?.careRecords ?? [] : [];
  const visibleVitals = includeRecords ? report?.vitalSigns ?? [] : [];
  const visibleIncidents = includeIncidents ? report?.incidents ?? [] : [];
  const shiftTotal = visibleShifts.length;
  const completedShifts = visibleShifts.filter((shift) => shift.status === 'concluido').length;
  const uncoveredShifts = visibleShifts.filter((shift) => shift.status === 'descoberto').length;
  const missedShifts = visibleShifts.filter((shift) => shift.status === 'falta').length;
  const delayedShifts = visibleShifts.filter((shift) => (shift.delay_minutes ?? 0) > 0).length;
  const pendingCheckIns = visibleShifts.filter((shift) =>
    ['agendado', 'em_andamento'].includes(shift.status) && !shift.check_in_at
  ).length;
  const averageDelay = delayedShifts
    ? Math.round(visibleShifts.reduce((sum, shift) => sum + (shift.delay_minutes ?? 0), 0) / delayedShifts)
    : 0;
  const openIncidents = visibleIncidents.filter((incident) => incident.status !== 'resolvida').length;
  const criticalIncidents = visibleIncidents.filter((incident) => incident.severity === 'critica').length;

  const handleExportPdf = () => {
    if (!report) return;
    const patName = patients.find((p) => p.id === patientId)?.full_name || 'Todos os pacientes';
    const profName =
      professionals.find((pr) => pr.id === professionalId)?.full_name ||
      'Todos os profissionais';
    const period =
      startDate || endDate
        ? `${startDate || 'Início'} até ${endDate || 'Hoje'}`
        : 'Todo o período';

    exportOperationalReportPdf({
      title: 'Relatório Operacional S&L Acolher',
      filtersSummary: `${patName} · ${profName} · ${period}`,
      shifts: includeAttendance ? report.shifts : [],
      careRecords: includeRecords ? report.careRecords : [],
      vitalSigns: includeRecords ? report.vitalSigns : [],
      incidents: includeIncidents ? report.incidents : [],
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Relatórios Operacionais
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Filtre por paciente, profissional, período, frequência e ocorrências com exportação em PDF.
          </p>
        </div>
        <button
          type="button"
          disabled={!report}
          onClick={handleExportPdf}
          className="flex items-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] disabled:opacity-50 text-white text-xs font-medium px-4 py-2.5 cursor-pointer self-start"
        >
          <FileDown className="w-4 h-4" />
          Exportar PDF
        </button>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-2xl border border-[#EFE4E9] p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#39333A] mb-1">Paciente</label>
            <select
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm"
            >
              <option value="">Todos os pacientes</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#39333A] mb-1">Profissional</label>
            <select
              value={professionalId}
              onChange={(e) => setProfessionalId(e.target.value)}
              className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm"
            >
              <option value="">Todos os profissionais</option>
              {professionals.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#39333A] mb-1">Data inicial</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#39333A] mb-1">Data final</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#EFE4E9]">
          <div className="flex flex-wrap gap-4 text-xs text-[#39333A]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAttendance}
                onChange={(e) => setIncludeAttendance(e.target.checked)}
                className="accent-[#D98BA7]"
              />
              <span>Plantões e Check-in/out</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRecords}
                onChange={(e) => setIncludeRecords(e.target.checked)}
                className="accent-[#D98BA7]"
              />
              <span>Registros e sinais vitais</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeIncidents}
                onChange={(e) => setIncludeIncidents(e.target.checked)}
                className="accent-[#D98BA7]"
              />
              <span>Ocorrências</span>
            </label>
          </div>
          <button
            type="button"
            onClick={fetchReport}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl border border-[#EFE4E9] bg-[#FDF8FA] hover:bg-[#F7E8EE] px-4 py-2 text-xs font-medium text-[#39333A] cursor-pointer self-start"
          >
            <Filter className="w-3.5 h-3.5 text-[#D98BA7]" />
            {loading ? 'Gerando...' : 'Aplicar filtros'}
          </button>
        </div>
      </div>

      {report && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#39333A]">Resumo do período</h2>
              <span className="text-[11px] text-[#89818A]">Indicadores dos filtros aplicados</span>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {includeAttendance && <>
                <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4">
                  <div className="flex items-center gap-2 text-xs text-[#89818A]"><CalendarCheck className="h-4 w-4 text-[#D98BA7]" /> Plantões concluídos</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-[#39333A]">{completedShifts}<span className="ml-1 text-xs font-medium text-[#89818A]">/ {shiftTotal}</span></div>
                </div>
                <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4">
                  <div className="flex items-center gap-2 text-xs text-[#89818A]"><UserX className="h-4 w-4 text-[#D98BA7]" /> Faltas / descobertos</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-[#39333A]">{missedShifts + uncoveredShifts}</div>
                  <div className="mt-1 text-[11px] text-[#89818A]">{missedShifts} falta(s) · {uncoveredShifts} sem cobertura</div>
                </div>
                <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4">
                  <div className="flex items-center gap-2 text-xs text-[#89818A]"><Clock3 className="h-4 w-4 text-[#D98BA7]" /> Atrasos registrados</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-[#39333A]">{delayedShifts}</div>
                  <div className="mt-1 text-[11px] text-[#89818A]">Média: {averageDelay} min · {pendingCheckIns} check-in(s) pendente(s)</div>
                </div>
              </>}
              {includeRecords && <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4">
                <div className="flex items-center gap-2 text-xs text-[#89818A]"><Activity className="h-4 w-4 text-[#D98BA7]" /> Registros e sinais vitais</div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-[#39333A]">{visibleRecords.length + visibleVitals.length}</div>
                <div className="mt-1 text-[11px] text-[#89818A]">{visibleRecords.length} evolução(ões) · {visibleVitals.length} aferição(ões)</div>
              </div>}
              {includeIncidents && <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4">
                <div className="flex items-center gap-2 text-xs text-[#89818A]"><AlertTriangle className="h-4 w-4 text-[#D98BA7]" /> Ocorrências em aberto</div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-[#39333A]">{openIncidents}</div>
                <div className="mt-1 text-[11px] text-[#89818A]">{criticalIncidents} crítica(s) · {visibleIncidents.length} no total</div>
              </div>}
            </div>
          </section>
          {includeAttendance && (
            <div className="rounded-xl border border-[#EFE4E9] bg-[#FDF8FA] px-4 py-3 text-xs text-[#6F6870]">
              <strong className="text-[#39333A]">Leitura dos indicadores:</strong> atrasos consideram somente plantões com minutos de atraso registrados; check-ins pendentes consideram plantões agendados ou em andamento sem entrada registrada. Plantões cancelados não entram no relatório.
            </div>
          )}
          {includeAttendance && (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#EFE4E9] font-display text-sm font-semibold text-[#39333A]">
                Plantões e Check-in / Check-out ({report.shifts.length})
              </div>
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left border-collapse text-xs">
                    <thead><tr className="border-b border-[#EFE4E9] text-[#89818A]"><th className="py-3 px-4">Paciente</th><th className="py-3 px-4">Profissional</th><th className="py-3 px-4">Previsão</th><th className="py-3 px-4">Entrada / Saída</th><th className="py-3 px-4">Situação</th></tr></thead>
                    <tbody className="divide-y divide-[#EFE4E9]">
                      {report.shifts.length === 0 ? <tr><td colSpan={5} className="p-6 text-center text-[#89818A]">Sem plantões no filtro selecionado.</td></tr> : report.shifts.map((s) => (
                        <tr key={s.id}><td className="py-3 px-4 font-semibold text-[#39333A]">{s.patient_name}</td><td className="py-3 px-4">{s.professional_name || 'Sem cobertura'}</td><td className="py-3 px-4 tabular-nums">{formatDateTimeBr(s.start_at)}</td><td className="py-3 px-4 tabular-nums">{s.check_in_at ? formatDateTimeBr(s.check_in_at) : 'Aguardando'}{s.check_out_at ? ` → ${formatDateTimeBr(s.check_out_at)}` : ''}</td><td className="py-3 px-4">{shiftStatusLabel(s.status)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="md:hidden divide-y divide-[#EFE4E9]">
                  {report.shifts.length === 0 ? <p className="p-6 text-center text-sm text-[#89818A]">Sem plantões no filtro selecionado.</p> : report.shifts.map((s) => (
                    <article key={s.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] uppercase tracking-wide text-[#89818A]">Paciente</p><p className="font-semibold text-sm text-[#39333A] break-words">{s.patient_name}</p></div><span className="shrink-0 rounded-full bg-[#F7E8EE] px-2.5 py-1 text-[10px] font-semibold text-[#765766]">{shiftStatusLabel(s.status)}</span></div>
                      <div className="grid grid-cols-2 gap-3 text-xs"><div className="min-w-0"><p className="text-[#89818A] mb-0.5">Profissional</p><p className="font-medium text-[#39333A] break-words">{s.professional_name || 'Sem cobertura'}</p></div><div><p className="text-[#89818A] mb-0.5">Previsão</p><p className="font-medium text-[#39333A] tabular-nums">{formatDateTimeBr(s.start_at)}</p></div><div className="col-span-2"><p className="text-[#89818A] mb-0.5">Entrada / Saída</p><p className="font-medium text-[#39333A] tabular-nums">{s.check_in_at ? formatDateTimeBr(s.check_in_at) : 'Aguardando entrada'}{s.check_out_at ? ` → ${formatDateTimeBr(s.check_out_at)}` : ''}</p></div></div>
                    </article>
                  ))}
                </div>
              </>
            </div>
          )}

          {includeRecords && (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#EFE4E9] font-display text-sm font-semibold text-[#39333A]">
                Registros de Atendimento ({report.careRecords.length}) e Sinais Vitais ({report.vitalSigns.length})
              </div>
              <div className="p-4 sm:p-5 space-y-3">
                {report.careRecords.length === 0 && report.vitalSigns.length === 0 ? (
                  <div className="py-7 text-center text-sm text-[#89818A]">Nenhum registro encontrado no filtro.</div>
                ) : (
                  <>
                    {report.careRecords.map((record) => (
                      <article key={record.id} className="rounded-xl border border-[#F0E4EA] bg-[#FFFCFD] p-4 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-[#F7E8EE] px-2.5 py-1 text-[10px] font-semibold text-[#765766]">{recordTypeLabel(record.record_type)}</span>
                          {record.is_finalized === 1 && <span className="rounded-full bg-[#DCEFE5] px-2.5 py-1 text-[10px] font-semibold text-[#1F5B3F]">Finalizado</span>}
                          {record.released_to_family === 1 && <span className="rounded-full bg-[#F1F0F4] px-2.5 py-1 text-[10px] font-medium text-[#6E6670]">Visível à família</span>}
                        </div>
                        <div className="min-w-0"><p className="font-semibold text-sm text-[#39333A] break-words">{record.title || 'Registro de atendimento'}</p><p className="text-xs text-[#89818A] mt-1">{record.patient_name} · {record.professional_name} · {formatDateTimeBr(record.created_at)}</p></div>
                        <p className="text-sm leading-relaxed text-[#514951] whitespace-pre-wrap break-words">{record.content}</p>
                      </article>
                    ))}
                    {report.vitalSigns.map((vital) => (
                      <article key={vital.id} className="rounded-xl border border-[#E7EAF0] bg-[#FCFCFE] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#39333A]">Sinais vitais</span><span className="text-[11px] text-[#89818A] tabular-nums">{formatDateTimeBr(vital.created_at)}</span></div>
                        <p className="text-xs text-[#89818A]">{vital.patient_name} · {vital.professional_name}</p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {([['Pressão arterial', vital.blood_pressure], ['Frequência cardíaca', vital.heart_rate != null ? `${vital.heart_rate} bpm` : null], ['Temperatura', vital.temperature != null ? `${vital.temperature} °C` : null], ['Saturação', vital.oxygen_saturation != null ? `${vital.oxygen_saturation}%` : null], ['Frequência respiratória', vital.respiratory_rate != null ? `${vital.respiratory_rate} irpm` : null], ['Glicemia', vital.capillary_glucose != null ? `${vital.capillary_glucose} mg/dL` : null]] as const).filter(([,value]) => value != null && value !== '').map(([label,value]) => <div key={label} className="rounded-lg bg-white border border-[#EEF0F3] p-2"><p className="text-[10px] text-[#89818A]">{label}</p><p className="text-sm font-semibold text-[#39333A]">{value}</p></div>)}
                        </div>
                        {vital.notes && <p className="text-xs text-[#514951] leading-relaxed">{vital.notes}</p>}
                      </article>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}

          {includeIncidents && (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#EFE4E9] font-display text-sm font-semibold text-[#39333A]">
                Ocorrências ({report.incidents.length})
              </div>
              <div className="divide-y divide-[#EFE4E9]">
                {report.incidents.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#89818A]">
                    Nenhuma ocorrência encontrada no filtro.
                  </div>
                ) : (
                  report.incidents.map((inc) => (
                    <div key={inc.id} className="p-4 text-xs space-y-1">
                      <div className="text-[#89818A] tabular-nums">
                        <strong className="text-[#39333A]">{inc.patient_name}</strong> · Gravidade{' '}
                        {inc.severity} · {formatDateTimeBr(inc.created_at)}
                      </div>
                      <div className="font-semibold text-[#39333A]">{inc.title}</div>
                      <p className="text-[#39333A]/90">{inc.description}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
