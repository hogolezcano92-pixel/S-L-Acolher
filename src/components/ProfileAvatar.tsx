import React, { useRef, useState } from 'react';
import { Camera, UserRound } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

type AvatarEntity = 'patient' | 'professional' | 'family' | 'profile';
interface ProfileAvatarProps {
  entityType: AvatarEntity;
  entityId: string;
  name: string;
  photoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  onUploaded?: (url: string | null) => void;
  readOnly?: boolean;
  onFileSelected?: (file: File | null) => void;
}


export async function uploadProfilePhoto(entityType: AvatarEntity, entityId: string, file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use uma imagem JPG, PNG ou WebP.');
  if (file.size > 3 * 1024 * 1024) throw new Error('A imagem deve ter até 3 MB.');
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });
  const result = await apiFetch<{ photoUrl: string }>('/api/profile-photo', {
    method: 'POST',
    body: JSON.stringify({ entityType, entityId, fileName: file.name, mimeType: file.type, fileBase64: base64 }),
  });
  return result.photoUrl;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  entityType, entityId, name, photoUrl, size = 'md', onUploaded, readOnly = false, onFileSelected,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(photoUrl ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dimensions = size === 'lg' ? 'w-20 h-20' : size === 'sm' ? 'w-10 h-10' : 'w-14 h-14';

  const handleFile = async (file?: File) => {
    if (!file) return;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Use uma imagem JPG, PNG ou WebP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError('A imagem deve ter até 3 MB.');
      return;
    }
    if (!entityId) {
      setPreview(URL.createObjectURL(file));
      onFileSelected?.(file);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setSaving(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
        reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
        reader.readAsDataURL(file);
      });
      const result = await apiFetch<{ photoUrl: string }>('/api/profile-photo', {
        method: 'POST',
        body: JSON.stringify({ entityType, entityId, fileName: file.name, mimeType: file.type, fileBase64: base64 }),
      });
      setPreview(result.photoUrl);
      onUploaded?.(result.photoUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar a foto.');
    } finally {
      setSaving(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="relative inline-flex shrink-0 flex-col items-center gap-1">
      <button type="button" onClick={() => !readOnly && inputRef.current?.click()} disabled={saving || readOnly}
        aria-label={`Alterar foto de ${name}`}
        className={`group relative ${dimensions} overflow-hidden rounded-full border-2 border-[#F1DCE5] bg-gradient-to-br from-[#FCEEF3] to-[#F5DCE6] shadow-sm`}>
        {preview ? <img src={preview} alt={`Foto de ${name}`} className="w-full h-full object-cover" />
          : <UserRound className="w-1/2 h-1/2 text-[#A64D78] mx-auto" />}
        {!readOnly && <span className="absolute inset-0 flex items-center justify-center bg-[#57243F]/0 text-white transition group-hover:bg-[#57243F]/35">
          <Camera className="w-4 h-4 opacity-0 group-hover:opacity-100" />
        </span>}
        {saving && <span className="absolute inset-0 bg-white/75 flex items-center justify-center text-[9px] font-semibold text-[#A64D78]">...</span>}
      </button>
      {!readOnly && <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])} />}
      {error && <span className="max-w-[130px] text-center text-[10px] text-[#8C2D41]">{error}</span>}
    </div>
  );
};
