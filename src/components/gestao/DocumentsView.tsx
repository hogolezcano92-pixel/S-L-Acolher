import React, { useEffect, useState } from 'react';
import { CalendarDays, Eye, EyeOff, FileDown, FileText, Megaphone, Plus, Upload, X } from 'lucide-react';
import {
  apiFetch,
  fetchAuthorizedFileBlobUrl,
  formatDateTimeBr,
} from '../../lib/api.ts';
import type { CareRecord, DocumentItem, Incident, Patient, Professional, Shift, VitalSign } from '../../types.ts';
import { createPatientCareReportPdf } from '../../lib/pdfReport.ts';

export const DocumentsView: React.FC = () => {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'todos' | DocumentItem['category']>('todos');
  const [releaseFilter, setReleaseFilter] = useState<'todos' | 'internos' | 'familia'>('todos');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState<
    'documento_paciente' | 'documento_profissional' | 'foto_atendimento' | 'comunicado'
  >('documento_paciente');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [patientId, setPatientId] = useState('');
  const [professionalId, setProfessionalId] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [releasedToFamily, setReleasedToFamily] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [reportPatientId, setReportPatientId] = useState('');
  const [reportStartDate, setReportStartDate] = useState('');
  const [reportEndDate, setReportEndDate] = useState('');
  const [generatingReport, setGeneratingReport] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [docRes, patRes, profRes] = await Promise.all([
        apiFetch<{ documents: DocumentItem[] }>('/api/documents'),
        apiFetch<{ patients: Patient[] }>('/api/patients'),
        apiFetch<{ professionals: Professional[] }>('/api/professionals'),
      ]);
      setDocuments(docRes.documents);
      setPatients(patRes.patients);
      setProfessionals(profRes.professionals);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar documentos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      let fileBase64: string | null = null;
      if (file) {
        if (file.size > 3 * 1024 * 1024) {
          throw new Error('O arquivo deve ter até 3 MB nesta versão.');
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
        fileBase64 = btoa(binary);
      }

      await apiFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title,
          description,
          patientId: patientId || null,
          professionalId: professionalId || null,
          expirationDate: category === 'documento_profissional' ? expirationDate || null : null,
          releasedToFamily,
          fileBase64,
          fileName: file?.name ?? null,
          mimeType: file?.type ?? null,
        }),
      });
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setExpirationDate('');
      setFile(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar arquivo.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRelease = async (doc: DocumentItem) => {
    await apiFetch(`/api/documents?id=${encodeURIComponent(doc.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ releasedToFamily: !doc.released_to_family }),
    });
    await load();
  };

  const openFile = async (doc: DocumentItem) => {
    try {
      const url = await fetchAuthorizedFileBlobUrl(doc.id);
      setPreviewUrl(url);
      setPreviewMime(doc.mime_type);
      setPreviewTitle(doc.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao abrir arquivo.');
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  const filteredDocuments = documents.filter((doc) => {
    if (categoryFilter !== 'todos' && doc.category !== categoryFilter) return false;
    if (releaseFilter === 'internos' && doc.released_to_family) return false;
    if (releaseFilter === 'familia' && !doc.released_to_family) return false;
    const query = search.trim().toLocaleLowerCase('pt-BR');
    if (!query) return true;
    return [doc.title, doc.description, doc.patient_name, doc.professional_name, doc.file_name]
      .some((value) => (value || '').toLocaleLowerCase('pt-BR').includes(query));
  });

  const isGeneratedReport = (doc: DocumentItem) => doc.category === 'documento_paciente' && /^Relatório de atendimentos/i.test(doc.title);
  const documentGroups = [
    { key: 'relatorios', title: 'Relatórios clínicos gerados pela Gestão', items: filteredDocuments.filter(isGeneratedReport) },
    { key: 'pacientes', title: 'Documentos dos pacientes', items: filteredDocuments.filter((doc) => doc.category === 'documento_paciente' && !isGeneratedReport(doc)) },
    { key: 'profissionais', title: 'Documentos dos profissionais', items: filteredDocuments.filter((doc) => doc.category === 'documento_profissional') },
    { key: 'fotos', title: 'Fotos de atendimento', items: filteredDocuments.filter((doc) => doc.category === 'foto_atendimento') },
    { key: 'comunicados', title: 'Comunicados oficiais', items: filteredDocuments.filter((doc) => doc.category === 'comunicado') },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Prontuário Clínico
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Acervo clínico organizado por tipo, com relatórios gerados pela Gestão, documentos de pacientes e profissionais, fotos autorizadas e comunicados.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex items-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white text-xs font-medium px-4 py-2.5 cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          Enviar arquivo / comunicado
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
      )}

      <section className="rounded-2xl border border-[#EFE4E9] bg-white p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-[#FDF1F5] p-2.5 text-[#C87493]"><FileDown className="w-5 h-5" /></div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-semibold text-[#39333A]">Relatório de atendimento em PDF</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#89818A]">Reúna evoluções, sinais vitais, ocorrências e plantões de um paciente em um PDF salvo nesta Central de Documentos. O relatório começa como interno; a gestão decide se deseja compartilhá-lo com a família.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#39333A]">Paciente *</label>
            <select value={reportPatientId} onChange={e=>setReportPatientId(e.target.value)} className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm">
              <option value="">Selecione o paciente</option>
              {patients.map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#39333A]">Data inicial</label>
            <input type="date" value={reportStartDate} onChange={e=>setReportStartDate(e.target.value)} className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#39333A]">Data final</label>
            <input type="date" min={reportStartDate || undefined} value={reportEndDate} onChange={e=>setReportEndDate(e.target.value)} className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm" />
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-[#F3E9ED] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-[#89818A]"><CalendarDays className="mr-1 inline h-3.5 w-3.5" />Sem datas: considera todo o histórico do paciente.</p>
          <button type="button" disabled={!reportPatientId || generatingReport || (!!reportStartDate && !!reportEndDate && reportStartDate>reportEndDate)} onClick={async()=>{
            const patient=patients.find(p=>p.id===reportPatientId);
            if(!patient)return;
            setGeneratingReport(true);setError(null);
            try{
              const params=new URLSearchParams({patientId:reportPatientId});
              if(reportStartDate)params.set('startDate',reportStartDate);
              if(reportEndDate)params.set('endDate',reportEndDate);
              const payload=await apiFetch<{shifts:Shift[];careRecords:CareRecord[];vitalSigns:VitalSign[];incidents:Incident[]}>(`/api/reports?${params.toString()}`);
              const blob=createPatientCareReportPdf({patient,periodStart:reportStartDate,periodEnd:reportEndDate,...payload});
              if(blob.size>3*1024*1024)throw new Error('O PDF ultrapassou o limite de 3 MB para armazenamento.');
              const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=1)binary+=String.fromCharCode(bytes[i]!);
              const period=reportStartDate||reportEndDate?`${reportStartDate||'início'} a ${reportEndDate||'hoje'}`:'histórico completo';
              const total=payload.careRecords.length+payload.vitalSigns.length+payload.incidents.length+payload.shifts.length;
              const safeName=patient.full_name.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').toLowerCase();
              await apiFetch('/api/documents',{method:'POST',body:JSON.stringify({category:'documento_paciente',title:`Relatório de atendimentos — ${patient.full_name}`,description:`Período: ${period}. ${total} registros consolidados. Gerado automaticamente pela gestão.`,patientId:patient.id,releasedToFamily:false,fileBase64:btoa(binary),fileName:`relatorio-atendimentos-${safeName}.pdf`,mimeType:'application/pdf'})});
              await load();
            }catch(err){setError(err instanceof Error?err.message:'Não foi possível gerar o relatório.');}
            finally{setGeneratingReport(false);}
          }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#C87493] disabled:cursor-not-allowed disabled:opacity-50">
            <FileDown className="h-4 w-4" />{generatingReport?'Gerando e salvando...':'Gerar e salvar PDF'}
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-[#EFE4E9] bg-white p-4 space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-[#39333A]">Acervo de documentos</h2>
          <span className="text-xs text-[#89818A]">{filteredDocuments.length} de {documents.length} arquivo(s)</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar título, paciente, profissional..."
            className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm sm:col-span-1"
          />
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)} className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm">
            <option value="todos">Todas as categorias</option>
            <option value="documento_paciente">Documentos de pacientes</option>
            <option value="documento_profissional">Documentos profissionais</option>
            <option value="foto_atendimento">Fotos de atendimento</option>
            <option value="comunicado">Comunicados</option>
          </select>
          <select value={releaseFilter} onChange={(e) => setReleaseFilter(e.target.value as typeof releaseFilter)} className="w-full rounded-xl border border-[#EFE4E9] px-3 py-2.5 text-sm">
            <option value="todos">Internos e liberados</option>
            <option value="internos">Somente internos</option>
            <option value="familia">Liberados à família</option>
          </select>
        </div>
      </section>

      <div className="space-y-4">
        {loading ? (
          <div className="rounded-2xl border border-[#EFE4E9] bg-white p-8 text-sm text-[#89818A]">Carregando prontuário clínico...</div>
        ) : filteredDocuments.length === 0 ? (
          <div className="rounded-2xl border border-[#EFE4E9] bg-white p-10 text-center text-sm text-[#89818A]">
            Nenhum documento corresponde aos filtros selecionados.
          </div>
        ) : documentGroups.filter((group) => group.items.length > 0).map((group) => (
          <section key={group.key} className="overflow-hidden rounded-2xl border border-[#EFE4E9] bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-[#EFE4E9] bg-[#FDF8FA] px-5 py-3.5">
              <h3 className="text-sm font-semibold text-[#39333A]">{group.title}</h3>
              <span className="rounded-full bg-white px-2.5 py-1 text-[11px] text-[#89818A]">{group.items.length} arquivo(s)</span>
            </div>
            <div className="divide-y divide-[#EFE4E9]">
              {group.items.map((doc) => (
                <div key={doc.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#89818A]">
                      {doc.category === 'comunicado' ? <Megaphone className="w-3.5 h-3.5 text-[#D98BA7]" /> : <FileText className="w-3.5 h-3.5 text-[#D98BA7]" />}
                      <span className="font-medium text-[#39333A]">
                        {isGeneratedReport(doc) ? 'Relatório clínico da Gestão' : doc.category === 'comunicado' ? 'Comunicado oficial' : doc.category === 'foto_atendimento' ? 'Foto do atendimento' : doc.category === 'documento_profissional' ? 'Documento do profissional' : 'Documento do paciente'}
                      </span>
                      {doc.patient_name && <span>· Paciente: {doc.patient_name}</span>}
                      {doc.professional_name && <span>· Prof.: {doc.professional_name}</span>}
                    </div>
                    <div className="text-sm font-semibold text-[#39333A]">{doc.title}</div>
                    {doc.description && <p className="text-xs text-[#89818A] leading-relaxed">{doc.description}</p>}
                    {doc.category === 'documento_profissional' && doc.expiration_date && <p className={`text-[11px] font-medium ${new Date(`${doc.expiration_date}T23:59:59`) < new Date() ? 'text-[#B54747]' : 'text-[#89818A]'}`}>Validade: {new Date(`${doc.expiration_date}T12:00:00`).toLocaleDateString('pt-BR')} {new Date(`${doc.expiration_date}T23:59:59`) < new Date() ? '· Vencido' : ''}</p>}
                    <div className="text-[11px] text-[#89818A] tabular-nums">
                      Registrado por {doc.uploaded_by_name} em {formatDateTimeBr(doc.created_at)}{doc.file_name ? ` · ${doc.file_name}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {doc.file_name && <button type="button" onClick={() => openFile(doc)} className="rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3 py-1.5 text-xs font-medium text-[#39333A] cursor-pointer">Visualizar</button>}
                    <button type="button" onClick={() => handleToggleRelease(doc)} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer ${doc.released_to_family ? 'bg-[#DCEFE5] text-[#1F5B3F]' : 'border border-[#EFE4E9] bg-white text-[#89818A]'}`}>
                      {doc.released_to_family ? <><Eye className="w-3.5 h-3.5" />Liberado à família</> : <><EyeOff className="w-3.5 h-3.5" />Interno</>}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Upload / Announcement Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/40 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-[#39333A]">
                Novo documento ou comunicado
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[#89818A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpload} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Categoria</label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(
                      e.target.value as
                        | 'documento_paciente'
                        | 'documento_profissional'
                        | 'foto_atendimento'
                        | 'comunicado',
                    )
                  }
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                >
                  <option value="documento_paciente">Documento de paciente</option>
                  <option value="documento_profissional">Documento de profissional</option>
                  <option value="foto_atendimento">Fotografia autorizada do atendimento</option>
                  <option value="comunicado">Comunicado da empresa</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">Título *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                />
              </div>
              {(category === 'documento_paciente' || category === 'foto_atendimento') && (
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">Paciente</label>
                  <select
                    value={patientId}
                    onChange={(e) => setPatientId(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                  >
                    <option value="">Selecione...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {category === 'documento_profissional' && (
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Profissional
                  </label>
                  <select
                    value={professionalId}
                    onChange={(e) => setProfessionalId(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                  >
                    <option value="">Selecione...</option>
                    {professionals.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {category === 'documento_profissional' && (
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">Data de validade</label>
                  <input type="date" value={expirationDate} onChange={(e) => setExpirationDate(e.target.value)} className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm" />
                  <p className="mt-1 text-[11px] text-[#89818A]">Opcional. A Gestão receberá alertas no sininho até 30 dias antes do vencimento e após vencer.</p>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#39333A] mb-1">
                  Descrição / texto do comunicado
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-[#EFE4E9] px-3.5 py-2 text-sm"
                />
              </div>
              {category !== 'comunicado' && (
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1">
                    Arquivo (PDF, JPG, PNG ou WEBP até 3 MB) *
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-dashed border-[#D98BA7] bg-[#FDF8FA] px-4 py-3 text-xs text-[#39333A] cursor-pointer">
                    <Upload className="w-4 h-4 text-[#D98BA7]" />
                    <span>{file ? file.name : 'Selecionar arquivo do computador'}</span>
                    <input
                      type="file"
                      required
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="sr-only"
                    />
                  </label>
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-[#39333A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={releasedToFamily}
                  onChange={(e) => setReleasedToFamily(e.target.checked)}
                  className="accent-[#D98BA7] w-4 h-4"
                />
                <span>Liberar visualização para familiares autorizados</span>
              </label>
              <div className="flex justify-end gap-3 pt-3 border-t border-[#EFE4E9]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#EFE4E9] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  {saving ? 'Enviando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Authorized File Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39333A]/50 p-4">
          <div className="bg-white rounded-2xl border border-[#EFE4E9] w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EFE4E9] flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-[#39333A]">
                {previewTitle}
              </span>
              <div className="flex items-center gap-3">
                <a
                  href={previewUrl}
                  download={previewTitle}
                  className="text-xs font-medium text-[#D98BA7] hover:underline"
                >
                  Baixar arquivo
                </a>
                <button
                  type="button"
                  onClick={closePreview}
                  className="p-1 rounded-lg text-[#89818A] cursor-pointer"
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
                  className="w-full h-[70vh] rounded-xl bg-white border border-[#EFE4E9]"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
