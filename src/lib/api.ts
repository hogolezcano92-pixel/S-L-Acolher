// The short-lived access token stays in memory. The rotating refresh token is
// persisted so an installed PWA/browser can restore the same authenticated session.
const REFRESH_TOKEN_STORAGE_KEY = 'sl_acolher_refresh_token_v1';
let sessionToken: string | null = null;
let sessionRefreshToken: string | null = null;

export function setSessionToken(token: string | null, refreshToken?: string | null): void {
  sessionToken = token;
  if (token === null) {
    sessionRefreshToken = null;
    try { window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY); } catch { /* Storage may be unavailable. */ }
  } else if (refreshToken !== undefined) {
    sessionRefreshToken = refreshToken;
    try { window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken); } catch { /* Keep this session in memory. */ }
  }
}

export function getSessionToken(): string | null {
  return sessionToken;
}

async function refreshSession(): Promise<boolean> {
  if (!sessionRefreshToken) return false;
  try {
    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: sessionRefreshToken }),
    });
    if (!res.ok) {
      if (res.status === 400 || res.status === 401 || res.status === 403) setSessionToken(null);
      return false;
    }
    const data = (await res.json()) as { token?: string; refreshToken?: string };
    if (!data.token || !data.refreshToken) {
      setSessionToken(null);
      return false;
    }
    setSessionToken(data.token, data.refreshToken);
    return true;
  } catch {
    return false;
  }
}

export async function restoreAuthProfile(): Promise<import('../types.ts').AuthProfile | null> {
  try {
    const storedRefreshToken = window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    if (!storedRefreshToken) return null;
    // Restore the refresh credential before attempting a token rotation.
    sessionRefreshToken = storedRefreshToken;
    const restored = await refreshSession();
    if (!restored) return null;
    const result = await apiFetch<{ profile: import('../types.ts').AuthProfile }>('/api/auth/me');
    return result.profile ?? null;
  } catch {
    // Keep a still-valid refresh credential on transient network errors.
    return null;
  }
}

function authHeaders(options: RequestInit): Headers {
  const headers = new Headers(options.headers);
  if (sessionToken) headers.set("Authorization", `Bearer ${sessionToken}`);
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let res = await fetch(path, { ...options, headers: authHeaders(options) });
  if (res.status === 401 && sessionRefreshToken && (await refreshSession())) {
    res = await fetch(path, { ...options, headers: authHeaders(options) });
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data["error"] === "string"
        ? data["error"]
        : `Erro na requisição (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function fetchAuthorizedFileBlobUrl(docId: string): Promise<string> {
  const request = () => {
    const headers = new Headers();
    if (sessionToken) headers.set("Authorization", `Bearer ${sessionToken}`);
    return fetch(`/api/documents?action=file&id=${encodeURIComponent(docId)}`, { headers });
  };
  let res = await request();
  if (res.status === 401 && sessionRefreshToken && (await refreshSession())) {
    res = await request();
  }
  if (!res.ok) {
    throw new Error("Não foi possível abrir o arquivo autorizado.");
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function formatDateTimeBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR');
}

export function formatTimeBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function shiftStatusLabel(status: string): string {
  const map: Record<string, string> = {
    agendado: 'Agendado',
    em_andamento: 'Em andamento',
    concluido: 'Concluído',
    descoberto: 'Sem cobertura',
    falta: 'Falta registrada',
    substituido: 'Substituído',
    cancelado: 'Cancelado',
  };
  return map[status] ?? status;
}

export function categoryLabel(cat: string | null | undefined): string {
  if (cat === 'tecnico_enfermagem') return 'Técnico(a) de Enfermagem';
  if (cat === 'cuidador') return 'Cuidador(a)';
  return 'Profissional';
}

export function recordTypeLabel(type: string): string {
  const map: Record<string, string> = {
    evolucao: 'Evolução do atendimento',
    alimentacao_hidratacao: 'Alimentação e hidratação',
    eliminacoes: 'Eliminações',
    enfermagem: 'Procedimento de enfermagem',
    retificacao: 'Retificação / Adendo',
  };
  return map[type] ?? type;
}
