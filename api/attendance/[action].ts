import dispatch from "../[...path].ts";
type Req = { method?: string; body?: unknown; headers?: { authorization?: string }; query?: Record<string, unknown> };
type Res = { status(code: number): Res; json(body: unknown): void };
export default async function handler(req: Req, res: Res) {
  const action = String(req.query?.action ?? "");
  if (!["check-in", "check-out"].includes(action)) return res.status(404).json({ error: "Ação de frequência não encontrada." });
  return dispatch({ method:req.method, body:req.body, headers:req.headers ?? {}, query:{path:["attendance",action]} }, res);
}