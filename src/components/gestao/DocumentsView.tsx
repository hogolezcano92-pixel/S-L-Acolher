import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, FileText, Megaphone, Plus, Upload, X } from 'lucide-react';
import {
  apiFetch,
  fetchAuthorizedFileBlobUrl,
  formatDateTimeBr,
} from '../../lib/api.ts';
import type { DocumentItem, Patient, Professional } from '../../types.ts';

export const DocumentsView: React.FC = () => {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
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
  const [releasedToFamily, setReleasedToFamily] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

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
          releasedToFamily,
          fileBase64,
          fileName: file?.name ?? null,
          mimeType: file?.type ?? null,
        }),
      });
      setModalOpen(false);
      setTitle('');
      setDescription('');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#39333A]">
            Documentos e Comunicados
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Armazenamento protegido de anexos de pacientes, documentos profissionais, fotos autorizadas e comunicados oficiais.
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

      <div className="bg-white rounded-2xl border border-[#EFE4E9] divide-y divide-[#EFE4E9]">
        {loading ? (
          <div className="p-8 text-sm text-[#89818A]">Carregando acervo...</div>
        ) : documents.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#89818A]">
            Nenhum documento ou comunicado publicado até o momento.
          </div>
        ) : (
          documents.map((doc) => (
            <div key={doc.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#89818A]">
                  {doc.category === 'comunicado' ? (
                    <Megaphone className="w-3.5 h-3.5 text-[#D98BA7]" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-[#D98BA7]" />
                  )}
                  <span className="font-medium text-[#39333A]">
                    {doc.category === 'comunicado'
                      ? 'Comunicado oficial'
                      : doc.category === 'foto_atendimento'
                        ? 'Foto do atendimento'
                        : doc.category === 'documento_profissional'
                          ? 'Documento do profissional'
                          : 'Documento do paciente'}
                  </span>
                  {doc.patient_name && <span>· Paciente: {doc.patient_name}</span>}
                  {doc.professional_name && <span>· Prof.: {doc.professional_name}</span>}
                </div>
                <div className="text-sm font-semibold text-[#39333A]">{doc.title}</div>
                {doc.description && (
                  <p className="text-xs text-[#89818A] leading-relaxed">{doc.description}</p>
                )}
                <div className="text-[11px] text-[#89818A] tabular-nums">
                  Enviado por {doc.uploaded_by_name} em {formatDateTimeBr(doc.created_at)}
                  {doc.file_name ? ` · ${doc.file_name}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {doc.file_name && (
                  <button
                    type="button"
                    onClick={() => openFile(doc)}
                    className="rounded-xl border border-[#EFE4E9] bg-white hover:bg-[#FDF8FA] px-3 py-1.5 text-xs font-medium text-[#39333A] cursor-pointer"
                  >
                    Visualizar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleRelease(doc)}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    doc.released_to_family
                      ? 'bg-[#DCEFE5] text-[#1F5B3F]'
                      : 'border border-[#EFE4E9] bg-white text-[#89818A]'
                  }`}
                >
                  {doc.released_to_family ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      Liberado à família
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      Interno
                    </>
                  )}
                </button>
              </div>
            </div>
          ))
        )}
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
                    Arquivo (PDF, JPG, PNG, WEBP até 8MB) *
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-dashed border-[#D98BA7] bg-[#FDF8FA] px-4 py-3 text-xs text-[#39333A] cursor-pointer">
                    <Upload className="w-4 h-4 text-[#D98BA7]" />
                    <span>{file ? file.name : 'Selecionar arquivo do computador'}</span>
                    <input
                      type="file"
                      required
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.txt"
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
