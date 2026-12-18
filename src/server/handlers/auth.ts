import bootstrapAdmin from "../api/auth/bootstrap-admin.ts";
import registerAdmin from "../api/auth/register-admin.ts";
import changePassword from "../api/auth/change-password.ts";
import forgotPassword from "../api/auth/forgot-password.ts";
import login from "../api/auth/login.ts";
import me from "../api/auth/me.ts";
import refresh from "../api/auth/refresh.ts";
import resetPassword from "../api/auth/reset-password.ts";
import status from "../api/auth/status.ts";
import adminRequests from "../api/auth/admin-requests.ts";

type ApiResponse = {
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): void;
};
type ApiRequest = {
  method?: string;
  body?: unknown;
  headers: { authorization?: string };
  query?: { path?: string | string[]; [key: string]: unknown };
  url?: string;
};
type Handler = (request: ApiRequest, response: ApiResponse) => Promise<void> | void;

const handlers: Record<string, Handler> = {
  "bootstrap-admin": bootstrapAdmin as Handler,
  "change-password": changePassword as Handler,
  "forgot-password": forgotPassword as Handler,
  login: login as Handler,
  me: me as Handler,
  refresh: refresh as Handler,
  "reset-password": resetPassword as Handler,
  "register-admin": registerAdmin as Handler,
  status: status as Handler,
  "admin-requests": adminRequests as Handler,
};

export default async function handler(request: ApiRequest, response: ApiResponse): Promise<void> {
  const rawPath = request.query?.path;
  let key = Array.isArray(rawPath) ? rawPath.join("/") : String(rawPath ?? "");
  if (!key && request.url) {
    const pathname = new URL(request.url, "https://s-l-acolher.vercel.app").pathname;
    key = decodeURIComponent(pathname.split("/").filter(Boolean).pop() ?? "");
  }
  const selected = handlers[key];
  if (!selected) {
    response.status(404).json({ error: "Rota de autenticação não encontrada.", routeKey: key });
    return;
  }
  await selected(request, response);
}
