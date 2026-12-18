import React, { useEffect, useState } from 'react';
import { BellRing, BellOff, LoaderCircle } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

function decodeVapidKey(value: string): Uint8Array {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}
function isIosDevice(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}
function isInstalledPwa(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}
export const PushNotificationControl: React.FC = () => {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState('');
  useEffect(() => {
    const available = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setSupported(available);
    if (!available) return;
    navigator.serviceWorker.getRegistration('/').then(async (registration) => {
      const subscription = await registration?.pushManager.getSubscription();
      setEnabled(Boolean(subscription));
    }).catch(() => undefined);
  }, []);
  const handleToggle = async () => {
    setHint('');
    setBusy(true);
    try {
      if (!supported) throw new Error('Este navegador não oferece suporte a notificações push.');
      if (isIosDevice() && !isInstalledPwa()) {
        throw new Error('No iPhone, primeiro adicione o S&L Acolher à Tela de Início e abra pelo ícone.');
      }
      if (enabled) {
        const existingRegistration = await navigator.serviceWorker.getRegistration('/');
        const existingSubscription = await existingRegistration?.pushManager.getSubscription();
        if (existingSubscription) {
          await apiFetch('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: existingSubscription.endpoint }) });
          await existingSubscription.unsubscribe();
          setEnabled(false);
          setHint('Notificações desativadas neste aparelho.');
          return;
        }
      }
      // No iOS, a solicitação de permissão precisa acontecer diretamente no gesto do usuário.
      let permission = Notification.permission;
      if (permission !== 'granted') permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('A permissão foi negada. Ative as notificações nas configurações do aparelho.');
      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const current = await registration.pushManager.getSubscription();
      const { publicKey } = await apiFetch<{ publicKey: string }>('/api/push/public-key');
      const subscription = current || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(publicKey) as BufferSource,
      });
      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      setEnabled(true);
      setHint('Notificações ativadas neste aparelho.');
    } catch (error) {
      setHint(error instanceof Error ? error.message : 'Não foi possível configurar as notificações.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="relative">
      <button type="button" onClick={() => void handleToggle()} disabled={busy}
        aria-label={enabled ? 'Desativar notificações do celular' : supported ? 'Ativar notificações do celular' : 'Notificações push indisponíveis neste navegador'}
        title={enabled ? 'Notificações do celular ativadas' : supported ? 'Ativar notificações do celular' : 'Este navegador não oferece suporte a notificações push'}
        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${enabled ? 'border-[#D8E9DE] bg-[#F2FAF4] text-[#356B49]' : 'border-[#EFE4E9] bg-white text-[#39333A] hover:bg-[#FDF8FA]'}`}>
        {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : enabled ? <BellRing className="h-4 w-4" /> : <BellOff className="h-4 w-4 text-[#D98BA7]" />}
        <span className="hidden sm:inline">{enabled ? 'Alertas ativos' : supported ? 'Ativar alertas' : 'Push indisponível'}</span>
      </button>
      {hint && <div role="status" className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-[#EFE4E9] bg-white p-3 text-xs leading-5 text-[#514751] shadow-lg">{hint}</div>}
    </div>
  );
};
