import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  ChevronLeft,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { formatDateTimeBr } from '../lib/api.ts';
import { BrandMark } from './BrandMark.tsx';
import { PushNotificationControl } from './PushNotificationControl.tsx';
import type { AuthProfile, NotificationItem } from '../types.ts';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface AppShellProps {
  profile: AuthProfile;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onBack: () => void;
  showBackButton: boolean;
  notifications: NotificationItem[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenNotification: (notification: NotificationItem) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  profile,
  navItems,
  activeTab,
  onSelectTab,
  onBack,
  showBackButton,
  notifications,
  onMarkRead,
  onMarkAllRead,
  onOpenNotification,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [showManagementIntro, setShowManagementIntro] = useState(profile.role === 'gestao');

  useEffect(() => {
    if (profile.role !== 'gestao' || !showManagementIntro) return;
    const timer = window.setTimeout(() => setShowManagementIntro(false), 10000);
    return () => window.clearTimeout(timer);
  }, [profile.role, showManagementIntro]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const activeNav = navItems.find((n) => n.id === activeTab);

  const roleLabel =
    profile.role === 'gestao'
      ? 'Gestão Operacional'
      : profile.role === 'profissional'
        ? profile.professionalCategory === 'tecnico_enfermagem'
          ? 'Técnico(a) de Enfermagem'
          : 'Cuidador(a)'
        : 'Portal da Família';

  const handleSelect = (id: string) => {
    onSelectTab(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#FBF7F9] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[268px] lg:shrink-0 bg-white/95 border-r border-[#EFE4E9] flex-col justify-between sticky top-0 h-screen shadow-[4px_0_24px_rgba(73,44,57,0.025)]">
        <div className="flex flex-col min-h-0 flex-1">
          <div className="px-5 py-6 border-b border-[#F3EAF0] flex items-center gap-3">
            <BrandMark className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-base font-bold tracking-tight text-[#A64D78] truncate">
                S&amp;L Acolher
              </div>
              <div className="text-[11px] font-semibold tracking-wide text-[#A64D78]">Cuidados</div>
              <div className="text-[11px] text-[#89818A] truncate">{roleLabel}</div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const active = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#F8EDF1] text-[#39333A] shadow-[inset_3px_0_0_#D98BA7]'
                      : 'text-[#89818A] hover:bg-[#FDF8FA] hover:text-[#39333A]'
                  }`}
                >
                  <span className={active ? 'text-[#D98BA7]' : 'text-[#89818A]'}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#EFE4E9]">
          <div className="mb-3 px-1">
            <div className="text-xs font-semibold text-[#39333A] truncate">
              {profile.fullName}
            </div>
            <div className="text-[11px] text-[#89818A] truncate">{profile.email}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] text-[#39333A] text-xs font-medium py-2.5 px-3 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-[#89818A]" />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#39333A]/30 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] bg-white h-full flex flex-col justify-between border-r border-[#EFE4E9]">
            <div className="flex flex-col min-h-0 flex-1">
              <div className="px-5 py-4 border-b border-[#EFE4E9] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <BrandMark className="w-9 h-9 shrink-0" />
                  <div>
                    <div className="font-display text-sm font-bold text-[#A64D78]">
                      S&amp;L Acolher
                    </div>
                    <div className="text-[11px] font-semibold tracking-wide text-[#A64D78]">Cuidados</div>
                    <div className="text-[11px] text-[#89818A]">{roleLabel}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fechar menu"
                  className="p-2 rounded-lg text-[#89818A] hover:bg-[#FDF8FA] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
                {navItems.map((item) => {
                  const active = item.id === activeTab;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#F7E8EE] text-[#39333A]'
                          : 'text-[#89818A] hover:bg-[#FDF8FA] hover:text-[#39333A]'
                      }`}
                    >
                      <span className={active ? 'text-[#D98BA7]' : 'text-[#89818A]'}>
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="p-4 border-t border-[#EFE4E9]">
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#EFE4E9] bg-white py-2.5 text-xs font-medium text-[#39333A] cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-[#89818A]" />
                Sair da conta
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Header */}
        <header className="bg-white/95 backdrop-blur-md border-b border-[#EFE4E9] px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-4 sticky top-0 z-30 shadow-[0_2px_12px_rgba(73,44,57,0.025)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegação"
              className="lg:hidden p-2 -ml-1 rounded-xl text-[#39333A] hover:bg-[#FDF8FA] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            {showBackButton && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Voltar à área anterior"
                title="Voltar"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#EFE4E9] bg-white text-[#89818A] transition-colors hover:bg-[#FDF8FA] hover:text-[#39333A] cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#89818A] hidden sm:inline whitespace-nowrap">
                {roleLabel}
              </span>
              <span className="text-[#89818A] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-[#39333A] truncate">
                {activeNav?.label ?? 'Painel'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <PushNotificationControl />
            {/* Notifications Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notificações"
                className="relative flex items-center gap-2 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3 py-2 text-xs font-medium text-[#39333A] transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4 text-[#D98BA7]" />
                <span className="hidden sm:inline">Notificações</span>
                {unreadCount > 0 && (
                  <span className="tabular-nums font-mono-tabular text-[11px] font-semibold text-[#8C2D41] bg-[#F8E1E5] px-1.5 py-0.5 rounded-md">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-[340px] max-w-[90vw] bg-white rounded-2xl border border-[#EFE4E9] shadow-lg z-40 overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#EFE4E9] flex items-center justify-between">
                      <span className="font-display text-sm font-semibold text-[#39333A]">
                        Notificações
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={onMarkAllRead}
                          className="flex items-center gap-1 text-xs text-[#D98BA7] hover:text-[#C87493] font-medium cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          Marcar todas
                        </button>
                      )}
                    </div>
                    <div className="max-h-[360px] overflow-y-auto divide-y divide-[#EFE4E9]">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#89818A]">
                          Nenhuma notificação registrada até o momento.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              if (!n.is_read) void onMarkRead(n.id);
                              onOpenNotification(n);
                              setNotifOpen(false);
                            }}
                            className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                              n.is_read ? 'bg-white' : 'bg-[#FDF8FA]'
                            } hover:bg-[#F7E8EE]/40`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#39333A]">
                                {n.title}
                              </span>
                              {!n.is_read && (
                                <span className="text-[10px] font-medium text-[#D98BA7]">
                                  Nova
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#89818A] mt-1 leading-relaxed">
                              {n.message}
                            </p>
                            <div className="text-[11px] text-[#89818A]/80 mt-1 tabular-nums">
                              {formatDateTimeBr(n.created_at)}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="sl-main-content flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {showManagementIntro && profile.role === 'gestao' && (
        <div
          className="sl-management-intro-overlay fixed inset-0 z-[100] flex items-center justify-center px-6"
          role="status"
          aria-live="polite"
          aria-label="Apresentação da Gestão Operacional"
        >
          <div className="sl-management-intro-card w-full max-w-md rounded-[2rem] border border-white/70 bg-white/90 px-8 py-10 text-center shadow-[0_24px_80px_rgba(105,55,78,0.18)] backdrop-blur-xl">
            <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[1.7rem] bg-[#F8EAF0]">
              <BrandMark className="h-14 w-14" />
            </div>
            <div className="font-display text-3xl font-bold tracking-tight text-[#A64D78]">S&amp;L Acolher</div>
            <div className="mt-1 text-sm font-semibold tracking-[0.18em] text-[#A64D78]">CUIDADOS</div>
            <div className="mx-auto my-6 h-px w-16 bg-[#E8C7D5]" />
            <h1 className="font-display text-xl font-semibold text-[#39333A]">Gestão Operacional</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#89818A]">
              Bem-vindo(a). Estamos preparando seu ambiente de gestão.
            </p>
            <div className="mx-auto mt-8 h-1.5 w-full overflow-hidden rounded-full bg-[#F2E4EA]">
              <div className="sl-management-intro-progress h-full rounded-full bg-[#D98BA7]" />
            </div>
            <button
              type="button"
              onClick={() => setShowManagementIntro(false)}
              className="mt-6 text-xs font-medium text-[#A64D78] underline-offset-4 hover:underline"
            >
              Entrar agora
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
