import React, { useEffect, useState } from 'react';
import { ChevronDown, RefreshCw, Search } from 'lucide-react';
import { apiFetch, formatDateTimeBr, recordTypeLabel } from '../../lib/api.ts';
import type { CareRecord, Handover, Shift, VitalSign } from '../../types.ts';

type PatientGroup<T> = { patientId: string; patientName: string; items: T[] };
function groupByPatient<T extends { patient_id: string; patient_name: string }>(items: T[]): PatientGroup<T>[] {
  const groups = new Map<string, PatientGroup<T>>();
  for (const item of items) {
    const key = item.patient_id || item.patient_name;
    const group = groups.get(key) || { patientId: key, patientName: item.patient_name || 'Paciente não identificado', items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a,b) => a.patientName.localeCompare(b.patientName, 'pt-BR'));
}

export const CareRecordsManagerView: React.FC<{ initialTab?: 'evolucoes' | 'pendentes' }> = ({ initialTab = 'evolucoes' }) => {
  const [tab, setTab] = useState<'evolucoes' | 'pendentes' | 'sinais' | 'passagens'>(initialTab);
  const [records, setRecords] = useState<CareRecord[]>([]);
  const [vitals, setVitals] = useState<VitalSign[]>([]);
  const [handovers, setHandovers] = useState<Handover[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchPatient, setSearchPatient] = useState('');
  const [expandedPatientId, setExpandedPatientId] = useState<string | null>(null);

  const matchesPatient = (name: string) => name.toLocaleLowerCase('pt-BR').includes(searchPatient.trim().toLocaleLowerCase('pt-BR'));
  const togglePatient = (patientId: string) => setExpandedPatientId(current => current === patientId ? null : patientId);

  const load = async () => {
    setLoading(true);
    try {
      const [recRes, vitRes, hndRes, shiftRes] = await Promise.all([
        apiFetch<{ records: CareRecord[] }>('/api/care-records'),
        apiFetch<{ vitals: VitalSign[] }>('/api/vital-signs'),
        apiFetch<{ handovers: Handover[] }>('/api/handovers'),
        apiFetch<{ shifts: Shift[] }>('/api/shifts'),
      ]);
      setRecords(recRes.records);
      setVitals(vitRes.vitals);
      setHandovers(hndRes.handovers);
      setShifts(shiftRes.shifts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const completedShifts = shifts.filter((shift) => shift.status === 'concluido' && new Date(shift.end_at).getTime() >= cutoff && shift.is_demo !== 1 && (shift as Shift & { is_demo?: boolean }).is_demo !== true);
  const pendingEvolutionShifts = completedShifts.filter((shift) => !records.some((record) => record.shift_id === shift.id && record.record_type === 'evolucao' && (record.is_finalized === 1 || (record.is_finalized as unknown) === true)));
  const pendingEvolutionGroups = groupByPatient(pendingEvolutionShifts.map((shift) => ({ ...shift, patient_name: shift.patient_name || 'Paciente não identificado' }))).filter((group) => matchesPatient(group.patientName));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Registros de Atendimento
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Acompanhe evoluções, sinais vitais e passagens de plantão. Registros finalizados são disponibilizados automaticamente à família.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="flex items-center gap-2 rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2 text-xs font-medium text-[#39333A] cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      <div className="flex gap-1 p-1 bg-white border border-[#EFE4E9] rounded-xl w-fit">
        {(
          [
            ['evolucoes', `Evoluções (${records.length})`],
            ['pendentes', `Pendentes (${pendingEvolutionShifts.length})`],
            ['sinais', `Sinais vitais (${vitals.length})`],
            ['passagens', `Passagens de plantão (${handovers.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              tab === key ? 'bg-[#F7E8EE] text-[#39333A]' : 'text-[#89818A] hover:text-[#39333A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>


      <div className="relative w-full sm:max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#A397A0]" />
        <input
          type="search"
          value={searchPatient}
          onChange={(event) => setSearchPatient(event.target.value)}
          placeholder="Pesquisar pelo nome do paciente..."
          aria-label="Pesquisar pelo nome do paciente"
          className="w-full rounded-xl border border-[#EFE4E9] bg-white py-2.5 pl-9 pr-3 text-sm text-[#39333A] outline-none focus:border-[#D8A8BA]"
        />
      </div>

      {tab === 'evolucoes' && (
        <div className="space-y-4">
          {records.length === 0 ? <div className="rounded-2xl border border-[#EFE4E9] bg-white p-10 text-center text-sm text-[#89818A]">Nenhuma evolução registrada.</div> :
            groupByPatient(records).filter((group) => matchesPatient(group.patientName)).map((group) => (
              <section key={group.patientId} className="overflow-hidden rounded-2xl border border-[#EFE4E9] bg-white">
                <button type="button" onClick={() => togglePatient(group.patientId)} aria-expanded={expandedPatientId === group.patientId} className="flex w-full items-center justify-between gap-3 bg-[#FDF8FA] px-4 py-3 text-left hover:bg-[#FAF0F4] cursor-pointer">
                  <div><h2 className="font-semibold text-sm text-[#39333A]">{group.patientName}</h2><p className="text-xs text-[#89818A]">{group.items.length} registro(s) de evolução · {expandedPatientId === group.patientId ? 'Clique para recolher' : 'Clique para visualizar'}</p></div>
                  <div className="flex items-center gap-3"><span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#765766]">{group.items.length}</span><ChevronDown className={`w-4 h-4 text-[#765766] transition-transform ${expandedPatientId === group.patientId ? 'rotate-180' : ''}`} /></div>
                </button>
                {expandedPatientId === group.patientId && <div className="divide-y divide-[#F0E7EB]">
                  {[...group.items].sort((a,b)=>b.created_at.localeCompare(a.created_at)).map((rec) => (
                    <article key={rec.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#F7E8EE] px-2.5 py-1 text-[10px] font-semibold text-[#765766]">{recordTypeLabel(rec.record_type)}</span>{rec.parent_record_id && <span className="text-[10px] text-[#89818A]">Retificação vinculada</span>}</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-[#EFE4E9] bg-[#FCFAFB] p-3 text-xs"><div><span className="block text-[10px] font-semibold uppercase tracking-wide text-[#9A8D96]">Paciente</span><span className="font-semibold text-[#39333A]">{rec.patient_name || group.patientName || "Paciente não identificado"}</span></div><div><span className="block text-[10px] font-semibold uppercase tracking-wide text-[#9A8D96]">Profissional responsável</span><span className="font-semibold text-[#39333A]">{rec.professional_name || "Profissional não identificado"}</span></div><div className="sm:col-span-2 text-[#89818A]">Registrado em {formatDateTimeBr(rec.created_at)}</div></div>
                        <h3 className="text-sm font-semibold text-[#39333A]">{rec.title || 'Evolução do atendimento'}</h3>
                        <p className="text-sm leading-relaxed text-[#514951] whitespace-pre-wrap break-words">{rec.content}</p>
                        {(rec.feeding_status || rec.hydration_ml || rec.elimination_notes) && <div className="rounded-lg bg-[#FBF8FA] p-3 text-xs text-[#6F6670] space-y-1">{rec.feeding_status && <p>Alimentação: {rec.feeding_status}</p>}{rec.hydration_ml && <p>Hidratação: {rec.hydration_ml} ml</p>}{rec.elimination_notes && <p>Eliminações: {rec.elimination_notes}</p>}</div>}
                      </div>
                      <span className="shrink-0 rounded-xl bg-[#DCEFE5] px-3 py-2 text-xs font-medium text-[#1F5B3F]">Acesso automático após finalização</span>
                    </article>
                  ))}
                </div>}
              </section>
            ))}
        </div>
      )}

      {tab === 'pendentes' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#F8E1E5] bg-[#FDF5F7] px-4 py-3 text-sm text-[#765766]">Plantões concluídos nos últimos 7 dias que ainda não possuem uma evolução finalizada vinculada.</div>
          {pendingEvolutionShifts.length === 0 ? <div className="rounded-2xl border border-[#EFE4E9] bg-white p-10 text-center text-sm text-[#89818A]">Nenhum plantão pendente de evolução.</div> : pendingEvolutionGroups.map((group) => (
            <section key={group.patientId} className="overflow-hidden rounded-2xl border border-[#EFE4E9] bg-white">
              <div className="bg-[#FDF8FA] px-4 py-3"><h2 className="font-semibold text-sm text-[#39333A]">{group.patientName}</h2><p className="text-xs text-[#89818A]">{group.items.length} plantão(ões) aguardando evolução</p></div>
              <div className="divide-y divide-[#F0E7EB]">{[...group.items].sort((a,b)=>b.end_at.localeCompare(a.end_at)).map((shift) => <article key={shift.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"><div><p className="text-sm font-semibold text-[#39333A]">{formatDateTimeBr(shift.start_at)} – {formatDateTimeBr(shift.end_at)}</p><p className="mt-1 text-xs text-[#89818A]">Profissional: {shift.replacement_name || shift.professional_name || 'Não identificado'}</p></div><span className="rounded-xl bg-[#F8E1E5] px-3 py-2 text-xs font-semibold text-[#8C2D41]">Evolução não finalizada</span></article>)}</div>
            </section>
          ))}
        </div>
      )}

      {tab === 'sinais' && (
        <div className="space-y-4">
          {vitals.length === 0 ? <div className="rounded-2xl border border-[#EFE4E9] bg-white p-10 text-center text-sm text-[#89818A]">Nenhum sinal vital registrado.</div> :
            groupByPatient(vitals).filter((group) => matchesPatient(group.patientName)).map((group) => (
              <section key={group.patientId} className="overflow-hidden rounded-2xl border border-[#EFE4E9] bg-white">
                <button type="button" onClick={() => togglePatient(group.patientId)} aria-expanded={expandedPatientId === group.patientId} className="flex w-full items-center justify-between gap-3 bg-[#FDF8FA] px-4 py-3 text-left hover:bg-[#FAF0F4] cursor-pointer"><div><h2 className="font-semibold text-sm text-[#39333A]">{group.patientName}</h2><p className="text-xs text-[#89818A]">{group.items.length} aferição(ões) · {expandedPatientId === group.patientId ? 'Clique para recolher' : 'Clique para visualizar'}</p></div><div className="flex items-center gap-3"><span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#765766]">{group.items.length}</span><ChevronDown className={`w-4 h-4 text-[#765766] transition-transform ${expandedPatientId === group.patientId ? 'rotate-180' : ''}`} /></div></button>
                {expandedPatientId === group.patientId && <div className="divide-y divide-[#F0E7EB]">
                  {[...group.items].sort((a,b)=>b.created_at.localeCompare(a.created_at)).map((v) => (
                    <article key={v.id} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"><p className="text-xs text-[#89818A]">{v.professional_name} · {formatDateTimeBr(v.created_at)}</p><span className="shrink-0 rounded-xl bg-[#DCEFE5] px-3 py-2 text-xs font-medium text-[#1F5B3F]">Acesso automático após finalização</span></div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{[['Pressão arterial',v.blood_pressure],['Frequência cardíaca',v.heart_rate != null ? `${v.heart_rate} bpm` : null],['Temperatura',v.temperature != null ? `${v.temperature} °C` : null],['Saturação',v.oxygen_saturation != null ? `${v.oxygen_saturation}%` : null],['Frequência respiratória',v.respiratory_rate != null ? `${v.respiratory_rate} irpm` : null],['Glicemia',v.capillary_glucose != null ? `${v.capillary_glucose} mg/dL` : null]].filter(([,value])=>value != null && value !== '').map(([label,value])=><div key={label} className="rounded-xl border border-[#EEF0F3] bg-[#FCFCFE] p-3"><p className="text-[10px] text-[#89818A]">{label}</p><p className="text-sm font-semibold text-[#39333A]">{value}</p></div>)}</div>
                      {v.notes && <p className="text-sm text-[#6F6670]">{v.notes}</p>}
                    </article>
                  ))}
                </div>}
              </section>
            ))}
        </div>
      )}

      {tab === 'passagens' && (
        <div className="space-y-4">
          {handovers.length === 0 ? <div className="rounded-2xl border border-[#EFE4E9] bg-white p-10 text-center text-sm text-[#89818A]">Nenhuma passagem de plantão registrada.</div> :
            groupByPatient(handovers).filter((group) => matchesPatient(group.patientName)).map((group) => (
              <section key={group.patientId} className="overflow-hidden rounded-2xl border border-[#EFE4E9] bg-white">
                <button type="button" onClick={() => togglePatient(group.patientId)} aria-expanded={expandedPatientId === group.patientId} className="flex w-full items-center justify-between gap-3 bg-[#FDF8FA] px-4 py-3 text-left hover:bg-[#FAF0F4] cursor-pointer"><div><h2 className="font-semibold text-sm text-[#39333A]">{group.patientName}</h2><p className="text-xs text-[#89818A]">{group.items.length} passagem(ns) de plantão · {expandedPatientId === group.patientId ? 'Clique para recolher' : 'Clique para visualizar'}</p></div><div className="flex items-center gap-3"><span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#765766]">{group.items.length}</span><ChevronDown className={`w-4 h-4 text-[#765766] transition-transform ${expandedPatientId === group.patientId ? 'rotate-180' : ''}`} /></div></button>
                {expandedPatientId === group.patientId && <div className="divide-y divide-[#F0E7EB]">{[...group.items].sort((a,b)=>b.created_at.localeCompare(a.created_at)).map((h)=><article key={h.id} className="p-4 sm:p-5 space-y-2"><p className="text-xs text-[#89818A]">Passagem realizada por <strong className="text-[#39333A]">{h.from_professional_name}</strong> · {formatDateTimeBr(h.created_at)}</p><p className="text-sm leading-relaxed text-[#514951] whitespace-pre-wrap break-words">{h.summary}</p>{h.pending_tasks && <div className="rounded-lg bg-[#FBF8FA] p-3 text-xs text-[#6F6670]"><strong>Pendências:</strong> {h.pending_tasks}</div>}{h.medication_alerts && <div className="rounded-lg bg-[#FFF6F4] p-3 text-xs text-[#8C2D41]"><strong>Alertas:</strong> {h.medication_alerts}</div>}</article>)}</div>}
              </section>
            ))}
        </div>
      )}
    </div>
  );
};
