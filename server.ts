import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import 'dotenv/config';

import apiFallback from './api/[...path].ts';
import authApi from './api/auth/[...path].ts';
import patientsApi from './api/patients.ts';
import patientByIdApi from './api/patients/[id].ts';
import professionalsApi from './api/professionals.ts';
import attendanceApi from './api/attendance/[action].ts';
import shiftsByIdApi from './api/shifts/[id].ts';
import familyStatusApi from './api/family-members/[id]/status.ts';
import careRecordReleaseApi from './api/care-records/[id]/release.ts';
import vitalReleaseApi from './api/vital-signs/[id]/release.ts';
import dashboardApi from './api/dashboard/gestao.ts';
import healthApi from './api/health.ts';

type ServerlessHandler = (request: any, response: any) => Promise<void> | void;

function dispatch(handler: ServerlessHandler, extraQuery: Record<string, unknown> = {}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const pathParts = req.path.split('/').filter(Boolean);
    const request = {
      method: req.method,
      body: req.body,
      headers: req.headers,
      query: { ...req.query, path: (extraQuery.path as string[] | undefined) ?? pathParts, ...extraQuery },
      url: req.originalUrl,
    };
    Promise.resolve(handler(request, res)).catch(next);
  };
}

function createSupabaseApiRouter() {
  const router = express.Router();

  router.use((req, res, next) => {
    const parts = req.path.split('/').filter(Boolean);
    const [resource, second, third] = parts;

    if (resource === 'auth') {
      return dispatch(authApi, { path: parts.slice(1) })(req, res, next);
    }
    if (resource === 'health' && parts.length === 1) {
      return dispatch(healthApi)(req, res, next);
    }
    if (resource === 'patients' && parts.length === 1) {
      return dispatch(patientsApi)(req, res, next);
    }
    if (resource === 'patients' && parts.length === 2) {
      return dispatch(patientByIdApi, { id: second })(req, res, next);
    }
    if (resource === 'professionals' && parts.length === 1) {
      return dispatch(professionalsApi)(req, res, next);
    }
    if (resource === 'attendance' && parts.length === 2) {
      return dispatch(attendanceApi, { action: second })(req, res, next);
    }
    if (resource === 'shifts' && parts.length === 2) {
      return dispatch(shiftsByIdApi, { id: second })(req, res, next);
    }
    if (resource === 'family-members' && parts.length === 3 && third === 'status') {
      return dispatch(familyStatusApi, { id: second })(req, res, next);
    }
    if (resource === 'care-records' && parts.length === 3 && third === 'release') {
      return dispatch(careRecordReleaseApi, { id: second })(req, res, next);
    }
    if (resource === 'vital-signs' && parts.length === 3 && third === 'release') {
      return dispatch(vitalReleaseApi, { id: second })(req, res, next);
    }
    if (resource === 'dashboard' && second === 'gestao') {
      return dispatch(dashboardApi)(req, res, next);
    }

    return dispatch(apiFallback)(req, res, next);
  });

  return router;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT ?? 3000);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', createSupabaseApiRouter());

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('S&L Acolher API error:', error);
    if (!res.headersSent) res.status(502).json({ error: 'Falha ao acessar o Supabase.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`S&L Acolher server running on http://0.0.0.0:${PORT} (Supabase API)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
