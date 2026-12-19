import 'dotenv/config';
import express from 'express';
import { initializeDatabase } from './db.ts';
import { createApiRouter } from './routes.ts';

let dbInitialized = false;

export function createExpressApp() {
  if (!dbInitialized) {
    initializeDatabase();
    dbInitialized = true;
  }

  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers protecting against MIME sniffing, clickjacking, and referrer leaks
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=()');
    next();
  });

  // Health check endpoint for Cloud Run & Vercel readiness/liveness probes
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Mount real backend API routes
  app.use('/api', createApiRouter());
  return app;
}
