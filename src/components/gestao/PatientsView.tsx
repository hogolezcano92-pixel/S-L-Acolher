import React, { useEffect, useState } from 'react';
import {
  Edit3,
  FileText,
  Trash2,
  Plus,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch, formatDateBr, formatDateTimeBr } from '../../lib/api.ts';
import { ProfileAvatar, uploadProfilePhoto } from '../ProfileAvatar.tsx';
import { createCompletePatientRecordPdf } from '../../lib/pdfReport.ts';
import type { CareRecord, DocumentItem, Patient, Professional, ProfessionalAssignment, VitalSign, Incident, Shift, Handover } from '../../types.ts';

export const PatientsView: React.FC = () => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [assignments, setAssignments] = useState<ProfessionalAssignment[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'ativo' | 'inativo'>('ativo');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [patientHistory, setPatientHistory] = useState<CareRecord[]>([]);
  const [patientDocs, setPatientDocs] = useState<DocumentItem[]>([]);
  const [patientVitals, setPatientVitals] = useState<VitalSign[]>([]);
  const [patientIncidents, setPatientIncidents] = useState<Incident[]>([]);
  const [patientShifts, setPatientShifts] = useState<Shift[]>([]);
  const [patientHandovers, setPatientHandovers] = useState<Handover[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [assignProfId, setAssignProfId] = useState('');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [cpfMasked, setCpfMasked] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [cityState, setCityState] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [carePlan, setCarePlan] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [status, setStatus] = useState<'ativo' | 'inativo'>('ativo');
  const [saving, setSaving] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [clinicalProfile, setClinicalProfile] = useState({
    sex: '', bloodType: '', allergies: '', diagnoses: '', comorbidities: '', surgeries: '',
    hospitalizations: '', medications: '', mobility: '', functionalDependency: '', fallRisk: '',
    diet: '', swallowing: '', skinWounds: '', assistiveDevices: '', physicianName: '',
    physicianPhone: '', specialCare: '', careGoals: '',
  });
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewName, setPdfPreviewName] = useState('Prontuário completo');

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [patRes, profRes] = await Promise.all([
        apiFetch<{ patients: Patient[] }>('/api/patients'),
        apiFetch<{ professionals: Professional[]; assignments: ProfessionalAssignment[] }>(
          '/api/professionals',
        ),
      ]);
      setPatients(patRes.patients);
      setProfessionals(profRes.professionals);
      setAssignments(profRes.assignments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar pacientes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openDetail = async (patient: Patient) => {
    setSelectedPatient(patient);
    setDetailLoading(true);
    try {
      const [recRes, docRes, vitalRes, incidentRes, shiftRes, handoverRes] = await Promise.all([
        apiFetch<{ records: CareRecord[] }>(`/api/care-records?patientId=${patient.id}`),
        apiFetch<{ documents: DocumentItem[] }>('/api/documents'),
        apiFetch<{ vitals: VitalSign[] }>(`/api/vital-signs?patientId=${patient.id}`),
        apiFetch<{ incidents: Incident[] }>('/api/incidents'),
        apiFetch<{ shifts: Shift[] }>('/api/shifts'),
        apiFetch<{ handovers: Handover[] }>('/api/handovers'),
      ]);
      setPatientHistory(recRes.records.filter((item) => item.patient_id === patient.id));
      setPatientDocs(docRes.documents.filter((item) => item.patient_id === patient.id));
      setPatientVitals(vitalRes.vitals.filter((item) => item.patient_id === patient.id));
      setPatientIncidents(incidentRes.incidents.filter((item) => item.patient_id === patient.id));
      setPatientShifts(shiftRes.shifts.filter((item) => item.patient_id === patient.id));
      setPatientHandovers(handoverRes.handovers.filter((item) => item.patient_id === patient.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar o prontuário completo.');
      setPatientHistory([]);
      setPatientDocs([]);
      setPatientVitals([]);
      setPatientIncidents([]);
      setPatientShifts([]);
      setPatientHandovers([]);
    } finally {
      setDetailLoading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setPendingPhoto(null);
    setFullName('');
    setBirthDate('');
    setCpfMasked('');
    setPhone('');
    setAddress('');
    setCityState('');
    setEmergencyContact('');
    setEmergencyPhone('');
    setClinicalNotes('');
    setCarePlan('');
    setInternalNotes('');
    setClinicalProfile({
      sex: '', bloodType: '', allergies: '', diagnoses: '', comorbidities: '', surgeries: '',
      hospitalizations: '', medications: '', mobility: '', functionalDependency: '', fallRisk: '',
      diet: '', swallowing: '', skinWounds: '', assistiveDevices: '', physicianName: '',
      physicianPhone: '', specialCare: '', careGoals: '',
    });
    setStatus('ativo');
    setModalOpen(true);
  };

  const openEdit = (p: Patient) => {
    setEditing(p);
    setPendingPhoto(null);
    setFullName(p.full_name);
    setBirthDate(p.birth_date || '');
    setCpfMasked(p.cpf_masked || '');
    setPhone(p.phone || '');
    setAddress(p.address);
    setCityState(p.city_state || '');
    setEmergencyContact(p.emergency_contact || '');
    setEmergencyPhone(p.emergency_phone || '');
    setClinicalNotes(p.clinical_notes || '');
    setCarePlan(p.care_plan || '');
    setInternalNotes(p.internal_management_notes || '');
    setClinicalProfile({
      sex: p.sex || '', bloodType: p.blood_type || '', allergies: p.allergies || '',
      diagnoses: p.diagnoses || '', comorbidities: p.comorbidities || '', surgeries: p.surgeries || '',
      hospitalizations: p.hospitalizations || '', medications: p.medications || '', mobility: p.mobility || '',
      functionalDependency: p.functional_dependency || '', fallRisk: p.fall_risk || '', diet: p.diet || '',
      swallowing: p.swallowing || '', skinWounds: p.skin_wounds || '', assistiveDevices: p.assistive_devices || '',
      physicianName: p.physician_name || '', physicianPhone: p.physician_phone || '',
      specialCare: p.special_care || '', careGoals: p.care_goals || '',
    });
    setStatus(p.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        fullName,
        birthDate,
        cpfMasked,
        phone,
        address,
        cityState,
        emergencyContact,
        emergencyPhone,
        clinicalNotes,
        carePlan,
        internalManagementNotes: internalNotes,
        ...clinicalProfile,
        status,
      };
      if (editing) {
        await apiFetch(`/api/patients/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        const created = await apiFetch<{ patient: Patient }>('/api/patients', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (pendingPhoto) await uploadProfilePhoto('patient', created.patient.id, pendingPhoto);
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar paciente.');
    } finally {
      setSaving(false);
    }
  };

  const handleLinkProfessional = async () => {
    if (!selectedPatient || !assignProfId) return;
    try {
      await apiFetch('/api/assignments', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatient.id,
          professionalId: assignProfId,
          isPrimary: true,
        }),
      });
      setAssignProfId('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao vincular profissional.');
    }
  };

  const handleRemovePatient = async (patient: Patient) => {
    const confirmed = window.confirm(`Remover o cadastro de ${patient.full_name}? O paciente sairá das listas ativas, mas prontuário, evoluções, sinais vitais, documentos e demais históricos serão preservados.`);
    if (!confirmed) return;
    setError(null);
    try {
      await apiFetch(`/api/patients?id=${encodeURIComponent(patient.id)}`, { method: 'DELETE' });
      if (selectedPatient?.id === patient.id) setSelectedPatient(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível remover o paciente.');
    }
  };

  const handleUnlinkProfessional = async (professionalId: string) => {
    if (!selectedPatient) return;
    try {
      await apiFetch('/api/assignments', {
        method: 'DELETE',
        body: JSON.stringify({
          patientId: selectedPatient.id,
          professionalId,
        }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao desvincular profissional.');
    }
  };

  const clinicalFieldGroups: Array<{ title: string; fields: Array<{ key: keyof typeof clinicalProfile; label: string; placeholder?: string }> }> = [
    { title: 'Identificação clínica', fields: [
      { key: 'sex', label: 'Sexo (conforme cadastro/documentação)' },
      { key: 'bloodType', label: 'Tipo sanguíneo' },
    ] },
    { title: 'Histórico de saúde', fields: [
      { key: 'diagnoses', label: 'Diagnósticos' }, { key: 'comorbidities', label: 'Doenças preexistentes / comorbidades' },
      { key: 'surgeries', label: 'Cirurgias anteriores' }, { key: 'hospitalizations', label: 'Internações anteriores' },
      { key: 'allergies', label: 'Alergias e reações conhecidas' }, { key: 'medications', label: 'Medicamentos, doses e horários' },
    ] },
    { title: 'Avaliação funcional e segurança', fields: [
      { key: 'mobility', label: 'Mobilidade e transferências' }, { key: 'functionalDependency', label: 'Grau de dependência / atividades diárias' },
      { key: 'fallRisk', label: 'Risco de queda e medidas preventivas' }, { key: 'assistiveDevices', label: 'Dispositivos e equipamentos de apoio' },
    ] },
    { title: 'Cuidados especiais', fields: [
      { key: 'diet', label: 'Alimentação, dieta e hidratação' }, { key: 'swallowing', label: 'Deglutição / risco de engasgo' },
      { key: 'skinWounds', label: 'Pele, lesões e feridas' }, { key: 'specialCare', label: 'Cuidados especiais, restrições e alertas' },
    ] },
    { title: 'Referência e plano assistencial', fields: [
      { key: 'physicianName', label: 'Médico de referência' }, { key: 'physicianPhone', label: 'Contato do médico' },
      { key: 'careGoals', label: 'Objetivos e orientações individualizadas' },
    ] },
  ];

  const generateCompleteRecord = () => {
    if (!selectedPatient) return;
    const blob = createCompletePatientRecordPdf({
      patient: selectedPatient, careRecords: patientHistory, vitalSigns: patientVitals,
      shifts: patientShifts, incidents: patientIncidents, handovers: patientHandovers, documents: patientDocs,
    });
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    setPdfPreviewUrl(URL.createObjectURL(blob));
    const safe = selectedPatient.full_name.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
    setPdfPreviewName(`prontuario-completo-${safe}.pdf`);
  };

  const filtered = patients.filter((p) => {
    if (statusFilter !== 'todos' && p.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.full_name.toLowerCase().includes(q) ||
      p.address.toLowerCase().includes(q) ||
      (p.emergency_contact || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">Pacientes</h1>
          <p className="text-sm text-[#89818A] mt-1">
            Cadastro assistencial, endereços, contatos de emergência e equipe vinculada.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-xs font-medium px-4 py-2.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Cadastrar paciente
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#89818A] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, endereço ou responsável..."
            className="w-full rounded-xl border border-[#EFE4E9] bg-white pl-10 pr-4 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-white border border-[#EFE4E9] rounded-xl shrink-0">
          {(['ativo', 'inativo', 'todos'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#F7E8EE] text-[#39333A]'
                  : 'text-[#89818A] hover:text-[#39333A]'
              }`}
            >
              {st === 'ativo' ? 'Ativos' : st === 'inativo' ? 'Inativos' : 'Todos'}
            </button>
          ))}
        </div>
      </div>

      {/* Patient List + Detail Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
          {loading ? (
            <div className="p-8 text-sm text-[#89818A]">Carregando pacientes...</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#39333A]">Nenhum paciente encontrado</p>
              <p className="text-xs text-[#89818A] mt-1">
                Cadastre um novo paciente ou ajuste os filtros da busca.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE4E9]">
              {filtered.map((p) => {
                const isSelected = selectedPatient?.id === p.id;
                const assignedCount = assignments.filter((a) => a.patient_id === p.id).length;
                return (
                  <div
                    key={p.id}
                    className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                      isSelected ? 'bg-[#FDF8FA]' : 'hover:bg-[#FDF8FA]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openDetail(p)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 text-base font-semibold text-[#39333A]">
                        <ProfileAvatar entityType="patient" entityId={p.id} name={p.full_name} photoUrl={p.photo_url} size="md" onUploaded={(url) => setPatients((items) => items.map((item) => item.id === p.id ? { ...item, photo_url: url } : item))} />
                        <span className="truncate">{p.full_name}</span>
                        {p.is_demo === 1 && (
                          <span className="text-[11px] font-normal text-[#89818A]">· Demo</span>
                        )}
                      </div>
                      <div className="text-xs text-[#89818A] mt-1 truncate">
                        {p.address}
                        {p.city_state ? ` · ${p.city_state}` : ''}
                      </div>
                      <div className="text-xs text-[#89818A] mt-1.5 flex flex-wrap items-center gap-2">
                        <span>
                          Situação:{' '}
                          <strong
                            className={
                              p.status === 'ativo' ? 'text-[#1F5B3F]' : 'text-[#8C2D41]'
                            }
                          >
                            {p.status === 'ativo' ? 'Ativo' : 'Inativo'}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {assignedCount} profissional(is) vinculado(s)
                        </span>
                        {p.emergency_contact && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Resp.: {p.emergency_contact}</span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openDetail(p)}
                        className="rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#F7E8EE]/50 px-3 py-1.5 text-xs font-medium text-[#39333A] cursor-pointer"
                      >
                        Prontuário
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        aria-label={`Editar ${p.full_name}`}
                        className="p-2 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] text-[#89818A] hover:text-[#39333A] cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemovePatient(p)}
                        aria-label={`Remover cadastro de ${p.full_name}`}
                        title="Remover cadastro e preservar histórico"
                        className="p-2 rounded-xl border border-[#F0D7DE] bg-white hover:bg-[#FFF7F8] text-[#8C2D41] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="bg-white rounded-2xl border border-[#EFE4E9] p-5 h-fit">
          {!selectedPatient ? (
            <div className="py-10 text-center text-xs text-[#89818A]">
              Selecione um paciente na lista para visualizar orientações assistenciais, profissionais vinculados e histórico recente.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#39333A]">
                    {selectedPatient.full_name}
                  </h3>
                  <p className="text-xs text-[#89818A] mt-0.5">
                    Nascimento: {formatDateBr(selectedPatient.birth_date)} · Tel:{' '}
                    {selectedPatient.phone || '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={generateCompleteRecord}
                  disabled={detailLoading}
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] disabled:opacity-50 text-white px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Gerar / visualizar PDF
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPatient(null)}
                  className="p-1.5 rounded-lg text-[#89818A] hover:bg-[#FDF8FA] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="border-t border-[#EFE4E9] pt-4 space-y-2 text-xs">
                <div>
                  <span className="font-semibold text-[#39333A]">Contato de emergência: </span>
                  <span className="text-[#89818A]">
                    {selectedPatient.emergency_contact || '—'}{' '}
                    {selectedPatient.emergency_phone
                      ? `(${selectedPatient.emergency_phone})`
                      : ''}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#39333A]">Informações clínicas: </span>
                  <p className="text-[#89818A] mt-0.5 leading-relaxed">
                    {selectedPatient.clinical_notes || 'Não informado.'}
                  </p>
                </div>
                <div>
                  <span className="font-semibold text-[#39333A]">Plano assistencial: </span>
                  <p className="text-[#89818A] mt-0.5 leading-relaxed">
                    {selectedPatient.care_plan || 'Não informado.'}
                  </p>
                </div>
                {selectedPatient.internal_management_notes && (
                  <div className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-3">
                    <div className="font-semibold text-[#39333A]">
                      Anotações internas da gestão
                    </div>
                    <p className="text-[#89818A] mt-1">
                      {selectedPatient.internal_management_notes}
                    </p>
                  </div>
                )}
              </div>

              <details className="border-t border-[#EFE4E9] pt-4">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold text-[#39333A]">
                  <span>Perfil clínico estruturado</span><span className="text-[#D98BA7]">Dados de saúde</span>
                </summary>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                  {([
                    ['Sexo', selectedPatient.sex], ['Tipo sanguíneo', selectedPatient.blood_type],
                    ['Alergias', selectedPatient.allergies], ['Diagnósticos', selectedPatient.diagnoses],
                    ['Comorbidades', selectedPatient.comorbidities], ['Cirurgias', selectedPatient.surgeries],
                    ['Internações', selectedPatient.hospitalizations], ['Medicamentos', selectedPatient.medications],
                    ['Mobilidade', selectedPatient.mobility], ['Dependência funcional', selectedPatient.functional_dependency],
                    ['Risco de queda', selectedPatient.fall_risk], ['Alimentação / dieta', selectedPatient.diet],
                    ['Deglutição', selectedPatient.swallowing], ['Pele / feridas', selectedPatient.skin_wounds],
                    ['Dispositivos assistivos', selectedPatient.assistive_devices], ['Médico de referência', selectedPatient.physician_name],
                    ['Contato médico', selectedPatient.physician_phone], ['Cuidados especiais', selectedPatient.special_care],
                    ['Objetivos de cuidado', selectedPatient.care_goals],
                  ] as Array<[string, string | null | undefined]>).map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-[#FDF8FA] p-2.5">
                      <div className="text-[11px] font-semibold text-[#39333A]">{label}</div>
                      <p className="mt-1 text-xs text-[#6F6870] whitespace-pre-wrap">{value || 'Não informado'}</p>
                    </div>
                  ))}
                </div>
              </details>

              {/* Linked Professionals */}
              <div className="border-t border-[#EFE4E9] pt-4">
                <div className="text-xs font-semibold text-[#39333A] mb-2">
                  Profissionais vinculados
                </div>
                <div className="space-y-1.5 mb-3">
                  {assignments
                    .filter((a) => a.patient_id === selectedPatient.id)
                    .map((a) => {
                      const prof = professionals.find((pr) => pr.id === a.professional_id);
                      return (
                        <div
                          key={a.id}
                          className="flex items-center justify-between text-xs bg-[#FDF8FA] rounded-lg px-3 py-2"
                        >
                          <span className="text-[#39333A] font-medium">
                            {prof?.full_name || 'Profissional'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUnlinkProfessional(a.professional_id)}
                            className="text-[#8C2D41] hover:underline cursor-pointer"
                          >
                            Remover
                          </button>
                        </div>
                      );
                    })}
                </div>
                <div className="flex gap-2">
                  <select
                    value={assignProfId}
                    onChange={(e) => setAssignProfId(e.target.value)}
                    className="flex-1 rounded-xl border border-[#EFE4E9] bg-white px-2.5 py-2 text-xs text-[#39333A] focus:border-[#D98BA7] focus:outline-none"
                  >
                    <option value="">Vincular profissional...</option>
                    {professionals
                      .filter((pr) => pr.status === 'ativo')
                      .map((pr) => (
                        <option key={pr.id} value={pr.id}>
                          {pr.full_name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleLinkProfessional}
                    disabled={!assignProfId}
                    className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] disabled:opacity-50 text-white px-3 py-2 text-xs font-medium cursor-pointer flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Vincular
                  </button>
                </div>
              </div>

              {/* Unified operational record */}
              <div className="border-t border-[#EFE4E9] pt-4 space-y-2">
                <div className="text-xs font-semibold text-[#39333A]">Prontuário operacional</div>
                {detailLoading ? (
                  <p className="text-xs text-[#89818A] py-2">Carregando histórico do paciente...</p>
                ) : (
                  <>
                    <details className="group rounded-xl border border-[#EFE4E9] p-3" open>
                      <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold text-[#39333A]">
                        <span>Registros de atendimento</span><span className="text-[#D98BA7]">{patientHistory.length}</span>
                      </summary>
                      <div className="mt-3 space-y-2 max-h-56 overflow-y-auto">
                        {patientHistory.length ? patientHistory.map((rec) => (
                          <div key={rec.id} className="border-b border-[#F3EAF0] pb-2 text-xs">
                            <div className="font-medium text-[#39333A]">{rec.title}</div>
                            <p className="text-[#6F6870] mt-1 whitespace-pre-wrap">{rec.content}</p>
                            <div className="text-[11px] text-[#89818A] mt-1">{rec.professional_name || 'Profissional'} · {formatDateTimeBr(rec.created_at)}</div>
                          </div>
                        )) : <p className="text-xs text-[#89818A]">Nenhum registro localizado.</p>}
                      </div>
                    </details>
                    <details className="rounded-xl border border-[#EFE4E9] p-3">
                      <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold text-[#39333A]">
                        <span>Sinais vitais</span><span className="text-[#D98BA7]">{patientVitals.length}</span>
                      </summary>
                      <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
                        {patientVitals.length ? patientVitals.map((v) => (
                          <div key={v.id} className="rounded-lg bg-[#FDF8FA] p-2 text-xs">
                            <div className="text-[11px] text-[#89818A] mb-1">{v.professional_name || 'Profissional'} · {formatDateTimeBr(v.created_at)}</div>
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#39333A]">
                              {v.blood_pressure && <span>PA: {v.blood_pressure}</span>}
                              {v.heart_rate != null && <span>FC: {v.heart_rate} bpm</span>}
                              {v.temperature != null && <span>Temp.: {v.temperature} °C</span>}
                              {v.oxygen_saturation != null && <span>SpO₂: {v.oxygen_saturation}%</span>}
                              {v.respiratory_rate != null && <span>FR: {v.respiratory_rate} irpm</span>}
                              {v.capillary_glucose != null && <span>Glicemia: {v.capillary_glucose}</span>}
                            </div>
                            {v.notes && <p className="text-[#6F6870] mt-1">{v.notes}</p>}
                          </div>
                        )) : <p className="text-xs text-[#89818A]">Nenhum sinal vital registrado.</p>}
                      </div>
                    </details>
                    <details className="rounded-xl border border-[#EFE4E9] p-3">
                      <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold text-[#39333A]">
                        <span>Escalas e frequência</span><span className="text-[#D98BA7]">{patientShifts.length}</span>
                      </summary>
                      <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
                        {patientShifts.length ? patientShifts.map((shift) => (
                          <div key={shift.id} className="border-b border-[#F3EAF0] pb-2 text-xs">
                            <div className="font-medium text-[#39333A]">{formatDateTimeBr(shift.start_at)} – {formatDateTimeBr(shift.end_at)}</div>
                            <div className="text-[#89818A] mt-1">{shift.professional_name || shift.replacement_name || 'Sem profissional'} · {shift.status.replace('_', ' ')}</div>
                            {(shift.check_in_at || shift.check_out_at) && <div className="text-[#6F6870] mt-1">Entrada: {shift.check_in_at ? formatDateTimeBr(shift.check_in_at) : '—'} · Saída: {shift.check_out_at ? formatDateTimeBr(shift.check_out_at) : '—'}</div>}
                            {shift.final_notes && <p className="text-[#6F6870] mt-1">{shift.final_notes}</p>}
                          </div>
                        )) : <p className="text-xs text-[#89818A]">Nenhum plantão localizado.</p>}
                      </div>
                    </details>
                    <details className="rounded-xl border border-[#EFE4E9] p-3">
                      <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold text-[#39333A]">
                        <span>Ocorrências</span><span className="text-[#D98BA7]">{patientIncidents.length}</span>
                      </summary>
                      <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
                        {patientIncidents.length ? patientIncidents.map((item) => (
                          <div key={item.id} className="border-b border-[#F3EAF0] pb-2 text-xs">
                            <div className="flex flex-wrap justify-between gap-1"><span className="font-medium text-[#39333A]">{item.title}</span><span className="text-[#89818A]">{item.severity} · {item.status.replace('_', ' ')}</span></div>
                            <p className="text-[#6F6870] mt-1">{item.description}</p>
                            {item.action_taken && <p className="text-[#6F6870] mt-1">Conduta: {item.action_taken}</p>}
                            <div className="text-[11px] text-[#89818A] mt-1">{item.professional_name || 'Gestão'} · {formatDateTimeBr(item.created_at)}</div>
                          </div>
                        )) : <p className="text-xs text-[#89818A]">Nenhuma ocorrência registrada.</p>}
                      </div>
                    </details>
                    <details className="rounded-xl border border-[#EFE4E9] p-3">
                      <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold text-[#39333A]">
                        <span>Passagens de plantão</span><span className="text-[#D98BA7]">{patientHandovers.length}</span>
                      </summary>
                      <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
                        {patientHandovers.length ? patientHandovers.map((item) => (
                          <div key={item.id} className="border-b border-[#F3EAF0] pb-2 text-xs">
                            <p className="text-[#6F6870] whitespace-pre-wrap">{item.summary}</p>
                            {item.pending_tasks && <p className="mt-1 text-[#6F6870]">Pendências: {item.pending_tasks}</p>}
                            {item.medication_alerts && <p className="mt-1 text-[#6F6870]">Alertas: {item.medication_alerts}</p>}
                            <div className="text-[11px] text-[#89818A] mt-1">{item.from_professional_name || 'Profissional'} · {formatDateTimeBr(item.created_at)}</div>
                          </div>
                        )) : <p className="text-xs text-[#89818A]">Nenhuma passagem registrada.</p>}
                      </div>
                    </details>
                  </>
                )}
              </div>

              {/* Recent Care History & Documents */}
              <div className="border-t border-[#EFE4E9] pt-4">
                <div className="text-xs font-semibold text-[#39333A] mb-2">
                  Últimos registros ({patientHistory.length}) · Documentos ({patientDocs.length})
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {patientHistory.slice(0, 4).map((rec) => (
                    <div key={rec.id} className="text-xs border-b border-[#EFE4E9] pb-2">
                      <div className="font-medium text-[#39333A]">{rec.title}</div>
                      <div className="text-[11px] text-[#89818A] tabular-nums">
                        {rec.professional_name} · {formatDateTimeBr(rec.created_at)}
                      </div>
                    </div>
                  ))}
                  {patientDocs.slice(0, 3).map((doc) => (
                    <div key={doc.id} className="flex items-center gap-2 text-xs text-[#89818A]">
                      <FileText className="w-3.5 h-3.5 text-[#D98BA7]" />
                      <span className="truncate">{doc.title}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#39333A]/60 p-3 sm:p-6">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-5xl h-[92vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EFE4E9] flex items-center justify-between gap-3">
              <div className="min-w-0"><h2 className="text-sm font-semibold text-[#39333A]">Visualização do prontuário completo</h2><p className="text-[11px] text-[#89818A] truncate">{selectedPatient?.full_name}</p></div>
              <div className="flex items-center gap-2 shrink-0">
                <a href={pdfPreviewUrl} download={pdfPreviewName} className="rounded-xl bg-[#D98BA7] px-3 py-2 text-xs font-semibold text-white">Baixar PDF</a>
                <button type="button" onClick={() => { URL.revokeObjectURL(pdfPreviewUrl); setPdfPreviewUrl(null); }} className="rounded-xl border border-[#EFE4E9] px-3 py-2 text-xs">Fechar</button>
              </div>
            </div>
            <iframe src={pdfPreviewUrl} title="Prontuário completo do paciente" className="w-full flex-1 bg-[#FDF8FA]" />
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/40 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg font-semibold text-[#39333A]">
                {editing ? 'Editar paciente' : 'Cadastrar paciente'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[#89818A] hover:bg-[#FDF8FA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="flex items-center gap-4 rounded-xl border border-[#EFE4E9] bg-[#FDF8FA] p-3">
                <ProfileAvatar entityType="patient" entityId={editing?.id ?? ''} name={fullName || 'Paciente'} photoUrl={editing?.photo_url} size="lg" onFileSelected={setPendingPhoto} />
                <div><div className="text-sm font-semibold text-[#39333A]">Foto de perfil</div><p className="text-xs text-[#89818A]">JPG, PNG ou WebP · até 3 MB. Você pode adicionar agora ou depois.</p></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Nome completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Data de nascimento
                  </label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Telefone residencial / contato
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Endereço completo do atendimento *
                  </label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Cidade / UF
                  </label>
                  <input
                    type="text"
                    value={cityState}
                    onChange={(e) => setCityState(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    CPF (mascarado / referência)
                  </label>
                  <input
                    type="text"
                    value={cpfMasked}
                    onChange={(e) => setCpfMasked(e.target.value)}
                    placeholder="***.000.000-**"
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Responsável familiar / emergência
                  </label>
                  <input
                    type="text"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Telefone de emergência
                  </label>
                  <input
                    type="text"
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Informações relevantes para a assistência (visível à equipe)
                  </label>
                  <textarea
                    rows={2}
                    value={clinicalNotes}
                    onChange={(e) => setClinicalNotes(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Plano de cuidados e rotina
                  </label>
                  <textarea
                    rows={2}
                    value={carePlan}
                    onChange={(e) => setCarePlan(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                {clinicalFieldGroups.map((group) => (
                  <section key={group.title} className="sm:col-span-2 rounded-xl border border-[#EFE4E9] p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-[#39333A]">{group.title}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {group.fields.map((field) => (
                        <div key={field.key}>
                          <label className="block text-xs font-medium text-[#39333A] mb-1">{field.label}</label>
                          <textarea
                            rows={field.key === 'sex' || field.key === 'bloodType' || field.key === 'physicianName' || field.key === 'physicianPhone' ? 1 : 2}
                            value={clinicalProfile[field.key]}
                            onChange={(e) => setClinicalProfile((prev) => ({ ...prev, [field.key]: e.target.value }))}
                            placeholder={field.placeholder || 'Não informado'}
                            className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Anotações internas da gestão (restrito à Gestão Operacional)
                  </label>
                  <textarea
                    rows={2}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] bg-[#FDF8FA] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                {editing && (
                  <div>
                    <label className="block text-xs font-medium text-[#39333A] mb-1">
                      Situação cadastral
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as 'ativo' | 'inativo')}
                      className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                    >
                      <option value="ativo">Ativo</option>
                      <option value="inativo">Inativo</option>
                    </select>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-[#EFE4E9]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#EFE4E9] px-4 py-2 text-xs font-medium text-[#39333A] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  {saving ? 'Salvando...' : 'Salvar paciente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
