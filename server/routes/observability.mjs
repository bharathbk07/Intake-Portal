/**
 * Veritas Architecture 3.0 — Kubernetes/OpenShift-ready Health Probes & Prometheus Metrics.
 * - /health/live    : process liveness (never blocks on external connectors)
 * - /health/startup : startup initialization completion
 * - /health/ready   : readiness check verifying local persistence connectivity
 * - /metrics        : low-cardinality Prometheus RED metrics (optional bearer token protection)
 */
import crypto from 'node:crypto';
import { Router } from 'express';
import { sendProblem } from '../../packages/api-contracts/problemDetails.mjs';
import { metricsRegistry } from '../../packages/telemetry/index.mjs';
import { callPythonDb } from '../db/pythonBridge.mjs';

let startupComplete = false;
let lastDbReadyAt = 0;

export function markStartupComplete() {
  startupComplete = true;
}

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createObservabilityRouter() {
  const router = Router();

  router.get('/health/live', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'alive',
      service: process.env.VERITAS_SERVICE_NAME || 'veritas-core',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/health/startup', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!startupComplete) {
      res.status(503).json({ status: 'starting', timestamp: new Date().toISOString() });
      return;
    }
    res.json({ status: 'started', timestamp: new Date().toISOString() });
  });

  router.get('/health/ready', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!startupComplete) {
      res.status(503).json({ status: 'not_ready', reason: 'startup_incomplete' });
      return;
    }
    try {
      // Cache healthy DB ping briefly (2s) so rapid probe bursts do not spawn excessive Python processes
      const now = Date.now();
      if (now - lastDbReadyAt > 2000) {
        await callPythonDb('get_public_intake_config', {}, { timeoutMs: 4000 });
        lastDbReadyAt = now;
      }
      res.json({
        status: 'ready',
        checks: { persistence: 'ok' },
        timestamp: new Date().toISOString(),
      });
    } catch {
      sendProblem(req, res, {
        status: 503,
        title: 'Service Not Ready',
        detail: 'Persistence check failed.',
      });
    }
  });

  router.get('/metrics', (req, res) => {
    const requiredToken = process.env.VERITAS_METRICS_TOKEN;
    if (requiredToken) {
      const auth = String(req.headers.authorization || '');
      const provided = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!timingSafeMatch(provided, requiredToken)) {
        sendProblem(req, res, {
          status: 401,
          title: 'Unauthorized',
          detail: 'Valid metrics scrape token is required.',
        });
        return;
      }
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(metricsRegistry.toPrometheusText());
  });

  return router;
}
