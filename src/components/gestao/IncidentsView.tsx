import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Plus, X } from 'lucide-react';
import { apiFetch, formatDateTimeBr } from '../../lib/api.ts';
import type { Incident, Patient } from '../../types.ts';

export const IncidentsView: React.FC = () => {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [severity, setSeverity] = useState<'baixa' | 'media' | 'alta' | 'critica'>('media');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [actionTaken, setActionTaken] = useState('');

  const [resolving, setResolving] = useState<Incident | null>(null);
  const [resStatus, setResStatus] = useState<'aberta' | 'em_analise' | 'resolvida'>('resolvida');
  const [resNotes, setResNotes] = useState('');
  const [resRelease, setResRelease] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'aberta' | 'em_analise' | 'resolvida'>('todos');
  const [severityFilter, setSeverityFilter] = useState<'todas' | 'baixa' | 'media' | 'alta' | 'critica'>('todas');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [incRes, patRes] = await Promise.all([
        apiFetch<{ incidents: Incident[] }>('/api/incidents'),
        apiFetch<{ patients: Patient[] }>('/api/patients'),
      ]);
      setIncidents(incRes.incidents);
      setPatients(patRes.patients);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar ocorrências.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredIncidents = incidents.filter((incident) => {
    if (statusFilter !== 'todos' && incident.status !== statusFilter) return false;
    if (severityFilter !== 'todas' && incident.severity !== severityFilter) return false;
    const query = searchTerm.trim().toLocaleLowerCase('pt-BR');
    return !query || [incident.patient_name, incident.title, incident.description, incident.professional_name].some((value) => (value || '').toLocaleLowerCase('pt-BR').includes(query));
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          severity,
          title,
          description,
          actionTaken,
        }),
      });
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setActionTaken('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar ocorrência.');
    }
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolving) return;
    try {
      await apiFetch(`/api/incidents/${resolving.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: resStatus,
          resolutionNotes: resNotes,
          releasedToFamily: resRelease,
        }),
      });
      setResolving(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar ocorrência.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">Ocorrências</h1>
          <p className="text-sm text-[#89818A] mt-1">
            Registro, tratativa operacional e controle de disponibilização para os familiares.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setPatientId(patients[0]?.id || '');
            setCreateOpen(true);
          }}
          className="flex items-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-xs font-medium px-4 py-2.5 cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          Nova ocorrência
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input type="search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Pesquisar paciente, título ou descrição..." aria-label="Pesquisar ocorrências" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none" />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} aria-label="Filtrar por situação" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm text-[#39333A]"><option value="todos">Todas as situações</option><option value="aberta">Abertas</option><option value="em_analise">Em análise</option><option value="resolvida">Resolvidas</option></select>
        <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value as typeof severityFilter)} aria-label="Filtrar por gravidade" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm text-[#39333A]"><option value="todas">Todas as gravidades</option><option value="baixa">Baixa</option><option value="media">Média</option><option value="alta">Alta</option><option value="critica">Crítica</option></select>
      </div>

      <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
        {loading ? (
          <div className="p-8 text-sm text-[#89818A]">Carregando ocorrências...</div>
        ) : filteredIncidents.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#89818A]">
            Nenhuma ocorrência corresponde aos filtros selecionados.
          </div>
        ) : (
          filteredIncidents.map((inc) => (
            <div key={inc.id} className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#89818A] tabular-nums">
                  <strong className="text-[#39333A]">{inc.patient_name}</strong>
                  <span>·</span>
                  <span className="font-semibold text-[#8C2D41]">
                    Gravidade {inc.severity}
                  </span>
                  <span>·</span>
                  <span>{formatDateTimeBr(inc.created_at)}</span>
                  {inc.professional_name && (
                    <>
                      <span>·</span>
                      <span>Relatado por {inc.professional_name}</span>
                    </>
                  )}
                </div>
                <div className="text-base font-semibold text-[#39333A]">{inc.title}</div>
                <p className="text-sm text-[#39333A]/90">{inc.description}</p>
                {inc.action_taken && (
                  <p className="text-xs text-[#89818A]">Conduta imediata: {inc.action_taken}</p>
                )}
                {inc.resolution_notes && (
                  <p className="text-xs text-[#1F5B3F] bg-[#DCEFE5]/50 rounded-lg px-3 py-2 mt-1">
                    Tratativa da gestão: {inc.resolution_notes}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                    inc.status === 'resolvida'
                      ? 'bg-[#DCEFE5] text-[#1F5B3F]'
                      : 'bg-[#F8E1E5] text-[#8C2D41]'
                  }`}
                >
                  {inc.status === 'resolvida'
                    ? 'Resolvida'
                    : inc.status === 'em_analise'
                      ? 'Em análise'
                      : 'Aberta'}
                </span>
                <span className="text-xs text-[#89818A] flex items-center gap-1">
                  {inc.released_to_family ? (
                    <>
                      <Eye className="w-3.5 h-3.5 text-[#1F5B3F]" />
                      Visível à família
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      Interna
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setResolving(inc);
                    setResStatus(inc.status);
                    setResNotes(inc.resolution_notes || '');
                    setResRelease(Boolean(inc.released_to_family));
                  }}
                  className="rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3 py-1.5 text-xs font-medium text-[#39333A] cursor-pointer"
                >
                  Atualizar tratativa
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/40 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-[#39333A]">
                Registrar ocorrência
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-[#89818A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">Paciente *</label>
                  <select
                    required
                    value={patientId}
                    onChange={(e) => setPatientId(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm"
                  >
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">Gravidade *</label>
                  <select
                    value={severity}
                    onChange={(e) =>
                      setSeverity(e.target.value as 'baixa' | 'media' | 'alta' | 'critica')
                    }
                    className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm"
                  >
                    <option value="baixa">Baixa</option>
                    <option value="media">Média</option>
                    <option value="alta">Alta</option>
                    <option value="critica">Crítica</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Título *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Descrição *</label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Conduta tomada</label>
                <input
                  type="text"
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-[#EFE4E9]">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-[#EFE4E9] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  Salvar ocorrência
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resolving && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/40 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-md p-6">
            <h2 className="font-display text-base font-semibold text-[#39333A] mb-4 flex items-center gap-2">
              {resStatus === 'resolvida' ? (
                <CheckCircle2 className="w-4 h-4 text-[#1F5B3F]" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#D98BA7]" />
              )}
              Atualizar ocorrência
            </h2>
            <form onSubmit={handleResolve} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Status</label>
                <select
                  value={resStatus}
                  onChange={(e) =>
                    setResStatus(e.target.value as 'aberta' | 'em_analise' | 'resolvida')
                  }
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                >
                  <option value="aberta">Aberta</option>
                  <option value="em_analise">Em análise</option>
                  <option value="resolvida">Resolvida</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Parecer / resolução da gestão
                </label>
                <textarea
                  rows={3}
                  value={resNotes}
                  onChange={(e) => setResNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#39333A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={resRelease}
                  onChange={(e) => setResRelease(e.target.checked)}
                  className="accent-[#D98BA7] w-4 h-4"
                />
                <span>Disponibilizar ocorrência no Portal da Família</span>
              </label>
              <div className="flex justify-end gap-3 pt-3 border-t border-[#EFE4E9]">
                <button
                  type="button"
                  onClick={() => setResolving(null)}
                  className="rounded-xl border border-[#EFE4E9] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Salvar atualização
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
