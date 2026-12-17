import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  FileText,
  Download,
  HeartHandshake,
  Lock,
  Megaphone,
  X,
} from 'lucide-react';
import {
  apiFetch,
  fetchAuthorizedFileBlobUrl,
  formatDateTimeBr,
  recordTypeLabel,
  shiftStatusLabel,
} from '../../lib/api.ts';
import { ProfileAvatar } from '../ProfileAvatar.tsx';
import type {
  AuthProfile,
  CareRecord,
  DocumentItem,
  Incident,
  Patient,
  Shift,
  VitalSign,
} from '../../types.ts';

interface FamiliarPortalProps {
  profile: AuthProfile;
  activeTab: string;
  onNavigate: (tab: string) => void;
}

export const FamiliarPortal: React.FC<FamiliarPortalProps> = ({
  profile,
  activeTab,
  onNavigate,
}) => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [records, setRecords] = useState<CareRecord[]>([]);
  const [vitals, setVitals] = useState<VitalSign[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [imgFailed, setImgFailed] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  useEffect(() => {
    let mounted = true;
    const load = async (showLoading = false) => {
      if (showLoading && mounted) setLoading(true);
      try {
        const [patRes, shRes, recRes, vitRes, incRes, docRes] = await Promise.all([
          apiFetch<{ patients: Patient[] }>('/api/patients'),
          apiFetch<{ shifts: Shift[] }>('/api/shifts'),
          apiFetch<{ records: CareRecord[] }>('/api/care-records'),
          apiFetch<{ vitals: VitalSign[] }>('/api/vital-signs'),
          apiFetch<{ incidents: Incident[] }>('/api/incidents'),
          apiFetch<{ documents: DocumentItem[] }>('/api/documents'),
        ]);
        if (!mounted) return;
        setPatients(patRes.patients);
        setSelectedPatientId((current) =>
          patRes.patients.some((patient) => patient.id === current)
            ? current
            : patRes.patients[0]?.id ?? '',
        );
        setShifts(shRes.shifts);
        setRecords(recRes.records);
        setVitals(vitRes.vitals);
        setIncidents(incRes.incidents);
        setDocuments(docRes.documents);
      } catch (error) {
        console.error('Falha ao atualizar o Portal da Família:', error);
      } finally {
        if (mounted && showLoading) setLoading(false);
      }
    };
    void load(true);
    // Mantém o acompanhamento atualizado enquanto o familiar estiver com o portal aberto.
    const refreshId = window.setInterval(() => void load(false), 30000);
    return () => {
      mounted = false;
      window.clearInterval(refreshId);
    };
  }, []);

  const currentPatient = patients.find((p) => p.id === selectedPatientId) || patients[0];
  const patShifts = shifts.filter((s) => !currentPatient || s.patient_id === currentPatient.id);
  const patRecords = records.filter((r) => !currentPatient || r.patient_id === currentPatient.id);
  const patVitals = vitals.filter((v) => !currentPatient || v.patient_id === currentPatient.id);
  const patIncidents = incidents.filter(
    (i) => !currentPatient || i.patient_id === currentPatient.id,
  );
  const patDocs = documents.filter(
    (d) =>
      d.category !== 'comunicado' && (!currentPatient || d.patient_id === currentPatient.id),
  );
  const announcements = documents.filter((d) => d.category === 'comunicado');

  const ongoingOrLatestShift =
    patShifts.find((s) => s.status === 'em_andamento') || patShifts[0];

  const openFile = async (doc: DocumentItem) => {
    const url = await fetchAuthorizedFileBlobUrl(doc.id);
    setPreviewUrl(url);
    setPreviewMime(doc.mime_type);
    setPreviewTitle(doc.title);
  };

  if (loading) {
    return <div className="py-12 text-sm text-[#89818A]">Carregando Portal da Família...</div>;
  }

  if (patients.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-[#EFE4E9] p-10 text-center space-y-2">
        <HeartHandshake className="w-8 h-8 text-[#D98BA7] mx-auto" />
        <h2 className="font-display text-lg font-semibold text-[#39333A]">
          Nenhum paciente vinculado no momento
        </h2>
        <p className="text-sm text-[#89818A]">
          Solicite à coordenação da S&amp;L Acolher o vínculo do paciente à sua conta familiar.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Patient selector if multiple */}
      {patients.length > 1 && (
        <div className="bg-white rounded-2xl border border-[#EFE4E9] p-4 flex items-center justify-between gap-4">
          <span className="text-xs font-medium text-[#89818A]">Paciente em acompanhamento:</span>
          <select
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            className="rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm font-medium text-[#39333A]"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* INÍCIO */}
      {activeTab === 'home' && currentPatient && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden grid grid-cols-1 lg:grid-cols-5 items-stretch">
            <div className="lg:col-span-3 p-6 sm:p-8 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#D98BA7]">
                  Acompanhamento Familiar · {profile.fullName}
                </p>
                <div className="mt-2 flex items-center gap-3"><ProfileAvatar entityType="patient" entityId={currentPatient.id} name={currentPatient.full_name} photoUrl={currentPatient.photo_url} size="lg" readOnly /><h1 className="font-display text-2xl font-bold text-[#39333A]">Cuidado de {currentPatient.full_name}</h1></div>
                <p className="text-sm text-[#89818A] mt-2 leading-relaxed">
                  Acompanhe com tranquilidade os horários de chegada e saída, a evolução autorizada e os comunicados da nossa equipe.
                </p>
              </div>

              {ongoingOrLatestShift ? (
                <div className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-[#39333A]">
                    Situação atual do plantão: {shiftStatusLabel(ongoingOrLatestShift.status)}
                  </div>
                  <div className="text-xs text-[#89818A]">
                    Profissional responsável:{' '}
                    <strong className="text-[#39333A]">
                      {ongoingOrLatestShift.professional_name || 'A definir'}
                    </strong>
                  </div>
                  <div className="text-xs text-[#89818A] tabular-nums">
                    Entrada: {formatDateTimeBr(ongoingOrLatestShift.check_in_at)} · Saída:{' '}
                    {formatDateTimeBr(ongoingOrLatestShift.check_out_at)}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#89818A]">
                  Nenhum plantão registrado recentemente.
                </div>
              )}
            </div>

            <div className="lg:col-span-2 bg-[#F7E8EE] min-h-[220px]">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/family_care_hands_1797458605055.jpg"
                  alt="Atendimento humanizado em domicílio"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8">
                  <HeartHandshake className="w-14 h-14 text-[#D98BA7]/50" />
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('records')}
              className="bg-white rounded-2xl border border-[#EFE4E9] hover:border-[#D98BA7] p-5 text-left cursor-pointer"
            >
              <div className="text-xs text-[#89818A]">Registros liberados</div>
              <div className="mt-2 font-display text-2xl font-bold text-[#39333A] tabular-nums">
                {patRecords.length}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vitals')}
              className="bg-white rounded-2xl border border-[#EFE4E9] hover:border-[#D98BA7] p-5 text-left cursor-pointer"
            >
              <div className="text-xs text-[#89818A]">Sinais vitais autorizados</div>
              <div className="mt-2 font-display text-2xl font-bold text-[#39333A] tabular-nums">
                {patVitals.length}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="bg-white rounded-2xl border border-[#EFE4E9] hover:border-[#D98BA7] p-5 text-left cursor-pointer"
            >
              <div className="text-xs text-[#89818A]">Comunicados da equipe</div>
              <div className="mt-2 font-display text-2xl font-bold text-[#39333A] tabular-nums">
                {announcements.length}
              </div>
            </button>
          </div>
        </div>
      )}

      {/* PLANTÕES */}
      {activeTab === 'shifts' && currentPatient && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A] flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-[#D98BA7]" />
            Plantões e Presença
          </h1>
          {!currentPatient.can_view_schedule && !currentPatient.can_view_attendance ? (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] p-8 text-center text-sm text-[#89818A] flex items-center justify-center gap-2">
              <Lock className="w-4 h-4 text-[#D98BA7]" />
              Visualização de escalas não habilitada para este acesso pela gestão.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
              {patShifts.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#89818A]">
                  Nenhum plantão cadastrado.
                </div>
              ) : (
                patShifts.map((s) => (
                  <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-[#39333A]">
                        Profissional: {s.professional_name || 'A definir'}
                      </div>
                      <div className="text-xs text-[#89818A] tabular-nums">
                        Previsto: {formatDateTimeBr(s.start_at)} até {formatDateTimeBr(s.end_at)}
                      </div>
                      {Boolean(currentPatient.can_view_attendance) && (
                        <div className="text-xs text-[#39333A] tabular-nums">
                          Entrada: {formatDateTimeBr(s.check_in_at)} · Saída:{' '}
                          {formatDateTimeBr(s.check_out_at)}
                        </div>
                      )}
                    </div>
                    <span className="text-xs font-medium text-[#1F5B3F]">
                      {shiftStatusLabel(s.status)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* REGISTROS DE ATENDIMENTO */}
      {activeTab === 'records' && currentPatient && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Registros de Atendimento
          </h1>
          {!currentPatient.can_view_care_records ? (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] p-8 text-center text-sm text-[#89818A]">
              Visualização de registros não habilitada pela gestão.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
              {patRecords.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#89818A]">
                  Nenhum registro liberado para visualização até o momento.
                </div>
              ) : (
                patRecords.map((r) => (
                  <div key={r.id} className="p-5 space-y-1.5">
                    <div className="text-xs text-[#89818A] tabular-nums">
                      {recordTypeLabel(r.record_type)} · Por {r.professional_name} ·{' '}
                      {formatDateTimeBr(r.created_at)}
                    </div>
                    <div className="text-base font-semibold text-[#39333A]">{r.title}</div>
                    <p className="text-sm text-[#39333A]/90 leading-relaxed">{r.content}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* SINAIS VITAIS */}
      {activeTab === 'vitals' && currentPatient && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A] flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#D98BA7]" />
            Sinais Vitais
          </h1>
          {!currentPatient.can_view_vital_signs ? (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] p-8 text-center text-sm text-[#89818A]">
              Visualização de sinais vitais não habilitada pela gestão.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
              {patVitals.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#89818A]">
                  Nenhum sinal vital liberado no momento.
                </div>
              ) : (
                patVitals.map((v) => (
                  <div key={v.id} className="p-5 space-y-1.5">
                    <div className="text-xs text-[#89818A] tabular-nums">
                      {formatDateTimeBr(v.created_at)} · Aferido por {v.professional_name}
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs font-mono-tabular text-[#39333A]">
                      <span>PA: {v.blood_pressure || '—'}</span>
                      <span>FC: {v.heart_rate ? `${v.heart_rate} bpm` : '—'}</span>
                      <span>Temp: {v.temperature ? `${v.temperature} °C` : '—'}</span>
                      <span>SpO2: {v.oxygen_saturation ? `${v.oxygen_saturation}%` : '—'}</span>
                      <span>Glicemia: {v.capillary_glucose ? `${v.capillary_glucose} mg/dL` : '—'}</span>
                    </div>
                    {v.notes && <p className="text-xs text-[#89818A]">{v.notes}</p>}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* OCORRÊNCIAS */}
      {activeTab === 'incidents' && currentPatient && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A] flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-[#D98BA7]" />
            Ocorrências Disponibilizadas
          </h1>
          {!currentPatient.can_view_incidents ? (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] p-8 text-center text-sm text-[#89818A]">
              Visualização de ocorrências não habilitada para este familiar.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {patIncidents.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#89818A]">
                Nenhuma ocorrência registrada até o momento.
              </div>
            ) : (
              patIncidents.map((inc) => (
                <div key={inc.id} className="p-5 space-y-1.5">
                  <div className="text-xs text-[#89818A] tabular-nums">
                    {formatDateTimeBr(inc.created_at)} · Status: {inc.status}
                  </div>
                  <div className="text-base font-semibold text-[#39333A]">{inc.title}</div>
                  <p className="text-sm text-[#39333A]/90">{inc.description}</p>
                  {inc.resolution_notes && (
                    <p className="text-xs text-[#1F5B3F] bg-[#DCEFE5]/50 rounded-lg px-3 py-2">
                      Retorno da coordenação: {inc.resolution_notes}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
          )}
        </div>
      )}

      {/* HISTÓRICO UNIFICADO */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Histórico de Atendimentos
          </h1>
          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {patShifts.length === 0 && patRecords.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#89818A]">
                Nenhum histórico disponível ainda.
              </div>
            ) : (
              patRecords.map((r) => (
                <div key={r.id} className="p-5 space-y-1">
                  <div className="text-xs text-[#89818A] tabular-nums">
                    {formatDateTimeBr(r.created_at)} · {r.professional_name}
                  </div>
                  <div className="text-sm font-semibold text-[#39333A]">{r.title}</div>
                  <p className="text-xs text-[#89818A]">{r.content}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* DOCUMENTOS E FOTOS AUTORIZADAS */}
      {activeTab === 'documents' && currentPatient && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#D98BA7]" />
            Documentos e Fotos Autorizadas
          </h1>
          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {patDocs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#89818A]">
                Nenhum documento ou foto disponibilizado.
              </div>
            ) : (
              patDocs.map((doc) => (
                <div key={doc.id} className="p-5 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-[#39333A]">{doc.title}</div>
                    <div className="text-xs text-[#89818A] tabular-nums">
                      {formatDateTimeBr(doc.created_at)}
                    </div>
                  </div>
                  {doc.file_name && (
                    <button
                      type="button"
                      onClick={() => openFile(doc)}
                      className="rounded-xl border border-[#EFE4E9] px-3 py-1.5 text-xs font-medium text-[#39333A] hover:bg-[#FDF8FA] cursor-pointer"
                    >
                      Visualizar
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* COMUNICADOS */}
      {activeTab === 'announcements' && (
        <div className="space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#39333A] flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[#D98BA7]" />
            Comunicados S&amp;L Acolher
          </h1>
          <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
            {announcements.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#89818A]">
                Nenhum comunicado publicado no momento.
              </div>
            ) : (
              announcements.map((a) => (
                <div key={a.id} className="p-5 space-y-1.5">
                  <div className="text-xs text-[#89818A] tabular-nums">
                    {formatDateTimeBr(a.created_at)}
                  </div>
                  <div className="text-base font-semibold text-[#39333A]">{a.title}</div>
                  {a.description && (
                    <p className="text-sm text-[#39333A]/90 leading-relaxed">{a.description}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* File preview modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/50 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EFE4E9] flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-[#39333A]">
                {previewTitle}
              </span>
              <div className="flex items-center gap-3">
                <a href={previewUrl} download={previewTitle} className="inline-flex items-center gap-1.5 rounded-lg bg-[#FDF1F5] px-3 py-1.5 text-xs font-medium text-[#A64D78]">
                  <Download className="h-3.5 w-3.5" /> Baixar arquivo
                </a>
                <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
                className="p-1 text-[#89818A] cursor-pointer"
              >
                <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto bg-[#FDF8FA] flex items-center justify-center">
              {previewMime?.startsWith('image/') ? (
                <img
                  src={previewUrl}
                  alt={previewTitle}
                  referrerPolicy="no-referrer"
                  className="max-h-[70vh] rounded-xl object-contain"
                />
              ) : (
                <iframe
                  src={previewUrl}
                  title={previewTitle}
                  className="w-full h-[70vh] rounded-xl bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
