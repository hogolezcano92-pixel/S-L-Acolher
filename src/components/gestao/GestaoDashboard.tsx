import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  RefreshCw,
  Stethoscope,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiFetch, formatDateTimeBr, shiftStatusLabel } from '../../lib/api.ts';
import type { Incident, Shift } from '../../types.ts';

interface DashboardData {
  kpis: {
    activePatients: number;
    totalProfessionals: number;
    todayShifts: number;
    activeShiftsCount: number;
    uncoveredShifts: number;
    pendingCheckIns: number;
    pendingCheckOuts: number;
    pendingConfirmations: number;
    expiringProfessionalDocuments: number;
    shiftsMissingEvolution: number;
    openIncidents: number;
  };
  recentShifts: Shift[];
  openIncidentList: Incident[];
}

interface GestaoDashboardProps {
  onNavigate: (tab: string, filter?: 'todos' | 'pendentes') => void;
}

export const GestaoDashboard: React.FC<GestaoDashboardProps> = ({ onNavigate }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardData>('/api/dashboard/gestao');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar indicadores.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-[#EFE4E9] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl bg-[#F8E1E5] p-6 text-sm text-[#8C2D41] flex items-center justify-between">
        <span>{error || 'Não foi possível carregar o painel.'}</span>
        <button
          type="button"
          onClick={load}
          className="rounded-xl bg-white px-3 py-1.5 text-xs font-medium text-[#39333A] cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const kpiCards = [
    {
      label: 'Pacientes ativos',
      value: data.kpis.activePatients,
      icon: <Users className="w-4 h-4 text-[#D98BA7]" />,
      tab: 'patients',
      tone: 'neutral',
    },
    {
      label: 'Profissionais cadastrados',
      value: data.kpis.totalProfessionals,
      icon: <Stethoscope className="w-4 h-4 text-[#D98BA7]" />,
      tab: 'professionals',
      tone: 'neutral',
    },
    {
      label: 'Plantões do dia',
      value: data.kpis.todayShifts,
      icon: <CalendarClock className="w-4 h-4 text-[#D98BA7]" />,
      tab: 'shifts',
      tone: 'neutral',
    },
    {
      label: 'Profissionais em atendimento',
      value: data.kpis.activeShiftsCount,
      icon: <UserCheck className="w-4 h-4 text-[#1F5B3F]" />,
      tab: 'attendance',
      tone: data.kpis.activeShiftsCount > 0 ? 'positive' : 'neutral',
    },
    {
      label: 'Plantões sem cobertura',
      value: data.kpis.uncoveredShifts,
      icon: <AlertTriangle className="w-4 h-4 text-[#8C2D41]" />,
      tab: 'shifts',
      tone: data.kpis.uncoveredShifts > 0 ? 'alert' : 'neutral',
    },
    {
      label: 'Check-ins pendentes',
      value: data.kpis.pendingCheckIns,
      icon: <Clock className="w-4 h-4 text-[#8C2D41]" />,
      tab: 'attendance',
      filter: 'pendentes' as const,
      tone: data.kpis.pendingCheckIns > 0 ? 'alert' : 'neutral',
    },
    {
      label: 'Check-outs pendentes',
      value: data.kpis.pendingCheckOuts,
      icon: <Clock className="w-4 h-4 text-[#8C2D41]" />,
      tab: 'attendance',
      filter: 'pendentes' as const,
      tone: data.kpis.pendingCheckOuts > 0 ? 'alert' : 'neutral',
    },
    {
      label: 'Confirmações pendentes',
      value: data.kpis.pendingConfirmations,
      icon: <CalendarClock className="w-4 h-4 text-[#8C2D41]" />,
      tab: 'shifts',
      tone: data.kpis.pendingConfirmations > 0 ? 'alert' : 'neutral',
    },
    {
      label: 'Documentos vencendo',
      value: data.kpis.expiringProfessionalDocuments,
      icon: <AlertTriangle className="w-4 h-4 text-[#8C2D41]" />,
      tab: 'documents',
      tone: data.kpis.expiringProfessionalDocuments > 0 ? 'alert' : 'neutral',
    },
    {
      label: 'Evoluções pendentes',
      value: data.kpis.shiftsMissingEvolution,
      icon: <ClipboardCheck className="w-4 h-4 text-[#8C2D41]" />,
      tab: 'records',
      filter: 'pendentes' as const,
      tone: data.kpis.shiftsMissingEvolution > 0 ? 'alert' : 'neutral',
    },
    {
      label: 'Ocorrências abertas',
      value: data.kpis.openIncidents,
      icon: <AlertTriangle className="w-4 h-4 text-[#8C2D41]" />,
      tab: 'incidents',
      tone: data.kpis.openIncidents > 0 ? 'alert' : 'neutral',
    },
  ];

  const pendingItems = [
    { label: 'Plantões sem cobertura', count: data.kpis.uncoveredShifts, detail: 'Precisam de profissional responsável.', tab: 'shifts' },
    { label: 'Check-ins pendentes', count: data.kpis.pendingCheckIns, detail: 'Verifique entradas previstas sem confirmação.', tab: 'attendance', filter: 'pendentes' as const },
    { label: 'Check-outs pendentes', count: data.kpis.pendingCheckOuts, detail: 'Verifique atendimentos sem encerramento.', tab: 'attendance', filter: 'pendentes' as const },
    { label: 'Confirmações pendentes', count: data.kpis.pendingConfirmations, detail: 'Profissionais ainda não confirmaram os próximos plantões.', tab: 'shifts' },
    { label: 'Documentos vencendo', count: data.kpis.expiringProfessionalDocuments, detail: 'Documentos vencidos ou com vencimento nos próximos 30 dias.', tab: 'documents' },
    { label: 'Evoluções pendentes', count: data.kpis.shiftsMissingEvolution, detail: 'Plantões concluídos nos últimos 7 dias sem evolução finalizada.', tab: 'records', filter: 'pendentes' as const },
    { label: 'Ocorrências abertas', count: data.kpis.openIncidents, detail: 'Precisam de avaliação ou tratativa.', tab: 'incidents' },
  ].filter((item) => item.count > 0);
  const pendingCount = pendingItems.reduce((total, item) => total + item.count, 0);

  return (
    <div className="space-y-7">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] sm:text-[28px] font-semibold tracking-tight text-[#39333A]">
            Visão Geral da Operação
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Acompanhe plantões em andamento, cobertura de escala e ocorrências em tempo real.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={load}
            className="flex items-center gap-2 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3.5 py-2 text-xs font-medium text-[#39333A] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => onNavigate('shifts')}
            className="flex items-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] px-4 py-2 text-xs font-medium text-white cursor-pointer"
          >
            Gerenciar escalas
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {kpiCards.map((card) => {
          const surface =
            card.tone === 'alert'
              ? 'bg-[#F8E1E5]/55 border-[#F8E1E5]'
              : card.tone === 'positive'
                ? 'bg-[#DCEFE5]/55 border-[#DCEFE5]'
                : 'bg-white border-[#EFE4E9]';

          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.tab, 'filter' in card ? card.filter : undefined)}
              className={`group min-w-0 text-left rounded-[18px] sm:rounded-[20px] border p-3 sm:p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(80,45,60,0.08)] hover:border-[#E7C6D3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D98BA7]/40 cursor-pointer ${surface} shadow-[0_2px_10px_rgba(80,45,60,0.035)]`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 pr-1 text-[11px] sm:text-xs leading-snug font-medium text-[#89818A]">{card.label}</span>
                <span className="w-9 h-9 shrink-0 rounded-xl bg-white/75 border border-white flex items-center justify-center shadow-[0_2px_6px_rgba(80,45,60,0.04)]">{card.icon}</span>
              </div>
              <div className="mt-2 sm:mt-4 font-display text-[25px] sm:text-[32px] leading-none font-semibold tracking-tight text-[#39333A] tabular-nums">
                {card.value}
              </div>
            </button>
          );
        })}
      </div>

      <section className="rounded-2xl border border-[#EFE4E9] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFE4E9] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#39333A]">Pendências que exigem atenção</h2>
            <p className="text-xs text-[#89818A] mt-0.5">Acesso rápido aos pontos que precisam de acompanhamento.</p>
          </div>
          {pendingCount > 0 ? (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-[#F8E1E5] px-2.5 py-1 text-xs font-semibold text-[#8C2D41]">{pendingCount} {pendingCount === 1 ? 'pendência' : 'pendências'}</span>
          ) : (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-[#DCEFE5] px-2.5 py-1 text-xs font-semibold text-[#1F5B3F]">Tudo em dia</span>
          )}
        </div>
        {pendingItems.length === 0 ? (
          <div className="flex min-h-[104px] flex-col items-center justify-center gap-2 px-5 py-6 text-center sm:flex-row sm:gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DCEFE5] text-[#1F5B3F]"><CheckCircle2 className="h-5 w-5" /></span>
            <div><p className="text-sm font-semibold text-[#1F5B3F]">Tudo em dia</p><p className="mt-0.5 text-xs text-[#89818A]">Nenhuma pendência operacional identificada pelos indicadores atuais.</p></div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EFE4E9]">
            {pendingItems.map((item) => (
              <button key={item.label} type="button" onClick={() => onNavigate(item.tab, item.filter)} className="p-4 text-left hover:bg-[#FDF8FA] transition-colors cursor-pointer">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#39333A]">{item.label}</span>
                  <span className="text-lg font-bold tabular-nums text-[#8C2D41]">{item.count}</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#89818A]">{item.detail}</p>
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#C87493]">Acompanhar <ArrowRight className="h-3 w-3" /></span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Split Lower Section */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent & Active Shifts */}
        <div className="xl:col-span-2 bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EFE4E9] flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#39333A]">
                Plantões e Check-in / Check-out
              </h2>
              <p className="text-xs text-[#89818A] mt-0.5">
                Últimas movimentações registradas na operação
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-medium text-[#D98BA7] hover:text-[#C87493] cursor-pointer"
            >
              Ver monitoramento completo
            </button>
          </div>

          {data.recentShifts.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#39333A]">
                Nenhum plantão cadastrado ainda
              </p>
              <p className="text-xs text-[#89818A] mt-1">
                Cadastre pacientes e profissionais ou carregue o ambiente de demonstração em Configurações.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('shifts')}
                className="mt-4 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-xs font-medium px-4 py-2 cursor-pointer"
              >
                Criar primeiro plantão
              </button>
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[760px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EFE4E9] text-[11px] font-medium text-[#89818A]">
                      <th className="py-3 px-5">Paciente</th>
                      <th className="py-3 px-4">Profissional</th>
                      <th className="py-3 px-4">Previsão</th>
                      <th className="py-3 px-4">Entrada / Saída</th>
                      <th className="py-3 px-5 text-right">Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE4E9] text-sm">
                    {data.recentShifts.map((s) => (
                      <tr key={s.id} className="hover:bg-[#FDF8FA]/70">
                        <td className="py-3 px-5 font-medium text-[#39333A]">{s.patient_name}{s.is_demo === 1 && <span className="ml-2 text-[11px] text-[#89818A]">· Demo</span>}</td>
                        <td className="py-3 px-4 text-xs text-[#39333A]">{s.professional_name || <span className="text-[#8C2D41] font-medium">Sem cobertura</span>}</td>
                        <td className="py-3 px-4 text-xs text-[#89818A] tabular-nums">{formatDateTimeBr(s.start_at)}</td>
                        <td className="py-3 px-4 text-xs text-[#89818A] tabular-nums">{s.check_in_at ? formatDateTimeBr(s.check_in_at) : 'Aguardando'}{s.check_out_at ? ` → ${formatDateTimeBr(s.check_out_at)}` : ''}</td>
                        <td className="py-3 px-5 text-right text-xs font-medium"><span className={s.status === 'em_andamento' || s.status === 'concluido' ? 'text-[#1F5B3F]' : s.status === 'descoberto' || s.status === 'falta' ? 'text-[#8C2D41]' : 'text-[#89818A]'}>{shiftStatusLabel(s.status)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-[#EFE4E9]">
                {data.recentShifts.map((s) => (
                  <article key={s.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wide text-[#89818A]">Paciente</p>
                        <p className="font-semibold text-sm text-[#39333A] break-words">{s.patient_name}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${s.status === 'em_andamento' || s.status === 'concluido' ? 'bg-[#DCEFE5] text-[#1F5B3F]' : s.status === 'descoberto' || s.status === 'falta' ? 'bg-[#F8E1E5] text-[#8C2D41]' : 'bg-[#F7E8EE] text-[#765766]'}`}>{shiftStatusLabel(s.status)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="min-w-0"><p className="text-[#89818A] mb-0.5">Profissional</p><p className="font-medium text-[#39333A] break-words">{s.professional_name || 'Sem cobertura'}</p></div>
                      <div><p className="text-[#89818A] mb-0.5">Previsão</p><p className="font-medium text-[#39333A] tabular-nums">{formatDateTimeBr(s.start_at)}</p></div>
                      <div className="col-span-2"><p className="text-[#89818A] mb-0.5">Entrada / Saída</p><p className="font-medium text-[#39333A] tabular-nums">{s.check_in_at ? formatDateTimeBr(s.check_in_at) : 'Aguardando entrada'}{s.check_out_at ? ` → ${formatDateTimeBr(s.check_out_at)}` : ''}</p></div>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Open Incidents */}
        <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-[#EFE4E9] flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#39333A]">
                Ocorrências abertas
              </h2>
              <p className="text-xs text-[#89818A] mt-0.5">
                Itens que requerem avaliação da gestão
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('incidents')}
              className="text-xs font-medium text-[#D98BA7] hover:text-[#C87493] cursor-pointer"
            >
              Ver todas
            </button>
          </div>
          <div className="divide-y divide-[#EFE4E9] flex-1">
            {data.openIncidentList.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#89818A]">
                Nenhuma ocorrência pendente de resolução.
              </div>
            ) : (
              data.openIncidentList.map((inc) => (
                <div key={inc.id} className="p-4 hover:bg-[#FDF8FA]/70">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#89818A]">
                    <span>{inc.patient_name}</span>
                    <span className="font-medium text-[#8C2D41]">
                      Gravidade {inc.severity}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-[#39333A] mt-1">{inc.title}</div>
                  <p className="text-xs text-[#89818A] mt-1 line-clamp-2">{inc.description}</p>
                  <div className="text-[11px] text-[#89818A] mt-2 tabular-nums">
                    {formatDateTimeBr(inc.created_at)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
