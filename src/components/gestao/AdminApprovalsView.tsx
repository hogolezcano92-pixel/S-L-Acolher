import React, { useCallback, useEffect, useState } from 'react';
import { Check, Clock3, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { apiFetch, formatDateTimeBr } from '../../lib/api.ts';

interface ManagerAccount { id: string; full_name: string; email: string; phone: string | null; status: 'ativo' | 'inativo'; }

interface AdminRequest {
  id: string;
  profile_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado';
  created_at: string;
}

export const AdminApprovalsView: React.FC = () => {
  const [requests, setRequests] = useState<AdminRequest[]>([]);
  const [managers, setManagers] = useState<ManagerAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiFetch<{ requests: AdminRequest[]; managers: ManagerAccount[] }>('/api/auth/admin-requests');
      setRequests(result.requests ?? []);
      setManagers(result.managers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar as solicitações.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const decide = async (requestId: string, decision: 'aprovado' | 'rejeitado') => {
    const prompt = decision === 'aprovado'
      ? 'Confirma a aprovação deste gestor operacional?'
      : 'Confirma a rejeição desta solicitação? O acesso permanecerá bloqueado.';
    if (!window.confirm(prompt)) return;
    setProcessingId(requestId);
    setError(null);
    setNotice(null);
    try {
      const result = await apiFetch<{ message: string }>('/api/auth/admin-requests', {
        method: 'PATCH',
        body: JSON.stringify({ requestId, decision }),
      });
      setNotice(result.message);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível processar a solicitação.');
    } finally {
      setProcessingId(null);
    }
  };

  const manageManager = async (manager: ManagerAccount, action: 'block' | 'restore' | 'remove') => {
    const message = action === 'remove' ? `Remover o gestor ${manager.full_name}? O acesso será bloqueado e o histórico será preservado.` : action === 'block' ? `Bloquear o acesso de ${manager.full_name}?` : `Reativar o acesso de ${manager.full_name}?`;
    if (!window.confirm(message)) return;
    setProcessingId(manager.id); setError(null); setNotice(null);
    try {
      const result = await apiFetch<{ message: string }>('/api/auth/admin-requests', {
        method: action === 'remove' ? 'DELETE' : 'PATCH',
        body: JSON.stringify(action === 'remove' ? { profileId: manager.id } : { profileId: manager.id, status: action === 'restore' ? 'ativo' : 'inativo' }),
      });
      setNotice(result.message); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível alterar o acesso do gestor.'); }
    finally { setProcessingId(null); }
  };
  const pendingCount = requests.filter((item) => item.status === 'pendente').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-[#A64D78]" />
            <h1 className="font-display text-[26px] font-semibold tracking-tight text-[#39333A]">Aprovação de gestores</h1>
          </div>
          <p className="mt-1 text-sm text-[#89818A]">Área exclusiva do gestor principal para controlar novos acessos à gestão operacional.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#EFE4E9] bg-white px-4 py-2.5 text-sm font-medium text-[#39333A] hover:bg-[#FDF8FA] disabled:opacity-60">
          <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Atualizar
        </button>
      </div>

      {error && <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>}
      {notice && <div className="rounded-xl bg-[#DCEFE5] px-4 py-3 text-sm text-[#1F5B3F]">{notice}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4"><p className="text-xs text-[#89818A]">Solicitações recebidas</p><p className="mt-1 text-2xl font-semibold text-[#39333A] tabular-nums">{requests.length}</p></div>
        <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4"><p className="text-xs text-[#89818A]">Aguardando análise</p><p className="mt-1 text-2xl font-semibold text-[#A64D78] tabular-nums">{pendingCount}</p></div>
        <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4"><p className="text-xs text-[#89818A]">Já analisadas</p><p className="mt-1 text-2xl font-semibold text-[#39333A] tabular-nums">{requests.length - pendingCount}</p></div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#EFE4E9] bg-white">
        <div className="border-b border-[#EFE4E9] px-5 py-4"><h2 className="font-display text-base font-semibold text-[#39333A]">Gestores operacionais</h2><p className="mt-0.5 text-xs text-[#89818A]">Bloqueie temporariamente ou remova um gestor. O gestor principal não aparece nesta lista.</p></div>
        {managers.length === 0 ? <p className="px-5 py-8 text-center text-sm text-[#89818A]">Nenhum gestor operacional cadastrado.</p> : <div className="divide-y divide-[#F1E8EC]">
          {managers.map((manager) => <div key={manager.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0"><p className="text-sm font-semibold text-[#39333A]">{manager.full_name}</p><p className="mt-1 break-all text-xs text-[#6F6870]">{manager.email}</p>{manager.phone && <p className="mt-0.5 text-xs text-[#89818A]">{manager.phone}</p>}<span className={'mt-2 inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ' + (manager.status === 'ativo' ? 'bg-[#DCEFE5] text-[#1F5B3F]' : 'bg-[#F8E1E5] text-[#8C2D41]')}>{manager.status === 'ativo' ? 'Acesso ativo' : 'Acesso bloqueado'}</span></div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={processingId === manager.id} onClick={() => void manageManager(manager, manager.status === 'ativo' ? 'block' : 'restore')} className="rounded-xl border border-[#EFE4E9] px-3 py-2 text-xs font-semibold text-[#39333A] disabled:opacity-50">{manager.status === 'ativo' ? 'Bloquear acesso' : 'Reativar acesso'}</button>
              <button type="button" disabled={processingId === manager.id} onClick={() => void manageManager(manager, 'remove')} className="rounded-xl border border-[#F0D7DE] px-3 py-2 text-xs font-semibold text-[#8C2D41] disabled:opacity-50">Remover gestor</button>
            </div>
          </div>)}
        </div>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#EFE4E9] bg-white">
        <div className="flex items-center justify-between border-b border-[#EFE4E9] px-5 py-4">
          <div><h2 className="font-display text-base font-semibold text-[#39333A]">Solicitações de acesso</h2><p className="mt-0.5 text-xs text-[#89818A]">Novos gestores só conseguem entrar depois da sua aprovação.</p></div>
          <span className="rounded-full bg-[#F8EDF1] px-3 py-1 text-xs font-semibold text-[#A64D78]">{pendingCount} pendente(s)</span>
        </div>
        {loading && requests.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-[#89818A]">Carregando solicitações...</div>
        ) : requests.length === 0 ? (
          <div className="px-5 py-12 text-center"><ShieldCheck className="mx-auto h-9 w-9 text-[#D98BA7]" /><p className="mt-3 text-sm font-medium text-[#39333A]">Nenhuma solicitação registrada</p><p className="mt-1 text-xs text-[#89818A]">Quando alguém solicitar acesso à gestão, o cadastro aparecerá aqui.</p></div>
        ) : (
          <div className="divide-y divide-[#F1E8EC]">
            {requests.map((item) => (
              <div key={item.id} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-sm text-[#39333A]">{item.full_name}</p>
                    <span className={'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ' + (item.status === 'pendente' ? 'bg-[#FFF2D8] text-[#8A5A12]' : item.status === 'aprovado' ? 'bg-[#DCEFE5] text-[#1F5B3F]' : 'bg-[#F8E1E5] text-[#8C2D41]')}>
                      {item.status === 'pendente' ? <Clock3 className="h-3 w-3" /> : item.status === 'aprovado' ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                      {item.status === 'pendente' ? 'Pendente' : item.status === 'aprovado' ? 'Aprovado' : 'Rejeitado'}
                    </span>
                  </div>
                  <p className="mt-1 break-all text-xs text-[#6F6870]">{item.email}</p>
                  {item.phone && <p className="mt-0.5 text-xs text-[#89818A]">{item.phone}</p>}
                  <p className="mt-1 text-[11px] text-[#A39AA1]">Solicitado em {formatDateTimeBr(item.created_at)}</p>
                </div>
                {item.status === 'pendente' && <div className="flex shrink-0 gap-2">
                  <button type="button" disabled={processingId === item.id} onClick={() => void decide(item.id, 'rejeitado')} className="flex-1 rounded-xl border border-[#E8C8D5] px-3 py-2 text-xs font-semibold text-[#8C2D41] hover:bg-[#FFF7F8] disabled:opacity-50 sm:flex-none">Rejeitar</button>
                  <button type="button" disabled={processingId === item.id} onClick={() => void decide(item.id, 'aprovado')} className="flex-1 rounded-xl bg-[#D98BA7] px-3 py-2 text-xs font-semibold text-white hover:bg-[#C87493] disabled:opacity-50 sm:flex-none">{processingId === item.id ? 'Processando...' : 'Aprovar acesso'}</button>
                </div>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
