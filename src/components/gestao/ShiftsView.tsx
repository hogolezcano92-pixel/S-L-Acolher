import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  apiFetch,
  formatDateTimeBr,
  formatTimeBr,
  shiftStatusLabel,
} from '../../lib/api.ts';
import type { Patient, Professional, Shift, ShiftStatus } from '../../types.ts';

export const ShiftsView: React.FC = () => {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [viewMode, setViewMode] = useState<'dia' | 'semana' | 'mes'>('semana');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [onlyUncovered, setOnlyUncovered] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [patientFilter, setPatientFilter] = useState('');
  const [professionalFilter, setProfessionalFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [professionalId, setProfessionalId] = useState('');
  const [shiftType, setShiftType] = useState<'12x36' | '24h' | 'personalizado'>('12x36');
  const [startAtLocal, setStartAtLocal] = useState('');
  const [endAtLocal, setEndAtLocal] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit / Substitution / Absence modal
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [editProfId, setEditProfId] = useState('');
  const [editRepProfId, setEditRepProfId] = useState('');
  const [editStatus, setEditStatus] = useState<ShiftStatus>('agendado');
  const [editNotes, setEditNotes] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [shRes, patRes, prRes] = await Promise.all([
        apiFetch<{ shifts: Shift[] }>('/api/shifts'),
        apiFetch<{ patients: Patient[] }>('/api/patients'),
        apiFetch<{ professionals: Professional[] }>('/api/professionals'),
      ]);
      setShifts(shRes.shifts);
      setPatients(patRes.patients.filter((p) => p.status === 'ativo'));
      setProfessionals(prRes.professionals.filter((p) => p.status === 'ativo'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar escalas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreateModal = () => {
    const base = new Date();
    base.setMinutes(0, 0, 0);
    const startStr = new Date(base.getTime() - base.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    const endDate = new Date(base.getTime() + 12 * 3600000);
    const endStr = new Date(endDate.getTime() - endDate.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setStartAtLocal(startStr);
    setEndAtLocal(endStr);
    setPatientId(patients[0]?.id || '');
    setProfessionalId('');
    setShiftType('12x36');
    setNotes('');
    setCreateOpen(true);
  };

  const handleShiftTypeChange = (nextType: '12x36' | '24h' | 'personalizado') => {
    setShiftType(nextType);
    if (startAtLocal && (nextType === '12x36' || nextType === '24h')) {
      const startMs = new Date(startAtLocal).getTime();
      if (!Number.isNaN(startMs)) {
        const hours = nextType === '24h' ? 24 : 12;
        const end = new Date(startMs + hours * 3600000);
        const localEnd = new Date(end.getTime() - end.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
        setEndAtLocal(localEnd);
      }
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) {
      setError('Selecione um paciente para o plantão.');
      return;
    }
    if (!startAtLocal || !endAtLocal || new Date(endAtLocal).getTime() <= new Date(startAtLocal).getTime()) {
      setError('O término do plantão deve ser posterior ao início.');
      return;
    }
    if (selectedProfessionalConflicts.length > 0) {
      setError('Este profissional já possui outro plantão neste horário. Escolha outro profissional ou ajuste o período.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/shifts', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          professionalId: professionalId || null,
          shiftType,
          startAt: new Date(startAtLocal).toISOString(),
          endAt: new Date(endAtLocal).toISOString(),
          notes,
        }),
      });
      setCreateOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar plantão.');
    } finally {
      setSaving(false);
    }
  };

  const openEditShift = (s: Shift) => {
    setEditingShift(s);
    setEditProfId(s.professional_id || '');
    setEditRepProfId(s.replacement_professional_id || '');
    setEditStatus(s.status);
    setEditNotes(s.notes || '');
  };

  const handleUpdateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShift) return;
    if (editProfessionalConflicts.length > 0) {
      setError('O profissional selecionado já possui outro plantão neste horário. Ajuste a atribuição antes de salvar.');
      return;
    }
    if (editProfId && editRepProfId && editProfId === editRepProfId) {
      setError('O profissional titular e o substituto precisam ser pessoas diferentes.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/shifts/${editingShift.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          professionalId: editProfId || null,
          replacementProfessionalId: editRepProfId || null,
          status: editStatus,
          notes: editNotes,
        }),
      });
      setEditingShift(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar plantão.');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewAbsence = async (shift: Shift, status: 'aprovada' | 'recusada') => {
    if (!shift.absence_request?.id) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/shift-absence-requests/${shift.absence_request.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível analisar a solicitação.');
    } finally {
      setSaving(false);
    }
  };

  const shiftRange = useMemo(() => {
    const start = new Date(anchorDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    if (viewMode === 'dia') {
      end.setDate(end.getDate() + 1);
    } else if (viewMode === 'semana') {
      const day = start.getDay();
      start.setDate(start.getDate() - day);
      end.setTime(start.getTime());
      end.setDate(end.getDate() + 7);
    } else {
      start.setDate(1);
      end.setTime(start.getTime());
      end.setMonth(end.getMonth() + 1);
    }
    return { start, end };
  }, [anchorDate, viewMode]);

  const shiftAnchor = (dir: -1 | 1) => {
    const next = new Date(anchorDate);
    if (viewMode === 'dia') next.setDate(next.getDate() + dir);
    else if (viewMode === 'semana') next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir);
    setAnchorDate(next);
  };

  const visibleShifts = useMemo(() => {
    return shifts.filter((s) => {
      if (onlyUncovered && s.status !== 'descoberto' && s.professional_id) return false;
      const sStart = new Date(s.start_at).getTime();
      const inRange = sStart >= shiftRange.start.getTime() && sStart < shiftRange.end.getTime();
      const matchesSearch = !searchTerm || [s.patient_name, s.professional_name, s.replacement_name].some((value) => (value || '').toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesPatient = !patientFilter || s.patient_id === patientFilter;
      const matchesProfessional = !professionalFilter || s.professional_id === professionalFilter || s.replacement_professional_id === professionalFilter;
      const matchesStatus = statusFilter === 'todos' || s.status === statusFilter;
      return inRange && matchesSearch && matchesPatient && matchesProfessional && matchesStatus;
    });
  }, [shifts, shiftRange, onlyUncovered, searchTerm, patientFilter, professionalFilter, statusFilter]);

  const shiftsByDay = useMemo(() => {
    const sorted = [...visibleShifts].sort(
      (a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime(),
    );
    return sorted.reduce<Array<{ key: string; label: string; items: Shift[] }>>((days, shift) => {
      const date = new Date(shift.start_at);
      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      let day = days.find((item) => item.key === key);
      if (!day) {
        day = {
          key,
          label: date.toLocaleDateString('pt-BR', {
            weekday: 'long',
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          items: [],
        };
        days.push(day);
      }
      day.items.push(shift);
      return days;
    }, []);
  }, [visibleShifts]);

  const monthCalendar = useMemo(() => {
    if (viewMode !== 'mes') return [];
    const first = new Date(shiftRange.start);
    const offset = (first.getDay() + 6) % 7; // semana começa na segunda-feira
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      const items = visibleShifts.filter((shift) => {
        const start = new Date(shift.start_at);
        return start.getFullYear() === date.getFullYear()
          && start.getMonth() === date.getMonth()
          && start.getDate() === date.getDate();
      });
      return { date, key, items, inMonth: date.getMonth() === first.getMonth() };
    });
  }, [viewMode, shiftRange, visibleShifts]);

  const weekCalendar = useMemo(() => {
    if (viewMode !== 'semana') return [];
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(shiftRange.start);
      date.setDate(date.getDate() + index);
      const items = visibleShifts.filter((shift) => {
        const start = new Date(shift.start_at);
        return start.getFullYear() === date.getFullYear()
          && start.getMonth() === date.getMonth()
          && start.getDate() === date.getDate();
      });
      return { date, items };
    });
  }, [viewMode, shiftRange, visibleShifts]);

  const scheduleConflicts = useMemo(() => {
    const scheduled = visibleShifts.filter((shift) => shift.status !== 'cancelado');
    const conflicts: Array<{ first: Shift; second: Shift; professional: string }> = [];
    for (let i = 0; i < scheduled.length; i += 1) {
      for (let j = i + 1; j < scheduled.length; j += 1) {
        const first = scheduled[i];
        const second = scheduled[j];
        const firstStart = new Date(first.start_at).getTime();
        const firstEnd = new Date(first.end_at).getTime();
        const secondStart = new Date(second.start_at).getTime();
        const secondEnd = new Date(second.end_at).getTime();
        if (!(firstStart < secondEnd && secondStart < firstEnd)) continue;
        // Quando há substituição confirmada, considera somente quem efetivamente assume o plantão.
        const firstPeople = first.status === 'substituido' && first.replacement_professional_id
          ? [first.replacement_professional_id]
          : [first.professional_id].filter(Boolean);
        const secondPeople = second.status === 'substituido' && second.replacement_professional_id
          ? [second.replacement_professional_id]
          : [second.professional_id].filter(Boolean);
        const shared = firstPeople.find((id) => secondPeople.includes(id));
        if (!shared) continue;
        const person = professionals.find((professional) => professional.id === shared);
        conflicts.push({ first, second, professional: person?.full_name || 'Mesmo profissional' });
      }
    }
    return conflicts;
  }, [visibleShifts, professionals]);

  const selectedProfessionalConflicts = useMemo(() => {
    if (!professionalId || !startAtLocal || !endAtLocal) return [];
    const start = new Date(startAtLocal).getTime();
    const end = new Date(endAtLocal).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
    return shifts.filter((shift) => {
      if (shift.status === 'cancelado') return false;
      const assigned = shift.professional_id === professionalId || shift.replacement_professional_id === professionalId;
      if (!assigned) return false;
      return start < new Date(shift.end_at).getTime() && new Date(shift.start_at).getTime() < end;
    });
  }, [professionalId, startAtLocal, endAtLocal, shifts]);

  const availableProfessionals = useMemo(() => {
    if (!startAtLocal || !endAtLocal) return professionals;
    const start = new Date(startAtLocal).getTime();
    const end = new Date(endAtLocal).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return professionals;
    return professionals.filter((professional) => !shifts.some((shift) => {
      if (shift.status === 'cancelado') return false;
      const assignedIds = shift.status === 'substituido' && shift.replacement_professional_id
        ? [shift.replacement_professional_id]
        : [shift.professional_id];
      if (!assignedIds.includes(professional.id)) return false;
      return start < new Date(shift.end_at).getTime() && new Date(shift.start_at).getTime() < end;
    }));
  }, [professionals, shifts, startAtLocal, endAtLocal]);

  const suggestedProfessionals = useMemo(() => {
    if (!editingShift) return [];
    const excludedIds = new Set([
      editingShift.professional_id,
      editingShift.absence_request?.professional_id,
    ].filter(Boolean) as string[]);
    const referenceProfessionalId = editingShift.professional_id
      || editingShift.absence_request?.professional_id
      || editingShift.replacement_professional_id;
    const referenceCategory = professionals.find((person) => person.id === referenceProfessionalId)?.category;
    const previousPatientProfessionals = new Set(
      shifts
        .filter((shift) => shift.patient_id === editingShift.patient_id && shift.id !== editingShift.id && shift.status !== 'cancelado')
        .flatMap((shift) => [shift.professional_id, shift.replacement_professional_id].filter(Boolean) as string[]),
    );
    return availableProfessionals
      .filter((person) => !excludedIds.has(person.id))
      .filter((person) => !referenceCategory || person.category === referenceCategory)
      .sort((a, b) => {
        const aHasPatientExperience = previousPatientProfessionals.has(a.id) ? 1 : 0;
        const bHasPatientExperience = previousPatientProfessionals.has(b.id) ? 1 : 0;
        return bHasPatientExperience - aHasPatientExperience || a.full_name.localeCompare(b.full_name, 'pt-BR');
      })
      .slice(0, 3);
  }, [editingShift, availableProfessionals, professionals, shifts]);

  const editProfessionalConflicts = useMemo(() => {
    if (!editingShift || !editProfId && !editRepProfId) return [];
    const assignedIds = editStatus === 'substituido' && editRepProfId
      ? [editRepProfId]
      : [editProfId, editRepProfId].filter(Boolean);
    const start = new Date(editingShift.start_at).getTime();
    const end = new Date(editingShift.end_at).getTime();
    return shifts.filter((shift) => {
      if (shift.id === editingShift.id || shift.status === 'cancelado') return false;
      const otherIds = shift.status === 'substituido' && shift.replacement_professional_id
        ? [shift.replacement_professional_id]
        : [shift.professional_id, shift.replacement_professional_id].filter(Boolean);
      if (!assignedIds.some((id) => otherIds.includes(id))) return false;
      return start < new Date(shift.end_at).getTime() && new Date(shift.start_at).getTime() < end;
    });
  }, [editingShift, editProfId, editRepProfId, editStatus, shifts]);

  const uncoveredCount = shifts.filter(
    (s) => s.status === 'descoberto' || (!s.professional_id && s.status !== 'cancelado'),
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Escalas e Plantões
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Planejamento 12x36, 24h ou personalizado com detecção automática de conflitos e descobertos.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-xs font-medium px-4 py-2.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Novo plantão
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}

      {uncoveredCount > 0 && (
        <div className="rounded-2xl bg-[#F8E1E5]/70 border border-[#F8E1E5] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[#8C2D41]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Há <strong className="tabular-nums">{uncoveredCount}</strong> plantão(ões) sem cobertura profissional atribuída.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOnlyUncovered((v) => !v)}
            className="text-xs font-semibold text-[#8C2D41] underline cursor-pointer self-start sm:self-auto"
          >
            {onlyUncovered ? 'Mostrar toda a escala' : 'Filtrar apenas descobertos'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4"><p className="text-xs text-[#89818A]">Plantões no período</p><p className="mt-1 text-2xl font-semibold text-[#39333A] tabular-nums">{visibleShifts.length}</p></div>
        <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4"><p className="text-xs text-[#89818A]">Sem cobertura</p><p className="mt-1 text-2xl font-semibold text-[#8C2D41] tabular-nums">{visibleShifts.filter((s) => s.status === 'descoberto' || (!s.professional_id && s.status !== 'cancelado')).length}</p></div>
        <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4"><p className="text-xs text-[#89818A]">Em andamento</p><p className="mt-1 text-2xl font-semibold text-[#1F5B3F] tabular-nums">{visibleShifts.filter((s) => s.status === 'em_andamento').length}</p></div>
        <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4"><p className="text-xs text-[#89818A]">Concluídos</p><p className="mt-1 text-2xl font-semibold text-[#39333A] tabular-nums">{visibleShifts.filter((s) => s.status === 'concluido').length}</p></div>
      </div>
      {/* Calendar Controls */}
      <div className="bg-white rounded-2xl border border-[#EFE4E9] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftAnchor(-1)}
            aria-label="Período anterior"
            className="p-2 rounded-xl border border-[#EFE4E9] hover:bg-[#FDF8FA] text-[#39333A] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-2 text-sm font-semibold text-[#39333A] flex items-center gap-2 tabular-nums">
            <Calendar className="w-4 h-4 text-[#D98BA7]" />
            <label className="flex items-center gap-2 cursor-pointer">
              <span className="sr-only">Escolher data da agenda</span>
              <input type="date" value={`${anchorDate.getFullYear()}-${String(anchorDate.getMonth() + 1).padStart(2, '0')}-${String(anchorDate.getDate()).padStart(2, '0')}`} onChange={(e) => { if (e.target.value) { const [year, month, day] = e.target.value.split('-').map(Number); setAnchorDate(new Date(year, month - 1, day)); } }} className="max-w-[145px] rounded-lg border border-[#EFE4E9] bg-white px-2 py-1.5 text-xs font-semibold text-[#39333A] focus:border-[#D98BA7] focus:outline-none" aria-label="Escolher data da agenda" />
            </label>
            <span className="hidden sm:inline text-xs font-normal text-[#89818A]">{viewMode === 'dia' ? 'Agenda diária' : `${shiftRange.start.toLocaleDateString('pt-BR')} — ${new Date(shiftRange.end.getTime() - 1).toLocaleDateString('pt-BR')}`}</span>
          </div>
          <button
            type="button"
            onClick={() => shiftAnchor(1)}
            aria-label="Próximo período"
            className="p-2 rounded-xl border border-[#EFE4E9] hover:bg-[#FDF8FA] text-[#39333A] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(new Date())}
            className="ml-1 rounded-xl border border-[#EFE4E9] px-3 py-1.5 text-xs font-medium text-[#39333A] hover:bg-[#FDF8FA] cursor-pointer"
          >
            Hoje
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#FDF8FA] border border-[#EFE4E9] rounded-xl">
            {(['dia', 'semana', 'mes'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  viewMode === m
                    ? 'bg-white text-[#39333A] shadow-sm'
                    : 'text-[#89818A] hover:text-[#39333A]'
                }`}
              >
                {m === 'dia' ? 'Diário' : m === 'semana' ? 'Semanal' : 'Mensal'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={load}
            aria-label="Atualizar escala"
            className="p-2 rounded-xl border border-[#EFE4E9] hover:bg-[#FDF8FA] text-[#89818A] cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[#EFE4E9] bg-white p-4 space-y-3">
        <div><h2 className="text-sm font-semibold text-[#39333A]">Localizar plantões</h2><p className="text-xs text-[#89818A] mt-0.5">Filtre por paciente, profissional ou situação.</p></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Buscar paciente ou profissional..." className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm focus:border-[#D98BA7] focus:outline-none" />
          <select value={patientFilter} onChange={(e) => setPatientFilter(e.target.value)} className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm"><option value="">Todos os pacientes</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
          <select value={professionalFilter} onChange={(e) => setProfessionalFilter(e.target.value)} className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm"><option value="">Todos os profissionais</option>{professionals.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm">
            <option value="todos">Todas as situações</option><option value="agendado">Agendado</option><option value="em_andamento">Em andamento</option><option value="concluido">Concluído</option><option value="descoberto">Sem cobertura</option><option value="substituido">Substituído</option><option value="falta">Falta</option><option value="cancelado">Cancelado</option>
          </select>
        </div>
        {(searchTerm || patientFilter || professionalFilter || statusFilter !== 'todos') && <button type="button" onClick={() => { setSearchTerm(''); setPatientFilter(''); setProfessionalFilter(''); setStatusFilter('todos'); }} className="text-xs font-medium text-[#A64D78] hover:underline">Limpar filtros</button>}
      </div>
      {viewMode === 'semana' && (
        <section className="rounded-2xl border border-[#EFE4E9] bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFE4E9]">
            <h2 className="text-sm font-semibold text-[#39333A]">Agenda semanal</h2>
            <p className="text-xs text-[#89818A] mt-1">Visão rápida dos sete dias. Selecione um plantão para gerenciar.</p>
          </div>
          <div className="overflow-x-auto">
            <div className="grid grid-cols-7 min-w-[840px] divide-x divide-[#F1E8EC]">
              {weekCalendar.map((day) => {
                const isToday = day.date.toDateString() === new Date().toDateString();
                return (
                  <div key={day.date.toISOString()} className="min-h-[210px] p-2">
                    <button type="button" onClick={() => { setAnchorDate(day.date); setViewMode('dia'); }} className={`mb-2 w-full rounded-lg px-2 py-2 text-center transition-colors hover:ring-1 hover:ring-[#D98BA7] cursor-pointer ${isToday ? 'bg-[#F9EAF0]' : 'bg-[#FBF8FA]'}`} aria-label={`Ver agenda de ${day.date.toLocaleDateString('pt-BR')}`}>
                      <p className="text-[10px] uppercase text-[#89818A]">{day.date.toLocaleDateString('pt-BR', { weekday: 'short' })}</p>
                      <p className={`text-sm font-bold tabular-nums ${isToday ? 'text-[#A64D78]' : 'text-[#39333A]'}`}>{day.date.getDate()}</p>
                    </button>
                    <div className="space-y-2">
                      {day.items.length === 0 ? <p className="py-3 text-center text-[10px] text-[#B2AAB0]">Sem plantões</p> : day.items.map((shift) => (
                        <button key={shift.id} type="button" onClick={() => openEditShift(shift)} className="w-full rounded-lg border border-[#F0E5EA] bg-[#FFFCFD] p-2 text-left hover:border-[#D98BA7]">
                          <p className="text-[10px] font-bold text-[#A64D78] tabular-nums">{formatTimeBr(shift.start_at)}–{formatTimeBr(shift.end_at)}</p>
                          <p className="mt-1 text-[11px] font-semibold text-[#39333A] leading-tight">{shift.patient_name}</p>
                          <p className="mt-1 text-[10px] text-[#89818A] leading-tight">{shift.replacement_name || shift.professional_name || 'Sem cobertura'}</p>
                          {(!shift.professional_id && shift.status !== 'cancelado') && <span className="mt-1 inline-block rounded bg-[#FBE9EA] px-1.5 py-0.5 text-[9px] text-[#8C2D41]">Descoberto</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {scheduleConflicts.length > 0 && (
        <section className="rounded-2xl border border-[#F2D6D8] bg-[#FFF9F9] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#8C2D41]">
            <AlertTriangle className="h-4 w-4" /> Conflitos de horário detectados
          </div>
          <p className="mt-1 text-xs text-[#8C2D41]">Há profissionais atribuídos a plantões com horários sobrepostos neste período. Revise antes de confirmar a escala.</p>
          <div className="mt-3 space-y-2">
            {scheduleConflicts.slice(0, 5).map((conflict, index) => (
              <div key={`${conflict.first.id}-${conflict.second.id}-${index}`} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl bg-white border border-[#F2D6D8] px-3 py-2">
                <p className="text-xs text-[#5A4650]"><strong>{conflict.professional}</strong> · {conflict.first.patient_name} e {conflict.second.patient_name}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => openEditShift(conflict.first)} className="text-[11px] font-semibold text-[#A64D78] underline">Ver primeiro</button>
                  <button type="button" onClick={() => openEditShift(conflict.second)} className="text-[11px] font-semibold text-[#A64D78] underline">Ver segundo</button>
                </div>
              </div>
            ))}
            {scheduleConflicts.length > 5 && <p className="text-[11px] text-[#8C2D41]">E mais {scheduleConflicts.length - 5} conflito(s).</p>}
          </div>
        </section>
      )}

      {viewMode === 'mes' && (
        <section className="rounded-2xl border border-[#EFE4E9] bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFE4E9] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#39333A]">Agenda mensal</h2>
              <p className="text-xs text-[#89818A] mt-1">Selecione um dia para abrir a agenda diária.</p>
            </div>
            <span className="text-xs font-semibold text-[#A64D78]">{visibleShifts.length} plantões</span>
          </div>
          <div className="p-2 sm:p-4">
            <div className="grid grid-cols-7 gap-1 mb-1">
              {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((day) => (
                <div key={day} className="py-2 text-center text-[10px] sm:text-xs font-semibold text-[#89818A]">{day}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthCalendar.map((cell) => {
                const isToday = cell.date.toDateString() === new Date().toDateString();
                const isSelected = cell.date.toDateString() === anchorDate.toDateString();
                const uncovered = cell.items.filter((s) => s.status === 'descoberto' || (!s.professional_id && s.status !== 'cancelado')).length;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => { setAnchorDate(cell.date); setViewMode('dia'); }}
                    className={`min-h-[76px] sm:min-h-[100px] rounded-xl border p-1.5 sm:p-2 text-left transition-colors cursor-pointer ${cell.inMonth ? 'bg-white' : 'bg-[#FBF8FA] opacity-50'} ${isSelected ? 'border-[#A64D78] ring-1 ring-[#A64D78]' : 'border-[#F0E5EA] hover:bg-[#FDF5F8]'}`}
                    aria-label={`${cell.date.toLocaleDateString('pt-BR')}, ${cell.items.length} plantões`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-xs font-semibold tabular-nums ${isToday ? 'flex h-6 w-6 items-center justify-center rounded-full bg-[#A64D78] text-white' : 'text-[#39333A]'}`}>{cell.date.getDate()}</span>
                      {uncovered > 0 && <span className="h-2 w-2 rounded-full bg-[#C44D5E]" title="Plantão sem cobertura" />}
                    </div>
                    {cell.items.length > 0 && (
                      <div className="mt-2 space-y-1">
                        <p className="text-[10px] sm:text-xs font-semibold text-[#A64D78]">{cell.items.length} {cell.items.length === 1 ? 'plantão' : 'plantões'}</p>
                        <p className="hidden sm:block text-[10px] text-[#89818A] truncate">{cell.items[0].patient_name || 'Paciente'}</p>
                        {cell.items.length > 1 && <p className="hidden sm:block text-[10px] text-[#89818A]">+{cell.items.length - 1} outros</p>}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4 px-1 text-[10px] text-[#89818A]">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#A64D78]" /> Dia atual</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#C44D5E]" /> Plantão sem cobertura</span>
              <span>Toque em um dia para ver os horários e profissionais.</span>
            </div>
          </div>
        </section>
      )}

      {/* Programação de plantões */}
      <section className="rounded-2xl border border-[#EFE4E9] bg-white overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-4 border-b border-[#EFE4E9]">
          <div>
            <h2 className="text-sm font-semibold text-[#39333A]">Programação de plantões</h2>
            <p className="text-xs text-[#89818A] mt-1">Organizada por dia e horário, do mais próximo ao mais distante.</p>
          </div>
          <span className="self-start sm:self-auto rounded-full bg-[#FDF3F7] px-3 py-1 text-xs font-semibold text-[#A64D78]">
            {visibleShifts.length} {visibleShifts.length === 1 ? 'plantão' : 'plantões'}
          </span>
        </div>
        {shiftsByDay.length === 0 ? (
          <div className="p-10 text-center">
            <Calendar className="w-8 h-8 mx-auto text-[#D9B7C5]" />
            <p className="mt-3 text-sm font-medium text-[#39333A]">Nenhum plantão neste período</p>
            <p className="text-xs text-[#89818A] mt-1">Ajuste o período ou os filtros, ou cadastre um novo plantão.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#F1E8EC]">
            {shiftsByDay.map((day) => (
              <div key={day.key} className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h3 className="text-xs sm:text-sm font-semibold text-[#5A4650] capitalize">{day.label}</h3>
                  <span className="text-[11px] text-[#89818A] whitespace-nowrap">{day.items.length} {day.items.length === 1 ? 'registro' : 'registros'}</span>
                </div>
                <div className="space-y-3">
                  {day.items.map((s) => (
                    <article key={s.id} className="rounded-xl border border-[#F0E5EA] bg-[#FFFCFD] p-3 sm:p-4">
                      <div className="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-5">
                        <div className="flex items-center gap-3 lg:w-36 shrink-0">
                          <div className="rounded-xl bg-[#F9EAF0] px-3 py-2 text-center min-w-[76px]">
                            <p className="text-sm font-bold text-[#A64D78] tabular-nums">{formatTimeBr(s.start_at)}</p>
                            <p className="text-[10px] text-[#89818A]">até {formatTimeBr(s.end_at)}</p>
                          </div>
                          <div className="lg:hidden min-w-0">
                            <p className="text-sm font-semibold text-[#39333A] truncate">{s.patient_name}</p>
                            <p className="text-[11px] text-[#89818A]">{s.shift_type}</p>
                          </div>
                        </div>
                        <div className="hidden lg:block flex-1 min-w-0">
                          <p className="text-sm font-semibold text-[#39333A]">{s.patient_name}</p>
                          <p className="text-[11px] text-[#89818A] mt-0.5">{s.shift_type}{s.is_demo === 1 ? ' · Demonstração' : ''}</p>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[10px] uppercase tracking-wide text-[#A0969D] mb-1">Profissional responsável</p>
                          {s.replacement_name ? (
                            <div>
                              <p className="text-xs font-semibold text-[#39333A]">{s.replacement_name}</p>
                              <p className="text-[11px] text-[#89818A]">Substitui {s.professional_name || 'titular'}</p>
                            </div>
                          ) : s.professional_name ? (
                            <p className="text-xs font-medium text-[#39333A]">{s.professional_name}</p>
                          ) : (
                            <p className="text-xs font-semibold text-[#8C2D41]">Aguardando profissional</p>
                          )}
                        </div>
                        <div className="flex items-center justify-between sm:justify-start gap-3 lg:w-44 shrink-0">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            s.status === 'concluido' ? 'bg-[#E8F3EC] text-[#1F5B3F]'
                              : s.status === 'em_andamento' ? 'bg-[#EAF1F8] text-[#315D83]'
                              : s.status === 'descoberto' || s.status === 'falta' || (!s.professional_id && s.status !== 'cancelado') ? 'bg-[#FBE9EA] text-[#8C2D41]'
                              : s.status === 'cancelado' ? 'bg-[#F0EEF0] text-[#777078]'
                              : 'bg-[#F8F0E3] text-[#8A642B]'
                          }`}>
                            {shiftStatusLabel(s.status)}
                          </span>
                          <button type="button" onClick={() => openEditShift(s)} className="rounded-lg border border-[#EAD9E1] bg-white hover:bg-[#F9EAF0] px-3 py-2 text-xs font-semibold text-[#8F4568] cursor-pointer whitespace-nowrap">
                            Gerenciar
                          </button>
                        </div>
                      </div>
                      {s.absence_request?.status === 'pendente' && (
                        <div className="mt-3 rounded-xl border border-[#EAD9E1] bg-[#FFF8FA] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#8F4568]">Solicitação de ausência do profissional</p>
                            <span className="text-[10px] font-semibold rounded-full bg-[#F8F0E3] px-2 py-1 text-[#8A642B]">Aguardando análise</span>
                          </div>
                          <p className="mt-1 text-xs text-[#5A4650]">{s.absence_request.reason}</p>
                          <div className="mt-3 flex flex-wrap justify-end gap-2">
                            <button type="button" disabled={saving} onClick={() => handleReviewAbsence(s, 'recusada')} className="rounded-lg border border-[#EAD9E1] bg-white px-3 py-2 text-xs font-semibold text-[#8C2D41] disabled:opacity-50">Recusar</button>
                            <button type="button" disabled={saving} onClick={() => handleReviewAbsence(s, 'aprovada')} className="rounded-lg bg-[#D98BA7] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Aprovar e liberar plantão</button>
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Create Shift Modal */}
      {createOpen && createPortal((
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#39333A]/45 p-4">
          <div className="my-auto max-h-[90dvh] overflow-y-auto bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-lg p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg font-semibold text-[#39333A]">
                Agendar plantão
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-[#89818A] hover:bg-[#FDF8FA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Paciente *
                </label>
                <select
                  required
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                >
                  <option value="">Selecione o paciente...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Tipo de escala
                  </label>
                  <select
                    value={shiftType}
                    onChange={(e) =>
                      handleShiftTypeChange(e.target.value as '12x36' | '24h' | 'personalizado')
                    }
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  >
                    <option value="12x36">Escala 12x36</option>
                    <option value="24h">Plantão 24 horas</option>
                    <option value="personalizado">Horário personalizado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Profissional (deixe vazio p/ descoberto)
                  </label>
                  <select
                    value={professionalId}
                    onChange={(e) => setProfessionalId(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  >
                    <option value="">Sem cobertura (definir depois)</option>
                    {professionals.map((pr) => {
                      const unavailable = !availableProfessionals.some((available) => available.id === pr.id);
                      return <option key={pr.id} value={pr.id}>{pr.full_name}{unavailable ? ' · conflito de horário' : ''}</option>;
                    })}
                  </select>
                  {selectedProfessionalConflicts.length > 0 && (
                    <p className="mt-1.5 text-[11px] text-[#8C2D41]">Atenção: este profissional já possui {selectedProfessionalConflicts.length} plantão(ões) sobreposto(s) neste horário. Escolha outro profissional ou ajuste o período.</p>
                  )}
                  {startAtLocal && endAtLocal && availableProfessionals.length > 0 && (
                    <p className="mt-1.5 text-[11px] text-[#39704E]">{availableProfessionals.length} profissional(is) sem conflito de horário identificado.</p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Início previsto *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={startAtLocal}
                    onChange={(e) => setStartAtLocal(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Término previsto *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={endAtLocal}
                    onChange={(e) => setEndAtLocal(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Observações da escala
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-[#EFE4E9]">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-[#EFE4E9] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  {saving ? 'Validando conflito...' : 'Salvar plantão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ), document.body)}

      {/* Manage / Substitute / Absence Modal */}
      {editingShift && createPortal((
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/40 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#39333A]">
                  Gerenciar plantão
                </h2>
                <p className="text-xs text-[#89818A] mt-0.5">
                  {editingShift.patient_name} · {formatDateTimeBr(editingShift.start_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingShift(null)}
                className="p-1.5 rounded-lg text-[#89818A] hover:bg-[#FDF8FA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateShift} className="space-y-4">
              {editStatus === 'descoberto' && suggestedProfessionals.length > 0 && (
                <div className="rounded-xl border border-[#DCEBE2] bg-[#F5FAF6] p-3">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-xs font-semibold text-[#1F5B3F]">Sugestões para este plantão</p>
                    <span className="text-[10px] text-[#668273]">Sem conflito de horário</span>
                  </div>
                  <div className="space-y-2">
                    {suggestedProfessionals.map((person) => {
                      const hasPatientExperience = shifts.some((shift) =>
                        shift.patient_id === editingShift.patient_id
                        && shift.id !== editingShift.id
                        && shift.status !== 'cancelado'
                        && (shift.professional_id === person.id || shift.replacement_professional_id === person.id),
                      );
                      return (
                        <div key={person.id} className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#39333A] truncate">{person.full_name}</p>
                            <p className="text-[10px] text-[#89818A]">{hasPatientExperience ? 'Já atuou com este paciente' : 'Sem conflito identificado na escala'}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditProfId(person.id);
                              setEditRepProfId('');
                              setEditStatus('agendado');
                            }}
                            className="shrink-0 rounded-lg border border-[#B9D8C5] bg-white px-2.5 py-1.5 text-[10px] font-semibold text-[#1F5B3F] hover:bg-[#EAF5ED] cursor-pointer"
                          >
                            Selecionar
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Profissional titular
                </label>
                <select
                  value={editProfId}
                  onChange={(e) => {
                    setEditProfId(e.target.value);
                    if (e.target.value && editStatus === 'descoberto') setEditStatus('agendado');
                  }}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                >
                  <option value="">Sem cobertura</option>
                  {professionals.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Substituição (opcional)
                </label>
                <select
                  value={editRepProfId}
                  onChange={(e) => {
                    setEditRepProfId(e.target.value);
                    if (e.target.value) setEditStatus('substituido');
                  }}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                >
                  <option value="">Nenhuma substituição</option>
                  {professionals.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.full_name}
                    </option>
                  ))}
                </select>
              </div>
              {editProfessionalConflicts.length > 0 && (
                <div className="rounded-xl border border-[#F2D6D8] bg-[#FFF7F7] px-3 py-2.5 text-xs text-[#8C2D41]">
                  <strong>Conflito de horário:</strong> o profissional selecionado também está atribuído a {editProfessionalConflicts.length} outro(s) plantão(ões) sobreposto(s). A alteração não poderá ser salva até corrigir a escala.
                  <div className="mt-1.5 space-y-1">
                    {editProfessionalConflicts.slice(0, 3).map((conflict) => (
                      <p key={conflict.id}>• {conflict.patient_name} — {formatDateTimeBr(conflict.start_at)}</p>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Situação do plantão
                </label>
                {['em_andamento', 'concluido'].includes(editingShift.status) ? (
                  <div className="rounded-xl border border-[#EFE4E9] bg-[#FDF8FA] px-3.5 py-2.5 text-sm text-[#39333A]">
                    {shiftStatusLabel(editingShift.status)}
                    <p className="mt-1 text-[11px] text-[#89818A]">
                      {editingShift.status === 'concluido'
                        ? 'Conclusão registrada automaticamente após check-in e check-out.'
                        : 'Situação controlada pelo registro de check-in e check-out.'}
                    </p>
                  </div>
                ) : (
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ShiftStatus)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                  >
                    <option value="agendado">Agendado</option>
                    <option value="descoberto">Sem cobertura</option>
                    <option value="substituido">Substituído</option>
                    <option value="falta">Falta registrada</option>
                    <option value="cancelado">Cancelado</option>
                  </select>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Motivo / observação operacional
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm focus:border-[#D98BA7] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-[#EFE4E9]">
                <button
                  type="button"
                  onClick={() => setEditingShift(null)}
                  className="rounded-xl border border-[#EFE4E9] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || editProfessionalConflicts.length > 0 || (!!editProfId && editProfId === editRepProfId)}
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2 text-xs font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? 'Atualizando...' : 'Salvar alteração'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ), document.body)}
    </div>
  );
};
