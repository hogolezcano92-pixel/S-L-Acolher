import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { apiFetch, formatDateTimeBr, recordTypeLabel } from '../../lib/api.ts';
import type { CareRecord, Handover, VitalSign } from '../../types.ts';

export const CareRecordsManagerView: React.FC = () => {
  const [tab, setTab] = useState<'evolucoes' | 'sinais' | 'passagens'>('evolucoes');
  const [records, setRecords] = useState<CareRecord[]>([]);
  const [vitals, setVitals] = useState<VitalSign[]>([]);
  const [handovers, setHandovers] = useState<Handover[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [recRes, vitRes, hndRes] = await Promise.all([
        apiFetch<{ records: CareRecord[] }>('/api/care-records'),
        apiFetch<{ vitals: VitalSign[] }>('/api/vital-signs'),
        apiFetch<{ handovers: Handover[] }>('/api/handovers'),
      ]);
      setRecords(recRes.records);
      setVitals(vitRes.vitals);
      setHandovers(hndRes.handovers);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleRecordRelease = async (rec: CareRecord) => {
    await apiFetch(`/api/care-records/${rec.id}/release`, {
      method: 'PATCH',
      body: JSON.stringify({ releasedToFamily: !rec.released_to_family }),
    });
    await load();
  };

  const toggleVitalRelease = async (vs: VitalSign) => {
    await apiFetch(`/api/vital-signs/${vs.id}/release`, {
      method: 'PATCH',
      body: JSON.stringify({ releasedToFamily: !vs.released_to_family }),
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Registros de Atendimento
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Acompanhe evoluções, sinais vitais e passagens de plantão, controlando o que é liberado para a família.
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

      {tab === 'evolucoes' && (
        <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
          {records.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#89818A]">
              Nenhum registro de evolução encontrado.
            </div>
          ) : (
            records.map((rec) => (
              <div key={rec.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 flex-1">
                  <div className="text-xs text-[#89818A] tabular-nums">
                    <strong className="text-[#39333A]">{rec.patient_name}</strong> ·{' '}
                    {recordTypeLabel(rec.record_type)} · Por {rec.professional_name} ·{' '}
                    {formatDateTimeBr(rec.created_at)}
                    {rec.parent_record_id && ' · Retificação vinculada'}
                  </div>
                  <div className="text-sm font-semibold text-[#39333A]">{rec.title}</div>
                  <p className="text-sm text-[#39333A]/90 leading-relaxed">{rec.content}</p>
                  {(rec.feeding_status || rec.hydration_ml || rec.elimination_notes) && (
                    <div className="text-xs text-[#89818A] pt-1">
                      {rec.feeding_status && `Alimentação: ${rec.feeding_status} `}
                      {rec.hydration_ml ? `· Hidratação: ${rec.hydration_ml} ml ` : ''}
                      {rec.elimination_notes ? `· Eliminações: ${rec.elimination_notes}` : ''}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => toggleRecordRelease(rec)}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium shrink-0 cursor-pointer ${
                    rec.released_to_family
                      ? 'bg-[#DCEFE5] text-[#1F5B3F]'
                      : 'border border-[#EFE4E9] bg-white text-[#89818A]'
                  }`}
                >
                  {rec.released_to_family ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      Liberado à família
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      Restrito à equipe
                    </>
                  )}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'sinais' && (
        <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
          {vitals.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#89818A]">
              Nenhum sinal vital registrado.
            </div>
          ) : (
            vitals.map((v) => (
              <div key={v.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs text-[#89818A] tabular-nums">
                    <strong className="text-[#39333A]">{v.patient_name}</strong> ·{' '}
                    {v.professional_name} · {formatDateTimeBr(v.created_at)}
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs font-mono-tabular text-[#39333A]">
                    <span>PA: {v.blood_pressure || '—'}</span>
                    <span>FC: {v.heart_rate ? `${v.heart_rate} bpm` : '—'}</span>
                    <span>Temp: {v.temperature ? `${v.temperature} °C` : '—'}</span>
                    <span>SpO2: {v.oxygen_saturation ? `${v.oxygen_saturation}%` : '—'}</span>
                    <span>FR: {v.respiratory_rate ? `${v.respiratory_rate} irpm` : '—'}</span>
                    <span>Glicemia: {v.capillary_glucose ? `${v.capillary_glucose} mg/dL` : '—'}</span>
                  </div>
                  {v.notes && <p className="text-xs text-[#89818A]">{v.notes}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => toggleVitalRelease(v)}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium shrink-0 cursor-pointer ${
                    v.released_to_family
                      ? 'bg-[#DCEFE5] text-[#1F5B3F]'
                      : 'border border-[#EFE4E9] bg-white text-[#89818A]'
                  }`}
                >
                  {v.released_to_family ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      Liberado à família
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      Restrito à equipe
                    </>
                  )}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'passagens' && (
        <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
          {handovers.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#89818A]">
              Nenhuma passagem de plantão registrada.
            </div>
          ) : (
            handovers.map((h) => (
              <div key={h.id} className="p-5 space-y-1.5">
                <div className="text-xs text-[#89818A] tabular-nums">
                  <strong className="text-[#39333A]">{h.patient_name}</strong> · De{' '}
                  {h.from_professional_name} · {formatDateTimeBr(h.created_at)}
                </div>
                <p className="text-sm text-[#39333A]">{h.summary}</p>
                {h.pending_tasks && (
                  <p className="text-xs text-[#89818A]">Pendências: {h.pending_tasks}</p>
                )}
                {h.medication_alerts && (
                  <p className="text-xs text-[#8C2D41]">Alertas: {h.medication_alerts}</p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
