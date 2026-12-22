import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { isDemoMode } from '../backend/auth/authService.mjs';
import { startBackgroundWorker } from '../backend/intelligence/pipelineWorker.mjs';
import {
  securityHeadersMiddleware,
  stripUntrustedIdentityHeaders,
} from '../packages/security-utilities/index.mjs';
import { logStructured, telemetryMiddleware } from '../packages/telemetry/index.mjs';
import { DIST_DIR } from './config/constants.mjs';
import { callPythonDb } from './db/pythonBridge.mjs';
import { jsonErrorHandler } from './middleware/errorHandler.mjs';
import { createAppRateLimiters } from './middleware/rateLimit.mjs';
import { registerRoutes } from './routes/index.mjs';
import { createObservabilityRouter, markStartupComplete } from './routes/observability.mjs';

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Zero Trust boundary: strip client-supplied identity headers & set security headers
  app.use(stripUntrustedIdentityHeaders);
  app.use(securityHeadersMiddleware);

  // Distributed observability: W3C traceparent, X-Correlation-Id, RED metrics, structured logs
  app.use(telemetryMiddleware);

  // Tightly bounded payload limit on unauthenticated public intake endpoints (legacy + v1 BFF)
  app.use('/api/public/intake', express.json({ limit: '128kb' }));
  app.use('/api/public/v1/intake', express.json({ limit: '128kb' }));
  app.use(express.json({ limit: '1mb' }));

  // Handle oversized/malformed JSON bodies cleanly using RFC 9457 Problem Details
  app.use(jsonErrorHandler);

  // Kubernetes/OpenShift-ready probes & Prometheus metrics
  app.use(createObservabilityRouter());

  // Initialize SQLite schema and safe reversible migrations on boot
  try {
    await callPythonDb('get_state', { demoMode: isDemoMode() });
  } catch (err) {
    logStructured('error', 'sqlite_init_failed', { error: err?.message || String(err) });
  }

  registerRoutes(app, createAppRateLimiters());
  startBackgroundWorker(callPythonDb);
  markStartupComplete();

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
