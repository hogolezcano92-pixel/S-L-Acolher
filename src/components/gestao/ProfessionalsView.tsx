import React, { useEffect, useState } from 'react';
import { Edit3, Plus, Search, X, ChevronDown, CalendarDays, FileText, AlertCircle, Trash2 } from 'lucide-react';
import { apiFetch, categoryLabel } from '../../lib/api.ts';
import { ProfileAvatar, uploadProfilePhoto } from '../ProfileAvatar.tsx';
import type { Professional, ProfessionalAssignment, ProfessionalCategory, Shift, DocumentItem } from '../../types.ts';

export const ProfessionalsView: React.FC = () => {
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [assignments, setAssignments] = useState<ProfessionalAssignment[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [expandedProfessionalId, setExpandedProfessionalId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'todos' | ProfessionalCategory>('todos');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Professional | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<ProfessionalCategory>('cuidador');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [specialties, setSpecialties] = useState('');
  const [availability, setAvailability] = useState('');
  const [status, setStatus] = useState<'ativo' | 'inativo'>('ativo');
  const [saving, setSaving] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, shiftRes, documentRes] = await Promise.all([
        apiFetch<{ professionals: Professional[]; assignments: ProfessionalAssignment[] }>('/api/professionals'),
        apiFetch<{ shifts: Shift[] }>('/api/shifts').catch(() => ({ shifts: [] as Shift[] })),
        apiFetch<{ documents: DocumentItem[] }>('/api/documents').catch(() => ({ documents: [] as DocumentItem[] })),
      ]);
      setProfessionals(res.professionals);
      setAssignments(res.assignments);
      setShifts(shiftRes.shifts);
      setDocuments(documentRes.documents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar profissionais.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setPendingPhoto(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setPhone('');
    setCategory('cuidador');
    setRegistrationNumber('');
    setSpecialties('');
    setAvailability('');
    setStatus('ativo');
    setModalOpen(true);
  };

  const openEdit = (pr: Professional) => {
    setEditing(pr);
    setPendingPhoto(null);
    setFullName(pr.full_name);
    setEmail(pr.email);
    setPassword('');
    setPhone(pr.phone || '');
    setCategory(pr.category);
    setRegistrationNumber(pr.registration_number || '');
    setSpecialties(pr.specialties || '');
    setAvailability(pr.availability || '');
    setStatus(pr.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiFetch(`/api/professionals?id=${encodeURIComponent(editing.id)}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName,
            phone,
            category,
            registrationNumber,
            specialties,
            availability,
            status,
          }),
        });
      } else {
        const created = await apiFetch<{ professional: Professional }>('/api/professionals', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            password,
            phone,
            category,
            registrationNumber,
            specialties,
            availability,
          }),
        });
        if (pendingPhoto) await uploadProfilePhoto('professional', created.professional.id, pendingPhoto);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar profissional.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (pr: Professional) => {
    if (!window.confirm(`Remover o cadastro de ${pr.full_name}? O acesso será bloqueado, mas escalas e registros assistenciais serão preservados.`)) return;
    setError(null);
    try {
      await apiFetch(`/api/professionals?id=${encodeURIComponent(pr.id)}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível remover o profissional.');
    }
  };
  const filtered = professionals.filter((p) => {
    if (categoryFilter !== 'todos' && p.category !== categoryFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.full_name.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      (p.specialties || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">Profissionais</h1>
          <p className="text-sm text-[#89818A] mt-1">
            Cuidadores e técnicos de enfermagem com acesso individual, competências e disponibilidade.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-xs font-medium px-4 py-2.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Cadastrar profissional
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#89818A] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, e-mail ou competência..."
            className="w-full rounded-xl border border-[#EFE4E9] bg-white pl-10 pr-4 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-white border border-[#EFE4E9] rounded-xl shrink-0">
          {(['todos', 'cuidador', 'tecnico_enfermagem'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-[#F7E8EE] text-[#39333A]'
                  : 'text-[#89818A] hover:text-[#39333A]'
              }`}
            >
              {cat === 'todos'
                ? 'Todos'
                : cat === 'cuidador'
                  ? 'Cuidadores'
                  : 'Téc. Enfermagem'}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#EFE4E9] overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#89818A]">Carregando equipe...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#89818A]">
            Nenhum profissional encontrado.
          </div>
        ) : (
          <div className="divide-y divide-[#EFE4E9]">
            {filtered.map((pr) => {
              const linkedPatients = assignments.filter((a) => a.professional_id === pr.id);
              const professionalShifts = shifts.filter((shift) => shift.professional_id === pr.id || shift.replacement_professional_id === pr.id);
              const professionalDocuments = documents.filter((doc) => doc.professional_id === pr.id && doc.category === 'documento_profissional');
              const completedShifts = professionalShifts.filter((shift) => shift.status === 'concluido').length;
              const absences = professionalShifts.filter((shift) => shift.status === 'falta').length;
              const delays = professionalShifts.filter((shift) => (shift.delay_minutes ?? 0) > 0).length;
              const isExpanded = expandedProfessionalId === pr.id;
              return (
                <>
                <div
                  key={pr.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FDF8FA]/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3 text-base font-semibold text-[#39333A]">
                      <ProfileAvatar entityType="professional" entityId={pr.id} name={pr.full_name} photoUrl={pr.photo_url} onUploaded={(url) => setProfessionals((items) => items.map((item) => item.id === pr.id ? { ...item, photo_url: url } : item))} />
                      <span>{pr.full_name}</span>
                      {pr.is_demo === 1 && (
                        <span className="text-[11px] font-normal text-[#89818A]">· Demo</span>
                      )}
                    </div>
                    <div className="text-xs text-[#89818A] mt-1 flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[#39333A]">
                        {categoryLabel(pr.category)}
                      </span>
                      {pr.registration_number && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{pr.registration_number}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{pr.email}</span>
                      {pr.phone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{pr.phone}</span>
                        </>
                      )}
                    </div>
                    {(pr.specialties || pr.availability) && (
                      <div className="text-xs text-[#89818A] mt-1.5">
                        {pr.specialties && <span>Competências: {pr.specialties}</span>}
                        {pr.specialties && pr.availability && <span className="mx-2">·</span>}
                        {pr.availability && <span>Disponibilidade: {pr.availability}</span>}
                      </div>
                    )}
                    <div className="text-xs text-[#89818A] mt-1.5 flex items-center gap-2">
                      <span>
                        Situação:{' '}
                        <strong
                          className={
                            pr.status === 'ativo' ? 'text-[#1F5B3F]' : 'text-[#8C2D41]'
                          }
                        >
                          {pr.status === 'ativo' ? 'Ativo' : 'Inativo'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Pacientes vinculados:{' '}
                        {linkedPatients.length > 0
                          ? linkedPatients.map((l) => l.patient_name).join(', ')
                          : 'Nenhum'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" onClick={() => setExpandedProfessionalId(isExpanded ? null : pr.id)} aria-expanded={isExpanded} className="flex items-center gap-1.5 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3 py-2 text-xs font-medium text-[#39333A] cursor-pointer">
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      {isExpanded ? 'Recolher' : 'Ver histórico'}
                    </button>
                    <button type="button" onClick={() => openEdit(pr)} className="flex items-center gap-1.5 rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3 py-2 text-xs font-medium text-[#39333A] cursor-pointer">
                      <Edit3 className="w-3.5 h-3.5" /> Editar
                    </button>
                    <button type="button" onClick={() => void handleRemove(pr)} className="flex items-center gap-1.5 rounded-xl border border-[#F0D7DE] bg-white hover:bg-[#FFF7F8] px-3 py-2 text-xs font-medium text-[#8C2D41] cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" /> Remover
                    </button>
                  </div>
                </div>
                {isExpanded && (
                  <div className="px-5 pb-5 bg-[#FDF8FA] border-t border-[#EFE4E9] space-y-4">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4">
                      <div className="rounded-xl bg-white border border-[#EFE4E9] p-3"><div className="text-[11px] text-[#89818A]">Plantões no histórico</div><div className="text-xl font-semibold text-[#39333A] mt-1">{professionalShifts.length}</div></div>
                      <div className="rounded-xl bg-white border border-[#EFE4E9] p-3"><div className="text-[11px] text-[#89818A]">Concluídos</div><div className="text-xl font-semibold text-[#1F5B3F] mt-1">{completedShifts}</div></div>
                      <div className="rounded-xl bg-white border border-[#EFE4E9] p-3"><div className="text-[11px] text-[#89818A]">Faltas registradas</div><div className="text-xl font-semibold text-[#8C2D41] mt-1">{absences}</div></div>
                      <div className="rounded-xl bg-white border border-[#EFE4E9] p-3"><div className="text-[11px] text-[#89818A]">Atrasos registrados</div><div className="text-xl font-semibold text-[#9A681E] mt-1">{delays}</div></div>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <section className="rounded-xl bg-white border border-[#EFE4E9] p-4">
                        <h3 className="text-sm font-semibold text-[#39333A] flex items-center gap-2 mb-3"><CalendarDays className="w-4 h-4 text-[#C87493]" /> Histórico de plantões</h3>
                        {professionalShifts.length === 0 ? <p className="text-xs text-[#89818A]">Nenhum plantão encontrado para este profissional.</p> : (
                          <div className="space-y-2 max-h-64 overflow-y-auto">
                            {[...professionalShifts].sort((a,b) => new Date(b.start_at).getTime()-new Date(a.start_at).getTime()).slice(0,12).map((shift) => (
                              <div key={shift.id} className="flex items-start justify-between gap-3 border-b border-[#F3EAF0] pb-2 last:border-0">
                                <div className="min-w-0"><div className="text-xs font-medium text-[#39333A]">{shift.patient_name || 'Paciente não identificado'}</div><div className="text-[11px] text-[#89818A] mt-0.5">{new Date(shift.start_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {shift.shift_type}</div>{(shift.delay_minutes ?? 0) > 0 && <div className="text-[11px] text-[#9A681E] mt-0.5">Atraso: {shift.delay_minutes} min</div>}</div>
                                <span className={`text-[10px] rounded-full px-2 py-1 whitespace-nowrap ${shift.status === 'concluido' ? 'bg-[#E7F2EB] text-[#1F5B3F]' : shift.status === 'falta' ? 'bg-[#F8E1E5] text-[#8C2D41]' : 'bg-[#F7E8EE] text-[#755365]'}`}>{shift.status.replace('_',' ')}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                      <section className="rounded-xl bg-white border border-[#EFE4E9] p-4">
                        <h3 className="text-sm font-semibold text-[#39333A] flex items-center gap-2 mb-3"><FileText className="w-4 h-4 text-[#C87493]" /> Documentos profissionais</h3>
                        {professionalDocuments.length === 0 ? <p className="text-xs text-[#89818A]">Nenhum documento profissional anexado.</p> : (
                          <div className="space-y-2 max-h-64 overflow-y-auto">
                            {[...professionalDocuments].sort((a,b) => new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).map((doc) => (
                              <div key={doc.id} className="flex items-start gap-2 border-b border-[#F3EAF0] pb-2 last:border-0"><FileText className="w-4 h-4 text-[#C87493] shrink-0 mt-0.5" /><div className="min-w-0"><div className="text-xs font-medium text-[#39333A] break-words">{doc.title}</div><div className="text-[11px] text-[#89818A]">{doc.file_name || 'Arquivo'} · {new Date(doc.created_at).toLocaleDateString('pt-BR')}</div></div></div>
                            ))}
                          </div>
                        )}
                      </section>
                    </div>
                    <div className="text-[11px] text-[#89818A] flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5" /> Indicadores baseados apenas nos registros existentes; ausência de registro não é considerada falta. Exibindo até 12 plantões mais recentes.</div>
                  </div>
                )}
                </>
              );
            })}
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/40 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg font-semibold text-[#39333A]">
                {editing ? 'Editar profissional' : 'Cadastrar profissional'}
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
                <ProfileAvatar entityType="professional" entityId={editing?.id ?? ''} name={fullName || 'Profissional'} photoUrl={editing?.photo_url} size="lg" onFileSelected={setPendingPhoto} />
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
                    Categoria profissional *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ProfessionalCategory)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  >
                    <option value="cuidador">Cuidador(a)</option>
                    <option value="tecnico_enfermagem">Técnico(a) de Enfermagem</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Registro / COREN / Certificado
                  </label>
                  <input
                    type="text"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                {!editing && (
                  <>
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
                        Senha inicial (mín. 8 caracteres) *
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
                  </>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Disponibilidade
                  </label>
                  <input
                    type="text"
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value)}
                    placeholder="Ex.: Diurno 12x36"
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Competências e especialidades
                  </label>
                  <textarea
                    rows={2}
                    value={specialties}
                    onChange={(e) => setSpecialties(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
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
                  {saving ? 'Salvando...' : 'Salvar profissional'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
