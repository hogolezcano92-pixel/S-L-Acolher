import dispatch from "../[...path].ts";
type Req = { method?: string; body?: unknown; headers: { authorization?: string }; query?: Record<string, unknown> };
type Res = { status(code: number): Res; json(body: unknown): void };
export default async function handler(req: Req, res: Res) {
  const raw = req.query?.path;
  const path = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [];
  if (path.length !== 2 || path[1] !== "read") return res.status(404).json({ error: "Rota de notificação não encontrada." });
  return dispatch({ ...req, query: { path: ["notifications", ...path] } }, res);
}