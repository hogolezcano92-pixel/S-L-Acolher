import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  Home,
  LayoutDashboard,
  Megaphone,
  Repeat,
  Settings,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  Users,
} from 'lucide-react';
import { AppShell, type NavItem } from './components/AppShell.tsx';
import { FamiliarPortal } from './components/familiar/FamiliarPortal.tsx';
import { AttendanceMonitorView } from './components/gestao/AttendanceMonitorView.tsx';
import { AdminApprovalsView } from './components/gestao/AdminApprovalsView.tsx';
import { CareRecordsManagerView } from './components/gestao/CareRecordsManagerView.tsx';
import { DocumentsView } from './components/gestao/DocumentsView.tsx';
import { FamilyView } from './components/gestao/FamilyView.tsx';
import { GestaoDashboard } from './components/gestao/GestaoDashboard.tsx';
import { IncidentsView } from './components/gestao/IncidentsView.tsx';
import { PatientsView } from './components/gestao/PatientsView.tsx';
import { ProfessionalsView } from './components/gestao/ProfessionalsView.tsx';
import { ReportsView } from './components/gestao/ReportsView.tsx';
import { SettingsView } from './components/gestao/SettingsView.tsx';
import { ShiftsView } from './components/gestao/ShiftsView.tsx';
import { LoginView } from './components/LoginView.tsx';
import { ProfissionalPortal } from './components/profissional/ProfissionalPortal.tsx';
import { apiFetch, restoreAuthProfile, setSessionToken } from './lib/api.ts';
import type { AuthProfile, NotificationItem } from './types.ts';

const GESTAO_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'patients', label: 'Pacientes', icon: <Users className="w-4 h-4" /> },
  { id: 'professionals', label: 'Profissionais', icon: <Stethoscope className="w-4 h-4" /> },
  { id: 'family', label: 'Familiares', icon: <UserCheck className="w-4 h-4" /> },
  { id: 'shifts', label: 'Escalas e plantões', icon: <CalendarClock className="w-4 h-4" /> },
  { id: 'attendance', label: 'Check-in / Check-out', icon: <Clock className="w-4 h-4" /> },
  { id: 'records', label: 'Registros de atendimento', icon: <ClipboardCheck className="w-4 h-4" /> },
  { id: 'incidents', label: 'Ocorrências', icon: <AlertTriangle className="w-4 h-4" /> },
  { id: 'reports', label: 'Relatórios', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'documents', label: 'Prontuário Clínico', icon: <FileText className="w-4 h-4" /> },
  { id: 'settings', label: 'Configurações', icon: <Settings className="w-4 h-4" /> },
];

const PROFISSIONAL_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Meu painel', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'schedule', label: 'Minha escala', icon: <CalendarClock className="w-4 h-4" /> },
  { id: 'patients', label: 'Meus pacientes', icon: <Users className="w-4 h-4" /> },
  { id: 'checkin', label: 'Check-in / Check-out', icon: <Clock className="w-4 h-4" /> },
  { id: 'diary', label: 'Diário de atendimento', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'vitals', label: 'Sinais vitais', icon: <Activity className="w-4 h-4" /> },
  { id: 'incidents', label: 'Ocorrências', icon: <AlertTriangle className="w-4 h-4" /> },
  { id: 'handover', label: 'Passagem de plantão', icon: <Repeat className="w-4 h-4" /> },
  { id: 'history', label: 'Meu histórico', icon: <History className="w-4 h-4" /> },
];

const FAMILIAR_NAV: NavItem[] = [
  { id: 'home', label: 'Início', icon: <Home className="w-4 h-4" /> },
  { id: 'shifts', label: 'Plantões', icon: <CalendarClock className="w-4 h-4" /> },
  { id: 'records', label: 'Registros de atendimento', icon: <ClipboardCheck className="w-4 h-4" /> },
  { id: 'vitals', label: 'Sinais vitais', icon: <Activity className="w-4 h-4" /> },
  { id: 'incidents', label: 'Ocorrências', icon: <AlertTriangle className="w-4 h-4" /> },
  { id: 'history', label: 'Histórico', icon: <History className="w-4 h-4" /> },
  { id: 'documents', label: 'Documentos', icon: <FileText className="w-4 h-4" /> },
  { id: 'announcements', label: 'Comunicados', icon: <Megaphone className="w-4 h-4" /> },
];

