import express, { type Request, type Response, type NextFunction } from "express";
import apiFallback from "./handlers/catchall.ts";
import authApi from "./handlers/auth.ts";
import patientsApi from "./handlers/patients.ts";
import patientByIdApi from "./handlers/patient-by-id.ts";
import professionalsApi from "./handlers/professionals.ts";
import dashboardApi from "./handlers/dashboard.ts";
import healthApi from "./handlers/health.ts";

type ServerlessHandler = (request: any, response: any) => Promise<void> | void;

function dispatch(handler: ServerlessHandler, parts: string[], extraQuery: Record<string, unknown> = {}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const request = {
      method: req.method,
      body: req.body,
      headers: req.headers,
      query: { ...req.query, path: parts, ...extraQuery },
      url: req.originalUrl,
    };
    Promise.resolve(handler(request, res)).catch(next);
  };
}

function createSupabaseApiRouter() {
  const router = express.Router();

  router.use((req, res, next) => {
    // On Vercel, all /api/* requests are rewritten to one function with
    // the original API path in ?path=. Locally, use the actual request path.
    const rawPath = req.query.path;
    const routePath = typeof rawPath === "string" && rawPath ? rawPath : req.path;
    const parts = routePath.split("/").filter(Boolean);
    const [resource, second] = parts;

    if (resource === "auth") return dispatch(authApi, parts, { path: parts.slice(1) })(req, res, next);
    if (resource === "health" && parts.length === 1) return dispatch(healthApi, parts)(req, res, next);
    if (resource === "patients" && parts.length === 1) return dispatch(patientsApi, parts)(req, res, next);
    if (resource === "patients" && parts.length === 2) return dispatch(patientByIdApi, parts, { id: second })(req, res, next);
    if (resource === "professionals" && parts.length === 1) return dispatch(professionalsApi, parts)(req, res, next);
    if (resource === "dashboard" && second === "gestao") return dispatch(dashboardApi, parts)(req, res, next);

    return dispatch(apiFallback, parts)(req, res, next);
  });

  return router;
}

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "5mb" }));
app.use("/api", createSupabaseApiRouter());
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error("S&L Acolher API error:", error);
  if (!res.headersSent) res.status(502).json({ error: "Falha ao acessar o Supabase." });
});

export default app;
