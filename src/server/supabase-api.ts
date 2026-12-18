export type UserRole = "gestao" | "profissional" | "familiar";

export type ApiProfile = {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: "ativo" | "inativo";
  phone: string | null;
  professionalId?: string | null;
  professionalCategory?: "cuidador" | "tecnico_enfermagem" | null;
  familyMemberId?: string | null;
  familyStatus?: "ativo" | "suspenso" | null;
  photoUrl?: string | null;
  isPrimaryAdmin: boolean;
};

export function supabaseConfig() {
  const url = process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error("Supabase não está configurado no ambiente do servidor.");
  }
  return { url: url.replace(/\/$/, ""), anonKey, serviceKey };
}

export async function createPhotoSignedUrl(path: string): Promise<string | null> {
  const { url, serviceKey } = supabaseConfig();
  const response = await fetch(`${url}/storage/v1/object/sign/sl-acolher-avatars/${path.split('/').map(encodeURIComponent).join('/')}`, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  if (!response.ok) return null;
  const data = await response.json() as { signedURL?: string; signedUrl?: string };
  const signed = data.signedURL ?? data.signedUrl;
  return signed ? (signed.startsWith("http") ? signed : `${url}/storage/v1${signed}`) : null;
}

export async function adminRest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url, serviceKey } = supabaseConfig();
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Supabase Data API error (${response.status}): ${body.slice(0, 500)}`);
  }
  return (body ? JSON.parse(body) : null) as T;
}

export async function loadApiProfile(profileId: string): Promise<ApiProfile | null> {
  const rows = await adminRest<Array<{
    id: string;
    email: string;
    full_name: string;
    role: UserRole;
    status: "ativo" | "inativo";
    phone: string | null;
    photo_path: string | null;
    is_primary_admin: boolean;
  }>>(
    `profiles?select=id,email,full_name,role,status,phone,photo_path,is_primary_admin&id=eq.${encodeURIComponent(profileId)}&limit=1`,
  );
  const row = rows[0];
  if (!row || row.status !== "ativo") return null;

  const profile: ApiProfile = {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    status: row.status,
    phone: row.phone,
    photoUrl: row.photo_path ? await createPhotoSignedUrl(row.photo_path) : null,
    isPrimaryAdmin: row.is_primary_admin === true,
  };

  if (row.role === "profissional") {
    const professionals = await adminRest<Array<{
      id: string;
      category: "cuidador" | "tecnico_enfermagem";
      status: string;
    }>>(
      `professionals?select=id,category,status&profile_id=eq.${encodeURIComponent(profileId)}&limit=1`,
    );
    const professional = professionals[0];
    if (!professional || professional.status !== "ativo") return null;
    profile.professionalId = professional.id;
    profile.professionalCategory = professional.category;
  }

  if (row.role === "familiar") {
    const families = await adminRest<Array<{ id: string; status: "ativo" | "suspenso" }>>(
      `family_members?select=id,status&profile_id=eq.${encodeURIComponent(profileId)}&limit=1`,
    );
    const family = families[0];
    if (!family || family.status !== "ativo") return null;
    profile.familyMemberId = family.id;
    profile.familyStatus = family.status;
  }

  return profile;
}

export async function signInWithPassword(email: string, password: string) {
  const { url, anonKey } = supabaseConfig();
  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json() as {
    access_token?: string;
    refresh_token?: string;
    user?: { id?: string };
    msg?: string;
    message?: string;
  };
  if (!response.ok || !data.access_token || !data.refresh_token || !data.user?.id) {
    throw new Error("E-mail ou senha incorretos.");
  }
  return { token: data.access_token, refreshToken: data.refresh_token, userId: data.user.id };
}

export async function createAuthUser(input: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  emailConfirmed?: boolean;
  initialStatus?: "ativo" | "inativo";
}) {
  const { url, serviceKey } = supabaseConfig();
  const response = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: input.email,
      password: input.password,
      email_confirm: input.emailConfirmed ?? true,
      user_metadata: { full_name: input.fullName, phone: input.phone ?? null },
      app_metadata: { role: input.role },
    }),
  });
  const data = await response.json() as {
    id?: string;
    msg?: string;
    message?: string;
  };
  if (!response.ok || !data.id) {
    throw new Error(data.msg || data.message || "Não foi possível criar a conta.");
  }

  // O trigger de auth.users pode executar antes de app_metadata.role estar
  // disponível. O servidor confirma o papel no perfil público após criar a conta.
  const profiles = await adminRest<Array<{ id: string; role: UserRole; status: "ativo" | "inativo" }>>(
    `profiles?id=eq.${encodeURIComponent(data.id)}&select=id,role,status`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ role: input.role, ...(input.initialStatus ? { status: input.initialStatus } : {}), updated_at: new Date().toISOString() }),
    },
  );
  if (!profiles[0] || profiles[0].role !== input.role || (input.initialStatus && profiles[0].status !== input.initialStatus)) {
    throw new Error("A conta foi criada, mas o perfil não recebeu o tipo de acesso correto. A Gestão deve verificar o cadastro antes do primeiro login.");
  }

  return data.id;
}

export async function getAuthenticatedProfile(
  authorization: string | undefined,
): Promise<ApiProfile | null> {
  if (!authorization?.startsWith("Bearer ")) return null;
  const { url, anonKey } = supabaseConfig();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!response.ok) return null;
  const user = await response.json() as { id?: string };
  if (!user.id) return null;
  return loadApiProfile(user.id);
}
