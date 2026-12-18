import React, { useEffect, useState } from 'react';
import { Database, KeyRound, ShieldCheck, Trash2 } from 'lucide-react';
import { apiFetch, formatDateTimeBr } from '../../lib/api.ts';
import type { AuditLog } from '../../types.ts';

export const SettingsView: React.FC = () => {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [hasDemo, setHasDemo] = useState(false);
  const [demoPassword, setDemoPassword] = useState('');
  const [createdDemoAccounts, setCreatedDemoAccounts] = useState<
    Array<{ roleLabel: string; email: string }>
  >([]);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [setRes, logRes, statusRes] = await Promise.all([
        apiFetch<{ settings: Record<string, string> }>('/api/settings'),
        apiFetch<{ logs: AuditLog[] }>('/api/audit-logs'),
        apiFetch<{ hasDemoData: boolean }>('/api/auth/status'),
      ]);
      setSettings(setRes.settings);
      setAuditLogs(logRes.logs);
      setHasDemo(statusRes.hasDemoData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar configurações.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setMessage('Configurações operacionais atualizadas.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setMessage(res.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (demoPassword.length < 8) {
      setError('Defina uma senha temporária de teste com pelo menos 8 caracteres.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ accounts: Array<{ roleLabel: string; email: string }> }>(
        '/api/demo/seed',
        {
          method: 'POST',
          body: JSON.stringify({ demoPassword }),
        },
      );
      setCreatedDemoAccounts(res.accounts);
      setDemoPassword('');
      setMessage('Dados de demonstração carregados e identificados separadamente.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados de demonstração.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setMessage(null);
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/api/demo/clear', { method: 'POST' });
      setCreatedDemoAccounts([]);
      setMessage('Dados de demonstração removidos. Registros reais preservados.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao limpar dados de demonstração.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#39333A]">Configurações</h1>
        <p className="text-sm text-[#89818A] mt-1">
          Parâmetros operacionais, segurança de senha, ambiente de demonstração isolado e trilha de auditoria.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}
      {message && (
        <div className="rounded-xl bg-[#DCEFE5] px-4 py-3 text-sm text-[#1F5B3F]">{message}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Organization settings */}
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-[#EFE4E9] p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-[#39333A]">
            Parâmetros da operação
          </h2>
          <div>
            <label className="block text-xs font-medium text-[#39333A] mb-1">
              Nome da empresa
            </label>
            <input
              type="text"
              value={settings['companyName'] || ''}
              onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
              className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">
                Telefone de suporte / plantão
              </label>
              <input
                type="text"
                value={settings['supportPhone'] || ''}
                onChange={(e) => setSettings({ ...settings, supportPhone: e.target.value })}
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">
                Tolerância de atraso (min)
              </label>
              <input
                type="number"
                value={settings['shiftToleranceMinutes'] || '15'}
                onChange={(e) =>
                  setSettings({ ...settings, shiftToleranceMinutes: e.target.value })
                }
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm font-mono-tabular"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-[#39333A] cursor-pointer">
            <input
              type="checkbox"
              checked={settings['allowGeolocation'] === 'true'}
              onChange={(e) =>
                setSettings({ ...settings, allowGeolocation: String(e.target.checked) })
              }
              className="accent-[#D98BA7] w-4 h-4"
            />
            <span>Permitir captura pontual de localização no Check-in / Check-out</span>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-4 py-2 text-xs font-medium cursor-pointer"
          >
            Salvar parâmetros
          </button>
        </form>

        {/* Password Change */}
        <form
          onSubmit={handleChangePassword}
          className="bg-white rounded-2xl border border-[#EFE4E9] p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-[#39333A] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#D98BA7]" />
            Alterar minha senha
          </h2>
          <div>
            <label className="block text-xs font-medium text-[#39333A] mb-1">Senha atual</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#39333A] mb-1">
              Nova senha (mínimo 8 caracteres)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] text-[#39333A] px-4 py-2 text-xs font-medium cursor-pointer"
          >
            Atualizar senha
          </button>
        </form>
      </div>

      {/* Isolated Demo Data Section */}
      <div className="bg-white rounded-2xl border border-[#EFE4E9] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#39333A] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#D98BA7]" />
              Ambiente de Demonstração (Separado dos Dados Reais)
            </h2>
            <p className="text-xs text-[#89818A] mt-1">
              Os registros de demonstração recebem marcação própria e podem ser removidos a qualquer momento sem afetar cadastros reais.
            </p>
          </div>
          {hasDemo && (
            <button
              type="button"
              onClick={handleClearDemo}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-xl bg-[#F8E1E5] text-[#8C2D41] px-4 py-2 text-xs font-medium cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar dados de demonstração
            </button>
          )}
        </div>

        {!hasDemo && (
          <form onSubmit={handleSeedDemo} className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <label className="block text-xs font-medium text-[#39333A] mb-1">
                Senha temporária para as contas de teste (Profissionais e Familiar Demo)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={demoPassword}
                onChange={(e) => setDemoPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-4 py-2.5 text-xs font-medium cursor-pointer shrink-0"
            >
              Carregar dados de demonstração
            </button>
          </form>
        )}

        {createdDemoAccounts.length > 0 && (
          <div className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-4 space-y-1 text-xs">
            <div className="font-semibold text-[#39333A]">
              Contas de demonstração criadas com a senha informada:
            </div>
            {createdDemoAccounts.map((acc) => (
              <div key={acc.email} className="text-[#89818A]">
                <strong className="text-[#39333A]">{acc.roleLabel}:</strong> {acc.email}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Trail */}
      <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
        <div className="px-6 py-5 border-b border-[#EFE4E9] flex items-center gap-3">
          <ShieldCheck className="w-4 h-4 text-[#D98BA7]" />
          <div className="min-w-0"><h2 className="font-display text-lg font-semibold text-[#39333A]">Trilha de Auditoria</h2><p className="text-sm text-[#89818A] mt-1">Histórico das ações realizadas no sistema, com identificação do usuário, horário e detalhes.</p></div><span className="ml-auto shrink-0 rounded-full bg-[#FDF3F7] px-3 py-1.5 text-sm font-semibold text-[#9B5570]">{auditLogs.length} registros</span>
        </div>
        <div className="overflow-auto max-h-[620px]">
          <table className="w-full min-w-[1100px] text-left border-collapse text-sm">
            <thead>
              <tr className="sticky top-0 z-10 border-b border-[#EFE4E9] bg-[#FDF8FA] text-[#6F6570]">
                <th className="py-4 px-5 whitespace-nowrap font-semibold">Data / Hora</th>
                <th className="py-2.5 px-4">Usuário</th>
                <th className="py-2.5 px-4">Ação</th>
                <th className="py-2.5 px-4">Entidade</th>
                <th className="py-2.5 px-4">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4E9]">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-4 px-5 whitespace-nowrap tabular-nums text-[#756B76]">
                    {formatDateTimeBr(log.created_at)}
                  </td>
                  <td className="py-4 px-5 min-w-[190px] font-semibold text-[#39333A]">
                    {log.actor_name} ({log.actor_role})
                  </td>
                  <td className="py-4 px-5 whitespace-nowrap font-mono-tabular text-[#514751]">{log.action}</td>
                  <td className="py-4 px-5 whitespace-nowrap text-[#756B76]">{log.entity_type}</td>
                  <td className="py-4 px-5 min-w-[320px] max-w-[520px] whitespace-normal break-words leading-6 text-[#756B76]">{log.details || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