export default function App() {
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [attendanceFilter, setAttendanceFilter] = useState<'todos' | 'pendentes'>('todos');
  const [recordsInitialTab, setRecordsInitialTab] = useState<'evolucoes' | 'pendentes'>('evolucoes');
  const [navigationHistory, setNavigationHistory] = useState<string[]>([]);
  const [redirectNotice, setRedirectNotice] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    let active = true;
    restoreAuthProfile()
      .then((restoredProfile) => {
        if (active && restoredProfile) {
          setProfile(restoredProfile);
          setActiveTab(restoredProfile.role === 'familiar' ? 'home' : 'dashboard');
        }
      })
      .finally(() => {
        if (active) setIsRestoringSession(false);
      });
    return () => { active = false; };
  }, []);

  const loadNotifications = async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // Ignore transient notification fetch failure
    }
  };

  useEffect(() => {
    if (!profile) return;
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 25000);
    return () => window.clearInterval(timer);
  }, [profile]);

  const handleNavigate = (nextTab: string, filter?: 'todos' | 'pendentes') => {
    if (nextTab === activeTab) return;
    setNavigationHistory((previous) => [...previous, activeTab]);
    if (nextTab === 'attendance') setAttendanceFilter(filter ?? 'todos');
    if (nextTab === 'records') setRecordsInitialTab(filter === 'pendentes' ? 'pendentes' : 'evolucoes');
    setActiveTab(nextTab);
  };

  const handleBack = () => {
    const previousTab = navigationHistory[navigationHistory.length - 1];
    const fallbackTab = profile?.role === 'familiar' ? 'home' : 'dashboard';
    setNavigationHistory((previous) => previous.slice(0, -1));
    setActiveTab(previousTab ?? fallbackTab);
  };

  const handleAuthenticated = (nextProfile: AuthProfile, notice: string | null) => {
    setNavigationHistory([]);
    setProfile(nextProfile);
    setRedirectNotice(notice);
    setActiveTab(nextProfile.role === 'familiar' ? 'home' : 'dashboard');
  };

  const handleLogout = () => {
    setNavigationHistory([]);
    setSessionToken(null);
    setProfile(null);
    setNotifications([]);
    setRedirectNotice(null);
  };

  const handleOpenNotification = (notification: NotificationItem) => {
    const event = notification.event_type.toLowerCase();
    const isShift = event.includes('ausencia') || event.includes('plantao') || event.includes('plantão') || event.includes('shift');
    const isAttendance = event.includes('check') || event.includes('attendance') || event.includes('atraso') || event.includes('falta');
    const isIncident = event.includes('incidente') || event.includes('incident') || event.includes('ocorrencia');
    const isRecord = event.includes('prontuario') || event.includes('registro') || event.includes('evolucao') || event.includes('care_record');
    const isDocument = event.includes('document');
    const isAnnouncement = event.includes('comunicado') || event.includes('announcement');
    const isPatient = event.includes('paciente') || event.includes('patient');
    const isProfessional = event.includes('profissional') || event.includes('professional');
    let destination = 'dashboard';

    if (profile?.role === 'familiar') {
      destination = isShift || isAttendance ? 'shifts'
        : isIncident ? 'incidents'
        : isRecord ? 'records'
        : isDocument ? 'documents'
        : isAnnouncement ? 'announcements'
        : 'home';
    } else if (profile?.role === 'profissional') {
      destination = isShift ? 'schedule'
        : isAttendance ? 'checkin'
        : isIncident ? 'incidents'
        : isRecord ? 'diary'
        : isPatient ? 'patients'
        : isDocument || isProfessional ? 'history'
        : 'dashboard';
    } else {
      destination = isShift ? 'shifts'
        : isAttendance ? 'attendance'
        : isIncident ? 'incidents'
        : isRecord ? 'records'
        : isDocument ? 'documents'
        : isPatient ? 'patients'
        : isProfessional ? 'professionals'
        : isAnnouncement ? 'documents'
        : 'dashboard';
    }
    handleNavigate(destination);
  };

  const handleMarkRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)),
    );
  };

  const handleMarkAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  };

  if (isRestoringSession) {
    return (
      <div className="min-h-[100svh] flex items-center justify-center bg-[#FDF8FA] px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#F1D9E2] border-t-[#D98BA7]" aria-hidden="true" />
          <p className="text-sm font-medium text-[#6B5962]">Restaurando seu acesso seguro...</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return <LoginView onAuthenticated={handleAuthenticated} />;
  }

  const navItems =
    profile.role === 'gestao'
      ? [...GESTAO_NAV, ...(profile.isPrimaryAdmin ? [{ id: 'admin-approvals', label: 'Aprovação de gestores', icon: <ShieldCheck className="w-4 h-4" /> }] : [])]
      : profile.role === 'profissional'
        ? PROFISSIONAL_NAV
        : FAMILIAR_NAV;

  return (
    <AppShell
      profile={profile}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={handleNavigate}
      onBack={handleBack}
      showBackButton={navigationHistory.length > 0 || activeTab !== (profile.role === 'familiar' ? 'home' : 'dashboard')}
      notifications={notifications}
      onMarkRead={handleMarkRead}
      onMarkAllRead={handleMarkAllRead}
      onOpenNotification={handleOpenNotification}
      onLogout={handleLogout}
    >
      {redirectNotice && (
        <div className="mb-6 rounded-2xl bg-[#F7E8EE] px-4 py-3 text-xs text-[#39333A] flex items-center justify-between gap-3">
          <span>{redirectNotice}</span>
          <button
            type="button"
            onClick={() => setRedirectNotice(null)}
            className="text-[#89818A] hover:text-[#39333A] font-medium cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {profile.role === 'gestao' && (
        <>
          {activeTab === 'dashboard' && <GestaoDashboard onNavigate={handleNavigate} />}
          {activeTab === 'patients' && <PatientsView />}
          {activeTab === 'professionals' && <ProfessionalsView />}
          {activeTab === 'family' && <FamilyView />}
          {activeTab === 'shifts' && <ShiftsView />}
          {activeTab === 'attendance' && <AttendanceMonitorView initialFilter={attendanceFilter} />}
          {activeTab === 'records' && <CareRecordsManagerView initialTab={recordsInitialTab} />}
          {activeTab === 'incidents' && <IncidentsView />}
          {activeTab === 'reports' && <ReportsView />}
          {activeTab === 'documents' && <DocumentsView />}
          {activeTab === 'settings' && <SettingsView />}
          {activeTab === 'admin-approvals' && profile.isPrimaryAdmin && <AdminApprovalsView />}
        </>
      )}

      {profile.role === 'profissional' && (
        <ProfissionalPortal
          profile={profile}
          activeTab={activeTab}
          onNavigate={handleNavigate}
        />
      )}

      {profile.role === 'familiar' && (
        <FamiliarPortal
          profile={profile}
          activeTab={activeTab}
          onNavigate={handleNavigate}
        />
      )}
    </AppShell>
  );
}
