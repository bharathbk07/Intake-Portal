import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { isDemoMode } from '../backend/auth/authService.mjs';
import { DIST_DIR } from './config/constants.mjs';
import { callPythonDb } from './db/pythonBridge.mjs';
import { jsonErrorHandler } from './middleware/errorHandler.mjs';
import { createAppRateLimiters } from './middleware/rateLimit.mjs';
import { registerRoutes } from './routes/index.mjs';

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Tightly bounded payload limit on unauthenticated public intake endpoints
  app.use('/api/public/intake', express.json({ limit: '128kb' }));
  app.use(express.json({ limit: '1mb' }));

  // Handle oversized/malformed JSON bodies cleanly without stack traces
  app.use(jsonErrorHandler);

  // Initialize SQLite schema and safe reversible migrations on boot
  try {
    await callPythonDb('get_state', { demoMode: isDemoMode() });
  } catch (err) {
    console.error('Failed to initialize SQLite via Python service:', err?.message || err);
  }

  registerRoutes(app, createAppRateLimiters());

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR);
  if (isProd) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  return app;
}
