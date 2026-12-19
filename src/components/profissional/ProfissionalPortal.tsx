import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Camera,
  ClipboardEdit,
  FilePlus2,
  History,
  Lock,
  Repeat,
  Users,
} from 'lucide-react';
import {
  apiFetch,
  categoryLabel,
  formatDateTimeBr,
  recordTypeLabel,
  shiftStatusLabel,
} from '../../lib/api.ts';
import type {
  AuthProfile,
  CareRecord,
  Handover,
  Incident,
  Patient,
  Shift,
  VitalSign,
} from '../../types.ts';
import { ProfissionalCheckInOut } from './ProfissionalCheckInOut.tsx';

interface ProfissionalPortalProps {
  profile: AuthProfile;
  activeTab: string;
  onNavigate: (tab: string) => void;
}

export const ProfissionalPortal: React.FC<ProfissionalPortalProps> = ({
  profile,
  activeTab,
  onNavigate,
}) => {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [records, setRecords] = useState<CareRecord[]>([]);
  const [vitals, setVitals] = useState<VitalSign[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [handovers, setHandovers] = useState<Handover[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Care record form
  const [recPatientId, setRecPatientId] = useState('');
  const [recShiftId, setRecShiftId] = useState('');
  const [recType, setRecType] = useState<
    'evolucao' | 'alimentacao_hidratacao' | 'eliminacoes' | 'enfermagem' | 'retificacao'
  >('evolucao');
  const [recTitle, setRecTitle] = useState('');
  const [recContent, setRecContent] = useState('');
  const [feedingStatus, setFeedingStatus] = useState('');
  const [hydrationMl, setHydrationMl] = useState('');
  const [eliminationNotes, setEliminationNotes] = useState('');
  const [parentRecordId, setParentRecordId] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  // Vitals form
  const [vitPatientId, setVitPatientId] = useState('');
  const [bp, setBp] = useState('');
  const [hr, setHr] = useState('');
  const [temp, setTemp] = useState('');
  const [spo2, setSpo2] = useState('');
  const [rr, setRr] = useState('');
  const [glucose, setGlucose] = useState('');
  const [vitNotes, setVitNotes] = useState('');

  // Incident form
  const [incPatientId, setIncPatientId] = useState('');
  const [incSeverity, setIncSeverity] = useState<'baixa' | 'media' | 'alta' | 'critica'>('media');
  const [incTitle, setIncTitle] = useState('');
  const [incDesc, setIncDesc] = useState('');
  const [incAction, setIncAction] = useState('');

  // Handover form
  const [hndShiftId, setHndShiftId] = useState('');
  const [hndSummary, setHndSummary] = useState('');
  const [hndPending, setHndPending] = useState('');
  const [hndMeds, setHndMeds] = useState('');

  const [saving, setSaving] = useState(false);
  const [absenceShiftId, setAbsenceShiftId] = useState('');
  const [absenceReason, setAbsenceReason] = useState('');

  const isCuidador = profile.professionalCategory === 'cuidador';

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [shRes, patRes, recRes, vitRes, incRes, hndRes] = await Promise.all([
        apiFetch<{ shifts: Shift[] }>('/api/shifts'),
        apiFetch<{ patients: Patient[] }>('/api/patients'),
        apiFetch<{ records: CareRecord[] }>('/api/care-records'),
        apiFetch<{ vitals: VitalSign[] }>('/api/vital-signs'),
        apiFetch<{ incidents: Incident[] }>('/api/incidents'),
        apiFetch<{ handovers: Handover[] }>('/api/handovers'),
      ]);
      setShifts(shRes.shifts);
      setPatients(patRes.patients);
      setRecords(recRes.records);
      setVitals(vitRes.vitals);
      setIncidents(incRes.incidents);
      setHandovers(hndRes.handovers);

      if (patRes.patients.length > 0) {
        const firstId = patRes.patients[0]!.id;
        setRecPatientId((prev) => prev || firstId);
        setVitPatientId((prev) => prev || firstId);
        setIncPatientId((prev) => prev || firstId);
      }
      if (shRes.shifts.length > 0) {
        setHndShiftId((prev) => prev || shRes.shifts[0]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados do plantão.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const currentShift = shifts.find((s) => s.status === 'em_andamento') || shifts.find((s) => s.status === 'agendado');
  const recordShifts = shifts.filter((shift) => shift.patient_id === recPatientId && shift.status !== 'cancelado' && shift.status !== 'falta').sort((a, b) => new Date(b.start_at).getTime() - new Date(a.start_at).getTime());

  useEffect(() => {
    const matching = shifts.filter((shift) => shift.patient_id === recPatientId && !['cancelado', 'falta'].includes(shift.status)).sort((a, b) => {
      const priority = (status: string) => status === 'em_andamento' ? 0 : status === 'agendado' || status === 'substituido' ? 1 : status === 'concluido' ? 2 : 3;
      return priority(a.status) - priority(b.status) || new Date(b.start_at).getTime() - new Date(a.start_at).getTime();
    });
    setRecShiftId((current) => matching.some((shift) => shift.id === current) ? current : matching[0]?.id ?? '');
  }, [recPatientId, shifts]);

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (isCuidador && recType === 'enfermagem') {
      setError(
        'Atribuição restrita: cuidadores não podem registrar procedimentos exclusivos de enfermagem.',
      );
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/care-records', {
        method: 'POST',
        body: JSON.stringify({
          patientId: recPatientId,
          shiftId: recShiftId || null,
          recordType: recType,
          title: recTitle,
          content: recContent,
          feedingStatus,
          hydrationMl: hydrationMl ? Number(hydrationMl) : null,
          eliminationNotes,
          isNursingProcedure: recType === 'enfermagem',
          parentRecordId,
        }),
      });

      if (photoFile) {
        const fd = new FormData();
        fd.append('category', 'foto_atendimento');
        fd.append('patientId', recPatientId);
        fd.append('title', `Foto: ${recTitle}`);
        fd.append('description', recContent.slice(0, 120));
        fd.append('file', photoFile);
        await apiFetch('/api/documents', { method: 'POST', body: fd });
      }

      setRecTitle('');
      setRecContent('');
      setFeedingStatus('');
      setHydrationMl('');
      setEliminationNotes('');
      setParentRecordId(null);
      setPhotoFile(null);
      setNotice('Registro salvo e preservado no prontuário.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar registro.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await apiFetch('/api/vital-signs', {
        method: 'POST',
        body: JSON.stringify({
          patientId: vitPatientId,
          shiftId: currentShift?.id || null,
          bloodPressure: bp,
          heartRate: hr ? Number(hr) : null,
          temperature: temp ? Number(temp) : null,
          oxygenSaturation: spo2 ? Number(spo2) : null,
          respiratoryRate: rr ? Number(rr) : null,
          capillaryGlucose: glucose ? Number(glucose) : null,
          notes: vitNotes,
        }),
      });
      setBp('');
      setHr('');
      setTemp('');
      setSpo2('');
      setRr('');
      setGlucose('');
      setVitNotes('');
      setNotice('Sinais vitais registrados.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar sinais vitais.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await apiFetch('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          patientId: incPatientId,
          shiftId: currentShift?.id || null,
          severity: incSeverity,
          title: incTitle,
          description: incDesc,
          actionTaken: incAction,
        }),
      });
      setIncTitle('');
      setIncDesc('');
      setIncAction('');
      setNotice('Ocorrência enviada à gestão operacional.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar ocorrência.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    const sh = shifts.find((x) => x.id === hndShiftId);
    if (!sh) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await apiFetch('/api/handovers', {
        method: 'POST',
        body: JSON.stringify({
          shiftId: sh.id,
          patientId: sh.patient_id,
          summary: hndSummary,
          pendingTasks: hndPending,
          medicationAlerts: hndMeds,
        }),
      });
      setHndSummary('');
      setHndPending('');
      setHndMeds('');
      setNotice('Passagem de plantão registrada.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar passagem de plantão.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmShift = async (shiftId: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/shifts/${shiftId}/confirm`, { method: 'PATCH' });
      setNotice('Presença confirmada. A Gestão foi notificada.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível confirmar o plantão.');
    } finally {
      setSaving(false);
    }
  };

  const handleAbsenceRequest = async (shiftId: string) => {
    if (absenceReason.trim().length < 5) {
      setError('Descreva brevemente o motivo da impossibilidade (mínimo de 5 caracteres).');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/shift-absence-requests', {
        method: 'POST',
        body: JSON.stringify({ shiftId, reason: absenceReason.trim() }),
      });
      setAbsenceShiftId('');
      setAbsenceReason('');
      setNotice('Solicitação enviada à Gestão. O plantão permanece na sua escala até a análise.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a solicitação.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && shifts.length === 0) {
    return <div className="py-12 text-sm text-[#89818A]">Carregando área do profissional...</div>;
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}
      {notice && (
        <div className="rounded-xl bg-[#DCEFE5] px-4 py-3 text-sm text-[#1F5B3F]">{notice}</div>
      )}

      {/* MEU PAINEL */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#39333A]">
              Olá, {profile.fullName}
            </h1>
            <p className="text-sm text-[#89818A] mt-1">
              {categoryLabel(profile.professionalCategory)} · Seus plantões e registros em um só lugar.
            </p>
          </div>

          {/* Primary Active Shift Card */}
          <div className="bg-white rounded-2xl border border-[#EFE4E9] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
            {currentShift ? (
              <>
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[#D98BA7]">
                    {currentShift.status === 'em_andamento'
                      ? 'Plantão em andamento agora'
                      : 'Próximo plantão agendado'}
                  </div>
                  <div className="font-display text-xl font-bold text-[#39333A]">
                    {currentShift.patient_name}
                  </div>
                  <div className="text-xs text-[#89818A] tabular-nums">
                    {formatDateTimeBr(currentShift.start_at)} até{' '}
                    {formatDateTimeBr(currentShift.end_at)}
                    {currentShift.patient_address ? ` · ${currentShift.patient_address}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('checkin')}
                    className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-sm font-medium px-5 py-3 cursor-pointer min-h-[44px]"
                  >
                    {currentShift.check_in_at && !currentShift.check_out_at
                      ? 'Finalizar plantão'
                      : 'Iniciar plantão'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('diary')}
                    className="rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] text-[#39333A] text-sm font-medium px-4 py-3 cursor-pointer min-h-[44px]"
                  >
                    Diário de atendimento
                  </button>
                </div>
              </>
            ) : (
              <div className="text-sm text-[#89818A]">
                Nenhum plantão ativo ou agendado no momento.
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('patients')}
              className="bg-white rounded-2xl border border-[#EFE4E9] hover:border-[#D98BA7] p-5 text-left cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#89818A]">Meus pacientes</span>
                <Users className="w-4 h-4 text-[#D98BA7]" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-[#39333A] tabular-nums">
                {patients.length}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vitals')}
              className="bg-white rounded-2xl border border-[#EFE4E9] hover:border-[#D98BA7] p-5 text-left cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#89818A]">Sinais vitais registrados</span>
                <Activity className="w-4 h-4 text-[#D98BA7]" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-[#39333A] tabular-nums">
                {vitals.length}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('schedule')}
              className="bg-white rounded-2xl border border-[#EFE4E9] hover:border-[#D98BA7] p-5 text-left cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#89818A]">Plantões na escala</span>
                <CalendarClock className="w-4 h-4 text-[#D98BA7]" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-[#39333A] tabular-nums">
                {shifts.length}
              </div>
            </button>
          </div>
        </div>
      )}

      {/* MINHA ESCALA */}
      {activeTab === 'schedule' && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A]">Minha Escala</h1>
          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {shifts.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#89818A]">
                Nenhum plantão escalado.
              </div>
            ) : (
              shifts.map((s) => (
                <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#39333A]">{s.patient_name}</div>
                    <div className="text-xs text-[#89818A] mt-0.5 tabular-nums">
                      {formatDateTimeBr(s.start_at)} até {formatDateTimeBr(s.end_at)} · Modelo{' '}
                      {s.shift_type}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-medium text-[#39333A]">
                      {shiftStatusLabel(s.status)}
                    </span>
                    {s.absence_request?.status === 'pendente' && (
                      <span className="text-xs font-semibold text-[#8A642B]">Ausência aguardando análise</span>
                    )}
                    {s.absence_request?.status === 'recusada' && (
                      <span className="text-xs font-medium text-[#8C2D41]">Solicitação anterior não aprovada</span>
                    )}
                    {s.status === 'agendado' && new Date(s.start_at).getTime() > Date.now() && (
                      s.professional_confirmed_at ? (
                        <span className="text-xs font-semibold text-[#1F5B3F]">Presença confirmada</span>
                      ) : (
                        <button type="button" disabled={saving} onClick={() => handleConfirmShift(s.id)} className="rounded-lg bg-[#EAF5ED] px-3 py-2 text-xs font-semibold text-[#1F5B3F] disabled:opacity-50">
                          {saving ? 'Confirmando...' : 'Confirmar presença'}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('checkin')}
                      className="text-xs font-medium text-[#D98BA7] flex items-center gap-1 cursor-pointer"
                    >
                      Check-in/out <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {s.status === 'agendado' && s.absence_request?.status !== 'pendente' && (
                    <div className="w-full">
                      {absenceShiftId === s.id ? (
                        <div className="mt-2 rounded-xl border border-[#EFE4E9] bg-[#FFFCFD] p-3 space-y-2">
                          <label className="block text-xs font-semibold text-[#39333A]">Motivo da impossibilidade de comparecer</label>
                          <textarea
                            rows={2}
                            maxLength={1000}
                            value={absenceReason}
                            onChange={(e) => setAbsenceReason(e.target.value)}
                            placeholder="Conte à Gestão por que não poderá cumprir este plantão..."
                            className="w-full rounded-lg border border-[#EFE4E9] px-3 py-2 text-sm"
                          />
                          <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => { setAbsenceShiftId(''); setAbsenceReason(''); }} className="rounded-lg border border-[#EFE4E9] px-3 py-2 text-xs">Cancelar</button>
                            <button type="button" disabled={saving || absenceReason.trim().length < 5} onClick={() => handleAbsenceRequest(s.id)} className="rounded-lg bg-[#D98BA7] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Enviando...' : 'Enviar solicitação'}</button>
                          </div>
                        </div>
                      ) : (
                        <button type="button" onClick={() => { setAbsenceShiftId(s.id); setAbsenceReason(''); }} className="mt-1 text-xs font-semibold text-[#8F4568] underline underline-offset-2">
                          Informar que não poderei comparecer
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MEUS PACIENTES */}
      {activeTab === 'patients' && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A]">Meus Pacientes</h1>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {patients.length === 0 ? (
              <div className="md:col-span-2 bg-white rounded-2xl border border-[#EFE4E9] p-8 text-center text-sm text-[#89818A]">
                Nenhum paciente vinculado ao seu perfil até o momento.
              </div>
            ) : (
              patients.map((p) => (
                <div key={p.id} className="bg-white rounded-2xl border border-[#EFE4E9] p-5 space-y-2.5">
                  <div className="text-base font-semibold text-[#39333A]">{p.full_name}</div>
                  <div className="text-xs text-[#89818A]">
                    {p.address} {p.city_state ? `· ${p.city_state}` : ''}
                  </div>
                  <div className="border-t border-[#EFE4E9] pt-2.5 text-xs space-y-1.5">
                    <div>
                      <strong className="text-[#39333A]">Orientações assistenciais:</strong>
                      <p className="text-[#89818A] mt-0.5">{p.clinical_notes || '—'}</p>
                    </div>
                    <div>
                      <strong className="text-[#39333A]">Plano de cuidados:</strong>
                      <p className="text-[#89818A] mt-0.5">{p.care_plan || '—'}</p>
                    </div>
                    <div>
                      <strong className="text-[#39333A]">Contato de emergência:</strong>{' '}
                      <span className="text-[#89818A]">
                        {p.emergency_contact || '—'} {p.emergency_phone || ''}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* CHECK-IN / CHECK-OUT */}
      {activeTab === 'checkin' && (
        <ProfissionalCheckInOut shifts={shifts} onCompleted={loadAll} />
      )}

      {/* DIÁRIO DE ATENDIMENTO */}
      {activeTab === 'diary' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#39333A]">
              Diário de Atendimento
            </h1>
            <p className="text-sm text-[#89818A] mt-1">
              Evoluções, alimentação, hidratação e eliminações. Registros finalizados preservam histórico imutável.
            </p>
          </div>

          {isCuidador && (
            <div className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] px-4 py-3 text-xs text-[#39333A] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#D98BA7] shrink-0" />
              <span>
                Seu perfil é <strong>Cuidador(a)</strong>: registros de procedimentos exclusivos de enfermagem ficam bloqueados conforme atribuição legal.
              </span>
            </div>
          )}

          <form
            onSubmit={handleSaveRecord}
            className="bg-white rounded-2xl border border-[#EFE4E9] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#39333A] flex items-center gap-2">
                <FilePlus2 className="w-4 h-4 text-[#D98BA7]" />
                {parentRecordId ? 'Registrar retificação / adendo' : 'Novo registro'}
              </h2>
              {parentRecordId && (
                <button
                  type="button"
                  onClick={() => {
                    setParentRecordId(null);
                    setRecType('evolucao');
                  }}
                  className="text-xs text-[#8C2D41] hover:underline cursor-pointer"
                >
                  Cancelar retificação
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Paciente *</label>
                <select
                  required
                  value={recPatientId}
                  onChange={(e) => setRecPatientId(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Plantão relacionado</label>
                <select value={recShiftId} onChange={(e) => setRecShiftId(e.target.value)} className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm">
                  <option value="">Sem vínculo com plantão</option>
                  {recordShifts.map((shift) => <option key={shift.id} value={shift.id}>{formatDateTimeBr(shift.start_at)} · {shiftStatusLabel(shift.status)}</option>)}
                </select>
                <p className="mt-1 text-[11px] text-[#89818A]">Selecione o plantão correspondente para a Gestão reconhecer a evolução como concluída.</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Tipo de registro *
                </label>
                <select
                  value={recType}
                  onChange={(e) =>
                    setRecType(
                      e.target.value as
                        | 'evolucao'
                        | 'alimentacao_hidratacao'
                        | 'eliminacoes'
                        | 'enfermagem'
                        | 'retificacao',
                    )
                  }
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
                >
                  <option value="evolucao">Evolução e observações</option>
                  <option value="alimentacao_hidratacao">Alimentação e hidratação</option>
                  <option value="eliminacoes">Eliminações</option>
                  <option value="enfermagem" disabled={isCuidador}>
                    Procedimento de enfermagem {isCuidador ? '(Restrito à enfermagem)' : ''}
                  </option>
                  {parentRecordId && <option value="retificacao">Retificação / Adendo</option>}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">Título *</label>
              <input
                type="text"
                required
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder="Ex.: Evolução do turno da manhã"
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">
                Descrição detalhada *
              </label>
              <textarea
                rows={3}
                required
                value={recContent}
                onChange={(e) => setRecContent(e.target.value)}
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Alimentação (opcional)
                </label>
                <input
                  type="text"
                  value={feedingStatus}
                  onChange={(e) => setFeedingStatus(e.target.value)}
                  placeholder="Ex.: Aceitou 80%"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Hidratação (ml)
                </label>
                <input
                  type="number"
                  value={hydrationMl}
                  onChange={(e) => setHydrationMl(e.target.value)}
                  placeholder="Ex.: 250"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Eliminações (se aplicável)
                </label>
                <input
                  type="text"
                  value={eliminationNotes}
                  onChange={(e) => setEliminationNotes(e.target.value)}
                  placeholder="Ex.: Diurese espontânea"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs text-[#39333A] cursor-pointer">
                <Camera className="w-4 h-4 text-[#D98BA7]" />
                <span>{photoFile ? photoFile.name : 'Anexar fotografia autorizada (opcional)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2.5 text-sm font-medium cursor-pointer min-h-[44px]"
              >
                {saving ? 'Salvando...' : 'Finalizar e salvar registro'}
              </button>
            </div>
          </form>

          {/* Existing immutable records */}
          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {records.map((rec) => (
              <div key={rec.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs text-[#89818A] tabular-nums">
                    <strong className="text-[#39333A]">{rec.patient_name}</strong> ·{' '}
                    {recordTypeLabel(rec.record_type)} · {formatDateTimeBr(rec.created_at)}
                  </div>
                  <div className="text-sm font-semibold text-[#39333A]">{rec.title}</div>
                  <p className="text-sm text-[#39333A]/90">{rec.content}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setParentRecordId(rec.id);
                    setRecPatientId(rec.patient_id);
                    setRecType('retificacao');
                    setRecTitle(`Retificação: ${rec.title}`);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="flex items-center gap-1.5 text-xs text-[#D98BA7] hover:text-[#C87493] font-medium shrink-0 cursor-pointer"
                >
                  <ClipboardEdit className="w-3.5 h-3.5" />
                  Retificar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SINAIS VITAIS */}
      {activeTab === 'vitals' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold text-[#39333A]">Sinais Vitais</h1>
          <form
            onSubmit={handleSaveVitals}
            className="bg-white rounded-2xl border border-[#EFE4E9] p-6 space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">Paciente *</label>
              <select
                required
                value={vitPatientId}
                onChange={(e) => setVitPatientId(e.target.value)}
                className="w-full sm:max-w-sm rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">PA (mmHg)</label>
                <input
                  type="text"
                  value={bp}
                  onChange={(e) => setBp(e.target.value)}
                  placeholder="120/80"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">FC (bpm)</label>
                <input
                  type="number"
                  value={hr}
                  onChange={(e) => setHr(e.target.value)}
                  placeholder="75"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Temp (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  value={temp}
                  onChange={(e) => setTemp(e.target.value)}
                  placeholder="36.5"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">SpO2 (%)</label>
                <input
                  type="number"
                  value={spo2}
                  onChange={(e) => setSpo2(e.target.value)}
                  placeholder="98"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">FR (irpm)</label>
                <input
                  type="number"
                  value={rr}
                  onChange={(e) => setRr(e.target.value)}
                  placeholder="16"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Glicemia</label>
                <input
                  type="number"
                  value={glucose}
                  onChange={(e) => setGlucose(e.target.value)}
                  placeholder="98"
                  className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">Observações</label>
              <input
                type="text"
                value={vitNotes}
                onChange={(e) => setVitNotes(e.target.value)}
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2.5 text-sm font-medium cursor-pointer min-h-[44px]"
            >
              Registrar sinais vitais
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {vitals.map((v) => (
              <div key={v.id} className="p-4 space-y-1">
                <div className="text-xs text-[#89818A] tabular-nums">
                  <strong className="text-[#39333A]">{v.patient_name}</strong> ·{' '}
                  {formatDateTimeBr(v.created_at)}
                </div>
                <div className="flex flex-wrap gap-4 text-xs font-mono-tabular text-[#39333A]">
                  <span>PA: {v.blood_pressure || '—'}</span>
                  <span>FC: {v.heart_rate ?? '—'}</span>
                  <span>Temp: {v.temperature ?? '—'}</span>
                  <span>SpO2: {v.oxygen_saturation ?? '—'}%</span>
                  <span>Glicemia: {v.capillary_glucose ?? '—'}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* OCORRÊNCIAS */}
      {activeTab === 'incidents' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold text-[#39333A]">Ocorrências</h1>
          <form
            onSubmit={handleSaveIncident}
            className="bg-white rounded-2xl border border-[#EFE4E9] p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-[#39333A] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#D98BA7]" />
              Comunicar ocorrência à gestão
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Paciente *</label>
                <select
                  required
                  value={incPatientId}
                  onChange={(e) => setIncPatientId(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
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
                  value={incSeverity}
                  onChange={(e) =>
                    setIncSeverity(e.target.value as 'baixa' | 'media' | 'alta' | 'critica')
                  }
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
                >
                  <option value="baixa">Baixa</option>
                  <option value="media">Média</option>
                  <option value="alta">Alta</option>
                  <option value="critica">Crítica</option>
                </select>
              </div>
            </div>
            <input
              type="text"
              required
              value={incTitle}
              onChange={(e) => setIncTitle(e.target.value)}
              placeholder="Título resumido da ocorrência"
              className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
            />
            <textarea
              rows={3}
              required
              value={incDesc}
              onChange={(e) => setIncDesc(e.target.value)}
              placeholder="Descreva o ocorrido..."
              className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              value={incAction}
              onChange={(e) => setIncAction(e.target.value)}
              placeholder="Conduta imediata adotada (opcional)"
              className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2.5 text-sm font-medium cursor-pointer min-h-[44px]"
            >
              Enviar ocorrência
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {incidents.map((inc) => (
              <div key={inc.id} className="p-5 space-y-1">
                <div className="text-xs text-[#89818A] tabular-nums">
                  <strong className="text-[#39333A]">{inc.patient_name}</strong> · Gravidade{' '}
                  {inc.severity} · {formatDateTimeBr(inc.created_at)}
                </div>
                <div className="text-sm font-semibold text-[#39333A]">{inc.title}</div>
                <p className="text-sm text-[#39333A]/90">{inc.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PASSAGEM DE PLANTÃO */}
      {activeTab === 'handover' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Passagem de Plantão
          </h1>
          <form
            onSubmit={handleSaveHandover}
            className="bg-white rounded-2xl border border-[#EFE4E9] p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-[#39333A] flex items-center gap-2">
              <Repeat className="w-4 h-4 text-[#D98BA7]" />
              Registrar passagem de plantão
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">Plantão *</label>
              <select
                required
                value={hndShiftId}
                onChange={(e) => setHndShiftId(e.target.value)}
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.patient_name} — {formatDateTimeBr(s.start_at)}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={3}
              required
              value={hndSummary}
              onChange={(e) => setHndSummary(e.target.value)}
              placeholder="Resumo clínico e comportamental do plantão para o próximo profissional..."
              className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={hndPending}
                onChange={(e) => setHndPending(e.target.value)}
                placeholder="Pendências do turno"
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
              />
              <input
                type="text"
                value={hndMeds}
                onChange={(e) => setHndMeds(e.target.value)}
                placeholder="Alertas / horários de medicação"
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving || shifts.length === 0}
              className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2.5 text-sm font-medium cursor-pointer min-h-[44px]"
            >
              Salvar passagem de plantão
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {handovers.map((h) => (
              <div key={h.id} className="p-5 space-y-1">
                <div className="text-xs text-[#89818A] tabular-nums">
                  <strong className="text-[#39333A]">{h.patient_name}</strong> ·{' '}
                  {h.from_professional_name} · {formatDateTimeBr(h.created_at)}
                </div>
                <p className="text-sm text-[#39333A]">{h.summary}</p>
                {h.pending_tasks && (
                  <p className="text-xs text-[#89818A]">Pendências: {h.pending_tasks}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MEU HISTÓRICO */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A] flex items-center gap-2">
            <History className="w-5 h-5 text-[#D98BA7]" />
            Meu Histórico de Plantões
          </h1>
          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {shifts.map((s) => (
              <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#39333A]">{s.patient_name}</div>
                  <div className="text-xs text-[#89818A] tabular-nums">
                    Previsto: {formatDateTimeBr(s.start_at)} · Entrada:{' '}
                    {formatDateTimeBr(s.check_in_at)} · Saída: {formatDateTimeBr(s.check_out_at)}
                  </div>
                </div>
                <span className="text-xs font-medium text-[#39333A]">
                  {shiftStatusLabel(s.status)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
