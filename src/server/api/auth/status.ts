type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

async function hasMatchingRow(
  baseUrl: string,
  serviceKey: string,
  table: string,
  filter: string,
): Promise<boolean> {
  const url = new URL(`/rest/v1/${table}`, baseUrl);
  url.searchParams.set("select", "id");
  url.searchParams.set(filter, "eq.true");
  url.searchParams.set("limit", "1");

  const response = await fetch(url, {
    method: "GET",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Supabase query failed for ${table}: ${response.status}`);
  }

  const rows = (await response.json()) as unknown[];
  return rows.length > 0;
}

export default async function handler(
  request: { method?: string },
  response: ApiResponse,
): Promise<void> {
  if (request.method !== "GET") {
    response.status(405).json({ error: "Método não permitido." });
    return;
  }

  const baseUrl = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!baseUrl || !serviceKey) {
    response.status(503).json({
      error: "A conexão segura com o Supabase não está configurada.",
      supabaseConfigured: false,
    });
    return;
  }

  try {
    const [hasAdmin, hasDemoData] = await Promise.all([
      (async () => {
        const url = new URL("/rest/v1/profiles", baseUrl);
        url.searchParams.set("select", "id");
        url.searchParams.set("role", "eq.gestao");
        url.searchParams.set("limit", "1");
        const result = await fetch(url, {
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            Accept: "application/json",
          },
        });
        if (!result.ok) throw new Error(`Supabase profiles query failed: ${result.status}`);
        return ((await result.json()) as unknown[]).length > 0;
      })(),
      hasMatchingRow(baseUrl, serviceKey, "patients", "is_demo"),
    ]);

    response.status(200).json({
      hasAdmin,
      hasDemoData,
      supabaseConfigured: true,
    });
  } catch (error) {
    console.error("S&L Acolher auth status error:", error);
    response.status(502).json({
      error: "Não foi possível consultar o estado de autenticação.",
      supabaseConfigured: true,
    });
  }
}
