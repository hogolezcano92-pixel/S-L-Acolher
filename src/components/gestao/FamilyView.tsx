import React, { useEffect, useState } from 'react';
import { Link2, Plus, ShieldAlert, ShieldCheck, X, Search, ChevronDown, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { ProfileAvatar, uploadProfilePhoto } from '../ProfileAvatar.tsx';
import type { FamilyMember, Patient, PatientFamilyLink } from '../../types.ts';

export const FamilyView: React.FC = () => {
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [links, setLinks] = useState<PatientFamilyLink[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [patientId, setPatientId] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'ativo' | 'suspenso'>('todos');
  const [expandedFamilyId, setExpandedFamilyId] = useState<string | null>(null);

  const [linkModalFamily, setLinkModalFamily] = useState<FamilyMember | null>(null);
  const [linkPatientId, setLinkPatientId] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [famRes, patRes] = await Promise.all([
        apiFetch<{ familyMembers: FamilyMember[]; links: PatientFamilyLink[] }>(
          '/api/family-members',
        ),
        apiFetch<{ patients: Patient[] }>('/api/patients'),
      ]);
      setFamilyMembers(famRes.familyMembers);
      setLinks(famRes.links);
      setPatients(patRes.patients);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar familiares.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiFetch<{ familyMember: FamilyMember }>('/api/family-members', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          relationship,
          phone,
          email,
          password,
          patientId: patientId || undefined,
        }),
      });
      if (pendingPhoto) await uploadProfilePhoto('family', created.familyMember.id, pendingPhoto);
      setCreateOpen(false);
      setPendingPhoto(null);
      setFullName('');
      setRelationship('');
      setPhone('');
      setEmail('');
      setPassword('');
      setPatientId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar acesso familiar.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (fm: FamilyMember) => {
    const next = fm.status === 'ativo' ? 'suspenso' : 'ativo';
    try {
      await apiFetch(`/api/family-members/${fm.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar status.');
    }
  };

  const handleRemove = async (fm: FamilyMember) => {
    if (!window.confirm(`Remover o cadastro de ${fm.full_name}? O acesso será bloqueado, mas os vínculos e históricos serão preservados.`)) return;
    setError(null);
    try {
      await apiFetch(`/api/family-members/${encodeURIComponent(fm.id)}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível remover o familiar.');
    }
  };
  const handleTogglePermission = async (
    link: PatientFamilyLink,
    field:
      | 'can_view_schedule'
      | 'can_view_attendance'
      | 'can_view_care_records'
      | 'can_view_vital_signs'
      | 'can_view_incidents'
      | 'can_view_documents',
  ) => {
    const updated = {
      familyMemberId: link.family_member_id,
      patientId: link.patient_id,
      canViewSchedule: field === 'can_view_schedule' ? !link.can_view_schedule : Boolean(link.can_view_schedule),
      canViewAttendance: field === 'can_view_attendance' ? !link.can_view_attendance : Boolean(link.can_view_attendance),
      canViewCareRecords: field === 'can_view_care_records' ? !link.can_view_care_records : Boolean(link.can_view_care_records),
      canViewVitalSigns: field === 'can_view_vital_signs' ? !link.can_view_vital_signs : Boolean(link.can_view_vital_signs),
      canViewIncidents: field === 'can_view_incidents' ? !link.can_view_incidents : Boolean(link.can_view_incidents),
      canViewDocuments: field === 'can_view_documents' ? !link.can_view_documents : Boolean(link.can_view_documents),
    };
    try {
      await apiFetch('/api/family-links', {
        method: 'PUT',
        body: JSON.stringify(updated),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar permissão.');
    }
  };

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkModalFamily || !linkPatientId) return;
    try {
      await apiFetch('/api/family-links', {
        method: 'PUT',
        body: JSON.stringify({
          familyMemberId: linkModalFamily.id,
          patientId: linkPatientId,
          canViewSchedule: true,
          canViewAttendance: true,
          canViewCareRecords: true,
          canViewVitalSigns: true,
          canViewIncidents: true,
          canViewDocuments: true,
        }),
      });
      setLinkModalFamily(null);
      setLinkPatientId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao vincular paciente.');
    }
  };

  const permLabels: Array<{
    key:
      | 'can_view_schedule'
      | 'can_view_attendance'
      | 'can_view_care_records'
      | 'can_view_vital_signs'
      | 'can_view_incidents'
      | 'can_view_documents';
    label: string;
  }> = [
    { key: 'can_view_schedule', label: 'Escalas' },
    { key: 'can_view_attendance', label: 'Check-in/out' },
    { key: 'can_view_care_records', label: 'Registros' },
    { key: 'can_view_vital_signs', label: 'Sinais vitais' },
    { key: 'can_view_incidents', label: 'Ocorrências' },
    { key: 'can_view_documents', label: 'Documentos' },
  ];

  const filteredFamilyMembers = familyMembers.filter((fm) => {
    if (statusFilter !== 'todos' && fm.status !== statusFilter) return false;
    const q = search.trim().toLocaleLowerCase('pt-BR');
    if (!q) return true;
    const fmLinks = links.filter((link) => link.family_member_id === fm.id);
    return (
      fm.full_name.toLocaleLowerCase('pt-BR').includes(q) ||
      fm.email.toLocaleLowerCase('pt-BR').includes(q) ||
      (fm.phone || '').toLocaleLowerCase('pt-BR').includes(q) ||
      (fm.relationship || '').toLocaleLowerCase('pt-BR').includes(q) ||
      fmLinks.some((link) => (link.patient_name || '').toLocaleLowerCase('pt-BR').includes(q))
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">Familiares</h1>
          <p className="text-sm text-[#89818A] mt-1">
            Crie acessos individuais, vincule aos pacientes e defina exatamente o que cada familiar pode visualizar.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { setPendingPhoto(null); setCreateOpen(true); }}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-xs font-medium px-4 py-2.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Cadastrar familiar
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#89818A] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar familiar, e-mail, telefone ou paciente..." className="w-full rounded-xl border border-[#EFE4E9] bg-white pl-10 pr-4 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none" />
        </div>
        <div className="flex items-center gap-1 p-1 bg-white border border-[#EFE4E9] rounded-xl shrink-0">
          {(['todos', 'ativo', 'suspenso'] as const).map((statusOption) => (
            <button key={statusOption} type="button" onClick={() => setStatusFilter(statusOption)} className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${statusFilter === statusOption ? 'bg-[#F7E8EE] text-[#39333A]' : 'text-[#89818A] hover:text-[#39333A]'}`}>
              {statusOption === 'todos' ? 'Todos' : statusOption === 'ativo' ? 'Ativos' : 'Suspensos'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-xs text-[#89818A]">
        <span>{familyMembers.length} familiar(es) cadastrado(s)</span><span>·</span>
        <span>{familyMembers.filter((fm) => fm.status === 'ativo').length} acesso(s) ativo(s)</span><span>·</span>
        <span>{familyMembers.filter((fm) => fm.status === 'suspenso').length} suspenso(s)</span><span>·</span>
        <span>{filteredFamilyMembers.length} resultado(s)</span>
      </div>

      <div className="space-y-4">
        {loading ? (
          <div className="bg-white rounded-2xl border border-[#EFE4E9] p-8 text-sm text-[#89818A]">
            Carregando familiares...
          </div>
        ) : familyMembers.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#EFE4E9] p-10 text-center text-sm text-[#89818A]">
            Nenhum familiar cadastrado até o momento.
          </div>
        ) : filteredFamilyMembers.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#EFE4E9] p-10 text-center text-sm text-[#89818A]">Nenhum familiar corresponde à busca ou ao filtro selecionado.</div>
        ) : (
          filteredFamilyMembers.map((fm) => {
            const fmLinks = links.filter((l) => l.family_member_id === fm.id);
            const isExpanded = expandedFamilyId === fm.id;
            return (
              <div
                key={fm.id}
                className="bg-white rounded-2xl border border-[#EFE4E9] p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-3 text-base font-semibold text-[#39333A]">
                      <ProfileAvatar entityType="family" entityId={fm.id} name={fm.full_name} photoUrl={fm.photo_url} onUploaded={(url) => setFamilyMembers((items) => items.map((item) => item.id === fm.id ? { ...item, photo_url: url } : item))} />
                      <span>{fm.full_name}</span>
                      {fm.is_demo === 1 && (
                        <span className="text-[11px] font-normal text-[#89818A]">· Demo</span>
                      )}
                    </div>
                    <div className="text-xs text-[#89818A] mt-0.5">
                      {fm.relationship || 'Familiar'} · {fm.email}
                      {fm.phone ? ` · ${fm.phone}` : ''} ·{' '}
                      <strong
                        className={
                          fm.status === 'ativo' ? 'text-[#1F5B3F]' : 'text-[#8C2D41]'
                        }
                      >
                        {fm.status === 'ativo' ? 'Acesso ativo' : 'Acesso suspenso'}
                      </strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button type="button" onClick={() => setExpandedFamilyId(isExpanded ? null : fm.id)} aria-expanded={isExpanded} className="flex items-center gap-1.5 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3 py-1.5 text-xs font-medium text-[#39333A] cursor-pointer">
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      {isExpanded ? 'Recolher' : `Gerenciar vínculos · ${fmLinks.length}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLinkModalFamily(fm);
                        setLinkPatientId('');
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3 py-1.5 text-xs font-medium text-[#39333A] cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5 text-[#D98BA7]" />
                      Vincular paciente
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(fm)}
                      className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        fm.status === 'ativo'
                          ? 'bg-[#F8E1E5] text-[#8C2D41]'
                          : 'bg-[#DCEFE5] text-[#1F5B3F]'
                      }`}
                    >
                      {fm.status === 'ativo' ? (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Suspender acesso
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Reativar acesso
                        </>
                      )}
                    </button>
                    <button type="button" onClick={() => void handleRemove(fm)} className="flex items-center gap-1.5 rounded-xl border border-[#F0D7DE] bg-white hover:bg-[#FFF7F8] px-3 py-1.5 text-xs font-medium text-[#8C2D41] cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" /> Remover cadastro
                    </button>
                  </div>
                </div>

                {/* Patient links + permission checkboxes */}
                {isExpanded && (fmLinks.length === 0 ? (
                  <div className="text-xs text-[#89818A] border-t border-[#EFE4E9] pt-3">
                    Nenhum paciente vinculado a este familiar.
                  </div>
                ) : (
                  <div className="border-t border-[#EFE4E9] pt-3 space-y-3">
                    {fmLinks.map((lnk) => (
                      <div
                        key={lnk.id}
                        className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <div className="text-xs font-semibold text-[#39333A]">
                          Paciente: {lnk.patient_name}
                        </div>
                        <div className="flex flex-wrap gap-3">
                          {permLabels.map((perm) => {
                            const checked = Boolean(lnk[perm.key]);
                            return (
                              <label
                                key={perm.key}
                                className="flex items-center gap-1.5 text-xs text-[#39333A] cursor-pointer select-none"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleTogglePermission(lnk, perm.key)}
                                  className="accent-[#D98BA7] w-3.5 h-3.5 cursor-pointer"
                                />
                                <span>{perm.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            );
          })
        )}
      </div>

      {/* Create Family Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/40 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg font-semibold text-[#39333A]">
                Cadastrar familiar
              </h2>
              <button
                type="button"
                onClick={() => { setCreateOpen(false); setPendingPhoto(null); }}
                className="p-1.5 rounded-lg text-[#89818A] hover:bg-[#FDF8FA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="flex items-center gap-4 rounded-xl border border-[#EFE4E9] bg-[#FDF8FA] p-3">
                <ProfileAvatar entityType="family" entityId="" name={fullName || 'Familiar'} size="lg" onFileSelected={setPendingPhoto} />
                <div><div className="text-sm font-semibold text-[#39333A]">Foto de perfil</div><p className="text-xs text-[#89818A]">JPG, PNG ou WebP · até 3 MB. Selecione a foto antes de criar o acesso.</p></div>
              </div>
              <div>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Grau de parentesco
                  </label>
                  <input
                    type="text"
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    placeholder="Ex.: Filha, Cônjuge"
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Telefone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    E-mail de acesso *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Senha inicial (mín. 8) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Vincular ao paciente (opcional agora)
                </label>
                <select
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                >
                  <option value="">Selecionar depois...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-[#EFE4E9]">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-[#EFE4E9] px-4 py-2 text-xs font-medium text-[#39333A] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  {saving ? 'Criando acesso...' : 'Criar acesso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link Patient Modal */}
      {linkModalFamily && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/40 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-md p-6">
            <h2 className="font-display text-base font-semibold text-[#39333A] mb-4">
              Vincular paciente a {linkModalFamily.full_name}
            </h2>
            <form onSubmit={handleAddLink} className="space-y-4">
              <select
                required
                value={linkPatientId}
                onChange={(e) => setLinkPatientId(e.target.value)}
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm focus:border-[#D98BA7] focus:outline-none"
              >
                <option value="">Escolha um paciente...</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setLinkModalFamily(null)}
                  className="rounded-xl border border-[#EFE4E9] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Vincular
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
