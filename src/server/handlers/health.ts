type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};

export default function handler(
  _request: { method?: string },
  response: ApiResponse,
): void {
  const configured = Boolean(
    process.env.VITE_SUPABASE_URL &&
      process.env.VITE_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );

  response.status(200).json({
    status: "ok",
    service: "sl-acolher",
    runtime: "vercel-function",
    supabaseConfigured: configured,
  });
}
