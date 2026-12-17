import dispatch from "../../[...path].ts";
type Req = { method?: string; body?: unknown; headers?: { authorization?: string }; query?: Record<string, unknown> };
type Res = { status(code: number): Res; json(body: unknown): void };
export default async function handler(req: Req, res: Res) {
  const id = String(req.query?.id ?? "");
  if (!id) return res.status(400).json({ error: "Identificador do documento ausente." });
  return dispatch({ method: req.method, body: req.body, headers: req.headers ?? {}, query: { path: ["documents", id, "release"] } }, res);
}
