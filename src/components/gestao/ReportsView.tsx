import React, { useEffect, useState } from 'react';
import { FileDown, Filter } from 'lucide-react';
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
          {includeAttendance && (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#EFE4E9] font-display text-sm font-semibold text-[#39333A]">
                Plantões e Check-in / Check-out ({report.shifts.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#EFE4E9] text-[#89818A]">
                      <th className="py-2.5 px-4">Paciente</th>
                      <th className="py-2.5 px-4">Profissional</th>
                      <th className="py-2.5 px-4">Previsão</th>
                      <th className="py-2.5 px-4">Entrada / Saída</th>
                      <th className="py-2.5 px-4">Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE4E9]">
                    {report.shifts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-[#89818A]">
                          Sem plantões no filtro selecionado.
                        </td>
                      </tr>
                    ) : (
                      report.shifts.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2.5 px-4 font-medium">{s.patient_name}</td>
                          <td className="py-2.5 px-4">{s.professional_name || 'Sem cobertura'}</td>
                          <td className="py-2.5 px-4 tabular-nums">
                            {formatDateTimeBr(s.start_at)}
                          </td>
                          <td className="py-2.5 px-4 tabular-nums">
                            {formatDateTimeBr(s.check_in_at)} → {formatDateTimeBr(s.check_out_at)}
                          </td>
                          <td className="py-2.5 px-4">{shiftStatusLabel(s.status)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {includeRecords && (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#EFE4E9] font-display text-sm font-semibold text-[#39333A]">
                Registros de Atendimento ({report.careRecords.length}) e Sinais Vitais ({report.vitalSigns.length})
              </div>
              <div className="divide-y divide-[#EFE4E9]">
                {report.careRecords.length === 0 && report.vitalSigns.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#89818A]">
                    Nenhum registro encontrado no filtro.
                  </div>
                ) : (
                  report.careRecords.map((r) => (
                    <div key={r.id} className="p-4 text-xs space-y-1">
                      <div className="text-[#89818A] tabular-nums">
                        <strong className="text-[#39333A]">{r.patient_name}</strong> ·{' '}
                        {recordTypeLabel(r.record_type)} · {r.professional_name} ·{' '}
                        {formatDateTimeBr(r.created_at)}
                      </div>
                      <div className="font-semibold text-[#39333A]">{r.title}</div>
                      <p className="text-[#39333A]/90">{r.content}</p>
                    </div>
                  ))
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
