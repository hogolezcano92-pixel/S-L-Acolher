import React, { useEffect, useState } from 'react';
import { Clock, MapPin, RefreshCw } from 'lucide-react';
import { apiFetch, formatDateTimeBr, shiftStatusLabel } from '../../lib/api.ts';
import type { Shift } from '../../types.ts';

export const AttendanceMonitorView: React.FC<{ initialFilter?: 'todos' | 'pendentes' }> = ({ initialFilter = 'todos' }) => {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [filter, setFilter] = useState<
    'todos' | 'em_andamento' | 'pendentes' | 'atrasos' | 'faltas'
  >(initialFilter);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ shifts: Shift[] }>('/api/shifts');
      setShifts(res.shifts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const nowMs = Date.now();
  const filtered = shifts.filter((s) => {
    if (s.status === 'cancelado') return false;
    if (filter === 'em_andamento' && !Boolean(s.check_in_at && !s.check_out_at)) return false;
    if (filter === 'pendentes') {
      const pendingIn = (s.status === 'agendado' || s.status === 'substituido') && Boolean(s.professional_id || s.replacement_professional_id) && new Date(s.start_at).getTime() <= nowMs && !s.check_in_at;
      const pendingOut = Boolean(s.check_in_at && !s.check_out_at) && new Date(s.end_at).getTime() <= nowMs;
      if (!pendingIn && !pendingOut) return false;
    }
    if (filter === 'atrasos' && (s.delay_minutes ?? 0) <= 15) return false;
    if (filter === 'faltas' && s.status !== 'falta') return false;
    const query = searchTerm.trim().toLocaleLowerCase('pt-BR');
    if (query && ![s.patient_name, s.professional_name, s.replacement_name].some((value) => (value || '').toLocaleLowerCase('pt-BR').includes(query))) return false;
    const shiftDate = new Date(s.start_at);
    const day = [shiftDate.getFullYear(), String(shiftDate.getMonth()+1).padStart(2,'0'), String(shiftDate.getDate()).padStart(2,'0')].join('-');
    if (startDate && day < startDate) return false;
    if (endDate && day > endDate) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Check-in / Check-out
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Monitoramento pontual de entrada, saída, atrasos, ausências e check-outs pendentes.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="flex items-center gap-2 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3.5 py-2 text-xs font-medium text-[#39333A] cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      <div className="flex flex-wrap gap-1 p-1 bg-white border border-[#EFE4E9] rounded-xl w-fit">
        {(
          [
            ['todos', 'Todos'],
            ['em_andamento', 'Em andamento'],
            ['pendentes', 'Check-in / out pendentes'],
            ['atrasos', 'Atrasos (>15 min)'],
            ['faltas', 'Ausências'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              filter === key
                ? 'bg-[#F7E8EE] text-[#39333A]'
                : 'text-[#89818A] hover:text-[#39333A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input type="search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Pesquisar paciente ou profissional..." aria-label="Pesquisar paciente ou profissional" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none" />
        <label className="text-xs text-[#89818A]">De<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 block w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2 text-sm text-[#39333A]" /></label>
        <label className="text-xs text-[#89818A]">Até<input type="date" min={startDate || undefined} value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 block w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2 text-sm text-[#39333A]" /></label>
      </div>

      <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#89818A]">
            Nenhum registro de frequência encontrado para este filtro.
          </div>
        ) : (
          <div className="divide-y divide-[#EFE4E9]">
            {filtered.map((s) => (
              <div key={s.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#39333A]">
                      {s.replacement_name || s.professional_name || 'Sem cobertura'}
                    </span>
                    <span className="text-xs text-[#89818A]">· Paciente: {s.patient_name}</span>
                  </div>
                  <div className="text-xs text-[#89818A] tabular-nums flex flex-wrap items-center gap-3">
                    <span>Previsto: {formatDateTimeBr(s.start_at)} até {formatDateTimeBr(s.end_at)}</span>
                    <span>Entrada real: {formatDateTimeBr(s.check_in_at)}</span>
                    <span>Saída real: {formatDateTimeBr(s.check_out_at)}</span>
                  </div>
                  {(s.check_in_address || s.check_in_location_note || s.check_in_lat != null) && (
                    <div className="text-xs text-[#89818A] flex items-start gap-1.5 pt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-[#D98BA7] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-[#39333A]">Endereço de entrada:</strong>{' '}
                        {s.check_in_address || s.check_in_location_note || 'Endereço não informado'}
                        {s.check_in_lat != null && s.check_in_lng != null
                          ? ` · GPS: ${s.check_in_lat.toFixed(5)}, ${s.check_in_lng.toFixed(5)}`
                          : ''}
                      </span>
                    </div>
                  )}
                  {(s.check_out_address || s.check_out_location_note || s.check_out_lat != null) && (
                    <div className="text-xs text-[#89818A] flex items-start gap-1.5 pt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-[#89818A] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-[#39333A]">Endereço de saída:</strong>{' '}
                        {s.check_out_address || s.check_out_location_note || 'Endereço não informado'}
                        {s.check_out_lat != null && s.check_out_lng != null
                          ? ` · GPS: ${s.check_out_lat.toFixed(5)}, ${s.check_out_lng.toFixed(5)}`
                          : ''}
                      </span>
                    </div>
                  )}
                  {s.final_notes && (
                    <p className="text-xs text-[#39333A] bg-[#FDF8FA] rounded-lg px-3 py-2 mt-2">
                      Observações finais: {s.final_notes}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-4 shrink-0 text-xs">
                  {(s.delay_minutes ?? 0) > 0 && (
                    <div className="flex items-center gap-1 text-[#8C2D41] tabular-nums font-medium">
                      <Clock className="w-3.5 h-3.5" />
                      +{s.delay_minutes} min
                    </div>
                  )}
                  <span
                    className={`font-semibold ${
                      s.status === 'em_andamento' || s.status === 'concluido'
                        ? 'text-[#1F5B3F]'
                        : s.status === 'falta' || s.status === 'descoberto'
                          ? 'text-[#8C2D41]'
                          : 'text-[#89818A]'
                    }`}
                  >
                    {shiftStatusLabel(s.status)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
