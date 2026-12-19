import React, { useState } from 'react';
import { CheckCircle2, Clock, LocateFixed, LogIn, LogOut, MapPin } from 'lucide-react';
import { apiFetch, formatDateTimeBr, shiftStatusLabel } from '../../lib/api.ts';
import type { Shift } from '../../types.ts';

interface ProfissionalCheckInOutProps {
  shifts: Shift[];
  onCompleted: () => Promise<void>;
}

export const ProfissionalCheckInOut: React.FC<ProfissionalCheckInOutProps> = ({
  shifts,
  onCompleted,
}) => {
  const [activeShift, setActiveShift] = useState<Shift | null>(null);
  const [mode, setMode] = useState<'in' | 'out' | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [address, setAddress] = useState('');
  const [addressStatus, setAddressStatus] = useState('');
  const [locStatus, setLocStatus] = useState<string>('');
  const [locationNote, setLocationNote] = useState('');
  const [finalNotes, setFinalNotes] = useState('');
  const [evolutionTitle, setEvolutionTitle] = useState('Evolução do plantão');
  const [evolutionContent, setEvolutionContent] = useState('');
  const [vitalBp, setVitalBp] = useState('');
  const [vitalHr, setVitalHr] = useState('');
  const [vitalTemp, setVitalTemp] = useState('');
  const [vitalSpo2, setVitalSpo2] = useState('');
  const [vitalRr, setVitalRr] = useState('');
  const [vitalGlucose, setVitalGlucose] = useState('');
  const [vitalNotes, setVitalNotes] = useState('');
  const [evolutionSavedForShift, setEvolutionSavedForShift] = useState<string | null>(null);
  const [vitalsSavedForShift, setVitalsSavedForShift] = useState<string | null>(null);
  const [handoverSummary, setHandoverSummary] = useState('');
  const [handoverPending, setHandoverPending] = useState('');
  const [handoverMeds, setHandoverMeds] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const reverseGeocode = async (lat: number, lng: number): Promise<string> => {
    type AddressCandidate = { formatted: string; score: number };
    const candidates: AddressCandidate[] = [];

    const buildAddress = (fields: {
      street?: string;
      number?: string;
      neighborhood?: string;
      city?: string;
      state?: string;
      postcode?: string;
    }): AddressCandidate | null => {
      const street = fields.street?.trim();
      const number = fields.number?.trim();
      const neighborhood = fields.neighborhood?.trim();
      const city = fields.city?.trim();
      const state = fields.state?.trim();
      const postcode = fields.postcode?.trim();
      const streetLine = [street, number].filter(Boolean).join(', ');
      const parts = [streetLine, neighborhood, city, state, postcode].filter(Boolean);
      const formatted = [...new Set(parts)].join(' — ');
      if (!formatted) return null;
      // Rua e número valem mais que dados genéricos de cidade/região.
      const score = (street ? 100 : 0) + (number ? 50 : 0) +
        (neighborhood ? 20 : 0) + (city ? 10 : 0) +
        (state ? 3 : 0) + (postcode ? 5 : 0);
      return { formatted, score };
    };

    const requests = await Promise.allSettled([
      (async () => {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=pt-BR`,
          { signal: AbortSignal.timeout(9000) },
        );
        if (!response.ok) return;
        const data = await response.json();
        const a = data?.address;
        if (!a) return;
        const candidate = buildAddress({
          street: a.road || a.pedestrian || a.residential || a.footway || a.path,
          number: a.house_number,
          neighborhood: a.neighbourhood || a.suburb || a.quarter || a.city_district,
          city: a.city || a.town || a.village || a.municipality,
          state: a.state,
          postcode: a.postcode,
        });
        if (candidate) candidates.push(candidate);
      })(),
      (async () => {
        const response = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=pt`,
          { signal: AbortSignal.timeout(9000) },
        );
        if (!response.ok) return;
        const data = await response.json();
        const street = data.street ||
          data.localityInfo?.informative?.find((x: any) => x.description === 'street')?.name;
        const candidate = buildAddress({
          street,
          number: data.houseNumber,
          neighborhood: data.locality || data.localityInfo?.administrative?.[0]?.name,
          city: data.city || data.locality || data.principalSubdivision,
          state: data.principalSubdivision,
          postcode: data.postcode,
        });
        if (candidate) candidates.push(candidate);
      })(),
      (async () => {
        const response = await fetch(
          `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=pt`,
          { signal: AbortSignal.timeout(9000) },
        );
        if (!response.ok) return;
        const data = await response.json();
        const place = data?.features?.[0]?.properties;
        if (!place) return;
        const candidate = buildAddress({
          street: place.street || place.name,
          number: place.housenumber,
          neighborhood: place.suburb || place.district,
          city: place.city || place.county,
          state: place.state,
          postcode: place.postcode,
        });
        if (candidate) candidates.push(candidate);
      })(),
    ]);

    const best = candidates.sort((a, b) => b.score - a.score)[0];
    return best?.formatted || '';
  };

  const requestPointLocation = () => {
    setError(null);
    if (!navigator.geolocation) {
      setLocStatus('Geolocalização não suportada neste dispositivo. Informe a justificativa abaixo.');
      return;
    }
    setLocStatus('Obtendo localização pontual...');
    setAddressStatus('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng, accuracy: pos.coords.accuracy });
        setAddress('');
        const accuracyMeters = Math.round(pos.coords.accuracy);
        setLocStatus(`GPS capturado (${lat.toFixed(5)}, ${lng.toFixed(5)}). Precisão estimada: ${accuracyMeters} m.${accuracyMeters > 50 ? ' Se possível, tente novamente em local aberto para melhorar a precisão.' : ''}`);
        setAddressStatus('Buscando endereço em serviços de mapas...');
        const foundAddress = await reverseGeocode(lat, lng);
        if (foundAddress) {
          setAddress(foundAddress);
          setAddressStatus('Endereço identificado automaticamente. Confira e corrija se necessário.');
        } else {
          setAddressStatus('Não foi possível localizar o endereço automaticamente. Digite o endereço abaixo; as coordenadas GPS foram salvas.');
        }
      },
      (geoError) => {
        setCoords(null);
        const reason = geoError.code === 1
          ? 'Permissão de localização negada. Autorize o acesso à localização nas configurações do navegador.'
          : geoError.code === 2
            ? 'O dispositivo não conseguiu determinar a localização. Verifique o GPS e tente novamente.'
            : 'A localização demorou para responder. Tente novamente em local aberto.';
        setLocStatus(reason);
      },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 },
    );
  };

  const openCheckIn = (s: Shift) => {
    setActiveShift(s);
    setMode('in');
    setCoords(null);
    setAddress('');
    setAddressStatus('');
    setLocStatus('');
    setLocationNote('');
    setError(null);
    setSuccess(null);
  };

  const openCheckOut = (s: Shift) => {
    setActiveShift(s);
    setMode('out');
    setCoords(null);
    setAddress('');
    setAddressStatus('');
    setEvolutionTitle(`Evolução do plantão — ${s.patient_name}`);
    setEvolutionContent('');
    setVitalBp('');
    setVitalHr('');
    setVitalTemp('');
    setVitalSpo2('');
    setVitalRr('');
    setVitalGlucose('');
    setVitalNotes('');
    if (evolutionSavedForShift !== s.id) setEvolutionSavedForShift(null);
    if (vitalsSavedForShift !== s.id) setVitalsSavedForShift(null);
    setLocStatus('');
    setLocationNote('');
    setFinalNotes('');
    setHandoverSummary('');
    setHandoverPending('');
    setHandoverMeds('');
    setError(null);
    setSuccess(null);
  };

  const handleConfirmCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    if (!coords && !address.trim() && !locationNote.trim()) {
      setError('Capture o GPS, informe o endereço do local ou justifique a indisponibilidade da localização.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ checkInAt: string; delayMinutes: number }>(
        '/api/attendance/check-in',
        {
          method: 'POST',
          body: JSON.stringify({
            shiftId: activeShift.id,
            lat: coords?.lat ?? null,
            lng: coords?.lng ?? null,
            address: address.trim() || null,
            locationNote,
          }),
        },
      );
      setSuccess(
        `Check-in registrado pelo servidor às ${formatDateTimeBr(res.checkInAt)}.`,
      );
      setActiveShift(null);
      setMode(null);
      await onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar check-in.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCheckOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    if (evolutionSavedForShift !== activeShift.id && !evolutionContent.trim()) {
      setError('Preencha a evolução do plantão antes de finalizar o check-out.');
      return;
    }
    const hasVitals = Boolean(vitalBp || vitalHr || vitalTemp || vitalSpo2 || vitalRr || vitalGlucose || vitalNotes.trim());
    setBusy(true);
    setError(null);
    try {
      if (evolutionSavedForShift !== activeShift.id) {
        await apiFetch('/api/care-records', {
          method: 'POST',
          body: JSON.stringify({
            patientId: activeShift.patient_id,
            shiftId: activeShift.id,
            recordType: 'evolucao',
            title: evolutionTitle.trim() || 'Evolução do plantão',
            content: evolutionContent.trim(),
            feedingStatus: '',
            hydrationMl: null,
            eliminationNotes: '',
            isNursingProcedure: false,
            parentRecordId: null,
          }),
        });
        setEvolutionSavedForShift(activeShift.id);
      }
      if (hasVitals && vitalsSavedForShift !== activeShift.id) {
        await apiFetch('/api/vital-signs', {
          method: 'POST',
          body: JSON.stringify({
            patientId: activeShift.patient_id,
            shiftId: activeShift.id,
            bloodPressure: vitalBp,
            heartRate: vitalHr ? Number(vitalHr) : null,
            temperature: vitalTemp ? Number(vitalTemp) : null,
            oxygenSaturation: vitalSpo2 ? Number(vitalSpo2) : null,
            respiratoryRate: vitalRr ? Number(vitalRr) : null,
            capillaryGlucose: vitalGlucose ? Number(vitalGlucose) : null,
            notes: vitalNotes,
          }),
        });
        setVitalsSavedForShift(activeShift.id);
      }
      const res = await apiFetch<{ checkOutAt: string }>('/api/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({
          shiftId: activeShift.id,
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
          address: address.trim() || null,
          locationNote,
          finalNotes,
          handoverSummary,
          handoverPending,
          handoverMeds,
        }),
      });
      setSuccess(
        `Plantão finalizado com sucesso às ${formatDateTimeBr(res.checkOutAt)}.`,
      );
      setActiveShift(null);
      setMode(null);
      setEvolutionSavedForShift(null);
      setVitalsSavedForShift(null);
      await onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao finalizar plantão.');
    } finally {
      setBusy(false);
    }
  };

  const actionableShifts = shifts.filter(
    (s) => s.status === 'agendado' || s.status === 'em_andamento' || s.status === 'substituido',
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#39333A]">
          Check-in / Check-out
        </h1>
        <p className="text-sm text-[#89818A] mt-1">
          Registre o início e o encerramento de cada plantão. Horários são validados automaticamente pelo servidor.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}
      {success && (
        <div className="rounded-xl bg-[#DCEFE5] px-4 py-3 text-sm text-[#1F5B3F] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Action Form when a shift is selected */}
      {activeShift && mode === 'in' && (
        <form
          onSubmit={handleConfirmCheckIn}
          className="bg-white rounded-2xl border border-[#D98BA7] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#39333A]">
                Iniciar plantão — {activeShift.patient_name}
              </h2>
              <p className="text-xs text-[#89818A] mt-0.5 tabular-nums">
                Previsto: {formatDateTimeBr(activeShift.start_at)} até{' '}
                {formatDateTimeBr(activeShift.end_at)}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#39333A]">
                <strong>Localização pontual (opcional):</strong> usada apenas neste momento do check-in, sem rastreamento contínuo.
              </div>
              <button
                type="button"
                onClick={requestPointLocation}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#D98BA7] bg-white hover:bg-[#F7E8EE] px-4 py-2.5 text-xs font-medium text-[#39333A] cursor-pointer shrink-0 min-h-[44px]"
              >
                <LocateFixed className="w-4 h-4 text-[#D98BA7]" />
                Capturar localização atual
              </button>
            </div>
            {locStatus && (
              <div className="text-xs text-[#89818A] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#D98BA7] shrink-0" />
                <span>{locStatus}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">
                Endereço do local (automático ou manual)
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, número, bairro, cidade..."
                className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm focus:border-[#D98BA7] focus:outline-none"
              />
              {addressStatus && <p className="mt-1 text-xs text-[#89818A]">{addressStatus}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#39333A] mb-1">
                {coords || address.trim()
                  ? 'Observação adicional (opcional)'
                  : 'Justificativa caso não seja possível enviar localização *'}
              </label>
              <input
                type="text"
                required={!coords && !address.trim()}
                value={locationNote}
                onChange={(e) => setLocationNote(e.target.value)}
                placeholder="Ex.: Sinal de GPS indisponível no apartamento"
                className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm focus:border-[#D98BA7] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveShift(null);
                setMode(null);
              }}
              className="rounded-xl border border-[#EFE4E9] px-4 py-3 text-sm font-medium text-[#39333A] cursor-pointer min-h-[44px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-6 py-3 text-sm font-medium cursor-pointer min-h-[44px]"
            >
              <LogIn className="w-4 h-4" />
              {busy ? 'Registrando...' : 'Confirmar início do plantão'}
            </button>
          </div>
        </form>
      )}

      {activeShift && mode === 'out' && (
        <form
          onSubmit={handleConfirmCheckOut}
          className="bg-white rounded-2xl border border-[#D98BA7] p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-[#39333A]">
              Finalizar plantão — {activeShift.patient_name}
            </h2>
            <p className="text-xs text-[#89818A] mt-0.5 tabular-nums">
              Entrada registrada às {formatDateTimeBr(activeShift.check_in_at)}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-4">
            <span className="text-xs text-[#39333A]">
              Deseja registrar sua localização pontual de saída? (Opcional)
            </span>
            <button
              type="button"
              onClick={requestPointLocation}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2 text-xs font-medium text-[#39333A] cursor-pointer min-h-[44px]"
            >
              <LocateFixed className="w-4 h-4 text-[#D98BA7]" />
              Capturar localização
            </button>
          </div>
          {locStatus && <div className="text-xs text-[#89818A]">{locStatus}</div>}
          <div className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-4 space-y-2">
            <label className="block text-xs font-medium text-[#39333A]">
              Endereço do local de saída (automático ou manual)
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Rua, número, bairro, cidade..."
              className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm focus:border-[#D98BA7] focus:outline-none"
            />
            {addressStatus && <p className="text-xs text-[#89818A]">{addressStatus}</p>}
          </div>

          <div className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-4 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#39333A]">Evolução do atendimento *</h3>
              <p className="text-xs text-[#89818A] mt-1">Será salva no prontuário e vinculada automaticamente a este plantão.</p>
            </div>
            <input type="text" required required={evolutionSavedForShift !== activeShift.id} value={evolutionTitle} onChange={(e) => setEvolutionTitle(e.target.value)} placeholder="Título da evolução" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm" />
            <textarea rows={4} required={evolutionSavedForShift !== activeShift.id} value={evolutionContent} onChange={(e) => setEvolutionContent(e.target.value)} placeholder="Descreva as condições do paciente, cuidados realizados, resposta apresentada e intercorrências..." className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm" />
            {evolutionSavedForShift === activeShift.id && <p className="text-xs text-[#1F5B3F]">Evolução já salva para este plantão.</p>}
          </div>

          <div className="rounded-xl bg-[#FDF8FA] border border-[#EFE4E9] p-4 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#39333A]">Sinais vitais</h3>
              <p className="text-xs text-[#89818A] mt-1">Preencha os parâmetros aferidos. Campos não medidos podem ficar vazios.</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="text-xs text-[#39333A]">PA (mmHg)<input value={vitalBp} onChange={(e) => setVitalBp(e.target.value)} placeholder="120/80" className="mt-1 w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm" /></label>
              <label className="text-xs text-[#39333A]">FC (bpm)<input type="number" value={vitalHr} onChange={(e) => setVitalHr(e.target.value)} placeholder="75" className="mt-1 w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm" /></label>
              <label className="text-xs text-[#39333A]">Temperatura (°C)<input type="number" step="0.1" value={vitalTemp} onChange={(e) => setVitalTemp(e.target.value)} placeholder="36.5" className="mt-1 w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm" /></label>
              <label className="text-xs text-[#39333A]">SpO2 (%)<input type="number" value={vitalSpo2} onChange={(e) => setVitalSpo2(e.target.value)} placeholder="98" className="mt-1 w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm" /></label>
              <label className="text-xs text-[#39333A]">FR (irpm)<input type="number" value={vitalRr} onChange={(e) => setVitalRr(e.target.value)} placeholder="16" className="mt-1 w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm" /></label>
              <label className="text-xs text-[#39333A]">Glicemia<input type="number" value={vitalGlucose} onChange={(e) => setVitalGlucose(e.target.value)} placeholder="98" className="mt-1 w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm" /></label>
            </div>
            <label className="block text-xs text-[#39333A]">Observações dos sinais vitais<input value={vitalNotes} onChange={(e) => setVitalNotes(e.target.value)} className="mt-1 w-full rounded-xl border border-[#EFE4E9] bg-white px-3 py-2.5 text-sm" /></label>
            {vitalsSavedForShift === activeShift.id && <p className="text-xs text-[#1F5B3F]">Sinais vitais já salvos para este plantão.</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#39333A] mb-1">
              Observações finais do plantão
            </label>
            <textarea
              rows={2}
              value={finalNotes}
              onChange={(e) => setFinalNotes(e.target.value)}
              placeholder="Resumo geral das condições do paciente ao término..."
              className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2.5 text-sm focus:border-[#D98BA7] focus:outline-none"
            />
          </div>

          <div className="border-t border-[#EFE4E9] pt-4 space-y-3">
            <div className="text-xs font-semibold text-[#39333A]">
              Passagem de plantão (opcional agora — recomenda-se preencher ao sair)
            </div>
            <div>
              <label className="block text-xs text-[#89818A] mb-1">
                Resumo para o próximo profissional
              </label>
              <textarea
                rows={2}
                value={handoverSummary}
                onChange={(e) => setHandoverSummary(e.target.value)}
                placeholder="Como o paciente evoluiu durante o turno..."
                className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#89818A] mb-1">Pendências</label>
                <input
                  type="text"
                  value={handoverPending}
                  onChange={(e) => setHandoverPending(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#89818A] mb-1">
                  Alertas de medicação / cuidados
                </label>
                <input
                  type="text"
                  value={handoverMeds}
                  onChange={(e) => setHandoverMeds(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveShift(null);
                setMode(null);
              }}
              className="rounded-xl border border-[#EFE4E9] px-4 py-3 text-sm font-medium text-[#39333A] cursor-pointer min-h-[44px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-6 py-3 text-sm font-medium cursor-pointer min-h-[44px]"
            >
              <LogOut className="w-4 h-4" />
              {busy ? 'Finalizando...' : 'Confirmar encerramento do plantão'}
            </button>
          </div>
        </form>
      )}

      {/* Histórico de plantões já registrados, inclusive quando executados por substituto */}
      {shifts.some((s) => s.check_in_at || s.check_out_at) && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#39333A]">Registros de presença</h2>
          {shifts
            .filter((s) => Boolean(s.check_in_at || s.check_out_at))
            .sort((a, b) => new Date(b.check_in_at || b.start_at).getTime() - new Date(a.check_in_at || a.start_at).getTime())
            .map((s) => (
              <div key={s.id} className="rounded-xl border border-[#EFE4E9] bg-white p-4 space-y-1">
                <div className="text-sm font-semibold text-[#39333A]">{s.patient_name}</div>
                <div className="text-xs text-[#89818A] tabular-nums">
                  Previsto: {formatDateTimeBr(s.start_at)} até {formatDateTimeBr(s.end_at)}
                </div>
                <div className="text-xs text-[#1F5B3F] tabular-nums">
                  Check-in: {formatDateTimeBr(s.check_in_at)} · Check-out: {formatDateTimeBr(s.check_out_at)}
                </div>
                <div className="text-xs text-[#89818A]">
                  Registrado por: {s.attendance_professional_name || 'Profissional não identificado'}
                  {s.attendance_professional_id === s.replacement_professional_id
                    ? ' · Substituto'
                    : s.attendance_professional_id === s.professional_id
                      ? ' · Titular'
                      : ''}
                </div>
              </div>
            ))}
        </section>
      )}

      {/* List of actionable shifts */}
      <div className="space-y-3">
        {actionableShifts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#EFE4E9] p-10 text-center text-sm text-[#89818A]">
            Você não possui plantões abertos ou agendados para check-in/check-out no momento.
          </div>
        ) : (
          actionableShifts.map((s) => {
            const checkedIn = Boolean(s.check_in_at);
            const checkedOut = Boolean(s.check_out_at);
            return (
              <div
                key={s.id}
                className="bg-white rounded-2xl border border-[#EFE4E9] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-base font-semibold text-[#39333A]">{s.patient_name}</div>
                  {s.patient_address && (
                    <div className="text-xs text-[#89818A]">{s.patient_address}</div>
                  )}
                  <div className="text-xs text-[#89818A] tabular-nums flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[#D98BA7]" />
                    <span>
                      {formatDateTimeBr(s.start_at)} até {formatDateTimeBr(s.end_at)} ·{' '}
                      {shiftStatusLabel(s.status)}
                    </span>
                  </div>
                  {checkedIn && (
                    <div className="text-xs text-[#1F5B3F] font-medium tabular-nums">
                      Entrada registrada: {formatDateTimeBr(s.check_in_at)}
                    </div>
                  )}
                  {checkedOut && (
                    <div className="text-xs text-[#1F5B3F] font-medium tabular-nums">
                      Saída registrada: {formatDateTimeBr(s.check_out_at)}
                    </div>
                  )}
                  {s.attendance_professional_name && (
                    <div className="text-xs text-[#89818A]">
                      Plantão executado por: {s.attendance_professional_name}
                      {s.attendance_professional_id === s.replacement_professional_id
                        ? ' · Substituto'
                        : s.attendance_professional_id === s.professional_id
                          ? ' · Titular'
                          : ''}
                    </div>
                  )}
                </div>

                <div className="shrink-0">
                  {!checkedIn ? (
                    <button
                      type="button"
                      onClick={() => openCheckIn(s)}
                      className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-sm font-medium px-5 py-3 cursor-pointer min-h-[44px]"
                    >
                      <LogIn className="w-4 h-4" />
                      Iniciar plantão
                    </button>
                  ) : !checkedOut ? (
                    <button
                      type="button"
                      onClick={() => openCheckOut(s)}
                      className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-[#39333A] hover:bg-[#272228] text-white text-sm font-medium px-5 py-3 cursor-pointer min-h-[44px]"
                    >
                      <LogOut className="w-4 h-4" />
                      Finalizar plantão
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
