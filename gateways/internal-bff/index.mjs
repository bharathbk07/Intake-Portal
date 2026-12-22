/**
 * Veritas Architecture 3.0 — Internal Operations BFF (/api/internal/v1).
 *
 * Security boundary:
 * - Every route requires a verified server-side session (`requireAuth`).
 * - Never trusts client-supplied identity/role headers (stripped upstream).
 * - Aggregates read models without exposing secrets or bypassing domain RBAC.
 */
import { Router } from 'express';
import { isDemoMode, isSourceAuthorizationConfigured } from '../../backend/auth/authService.mjs';
import { getEmbeddingProviderStatus } from '../../backend/intelligence/hybridSearch.mjs';
import { getCircuitSnapshot } from '../../backend/intelligence/sourceConnector.mjs';
import { getProductionAdaptersStatus } from '../../backend/intelligence/storageAdapters.mjs';
import { sendProblem } from '../../packages/api-contracts/problemDetails.mjs';
import { metricsRegistry } from '../../packages/telemetry/index.mjs';
import { callPythonDb, stateScope } from '../../server/db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../../server/middleware/auth.mjs';

export function createInternalBffRouter() {
  const router = Router();

  // Deny by default: all internal BFF routes require verified authentication
  router.use(requireAuth);

  /**
   * Role-scoped summary aggregation for authenticated workspaces.
   * Avoids shipping full unbounded datasets when clients only need counts & triage posture.
   */
  router.get('/workspace/summary', async (req, res) => {
    try {
      const scope = stateScope(req.authUser);
      const stateRes = await callPythonDb('get_state', scope);
      const requests = Array.isArray(stateRes.data?.requests) ? stateRes.data.requests : [];
      const tracks = Array.isArray(stateRes.data?.tracks) ? stateRes.data.tracks : [];

      const byStatus = {};
      const byTrack = {};
      const byPriority = {};
      for (const r of requests) {
        byStatus[r.status] = (byStatus[r.status] || 0) + 1;
        byTrack[r.category] = (byTrack[r.category] || 0) + 1;
        byPriority[r.priority] = (byPriority[r.priority] || 0) + 1;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Veritas-Boundary', 'internal-bff-v1');
      res.json({
        contractVersion: 'v1',
        role: req.authUser.role,
        demoMode: isDemoMode(),
        counts: {
          totalRequests: requests.length,
          activeTracks: tracks.filter((t) => t.enabled !== false).length,
          questionsConfigured: (stateRes.data?.questions || []).length,
        },
        breakdown: { byStatus, byTrack, byPriority },
        generatedAt: new Date().toISOString(),
      });
    } catch {
      sendProblem(req, res, {
        status: 500,
        detail: 'Unable to aggregate workspace summary.',
      });
    }
  });

  /**
   * Aggregated Application Intelligence & adapter readiness view.
   * Restricted to internal operational roles (admin, reviewer, team_member).
   */
  router.get(
    '/intelligence/overview',
    requireRole('admin', 'reviewer', 'team_member'),
    async (req, res) => {
      try {
        const [appsRes, jobsRes] = await Promise.all([
          callPythonDb('intel_list_applications', {
            demoMode: isDemoMode(),
            viewerRole: req.authUser.role,
            viewerId: req.authUser.id,
            search: '',
          }),
          callPythonDb('intel_list_jobs', { limit: 25 }),
        ]);
        const apps = appsRes.data || [];
        const jobs = jobsRes.data || [];
        const jobCounts = {};
        for (const j of jobs) {
          jobCounts[j.status] = (jobCounts[j.status] || 0) + 1;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Veritas-Boundary', 'internal-bff-v1');
        res.json({
          contractVersion: 'v1',
          applicationCount: apps.length,
          recentJobsCount: jobs.length,
          jobStatusBreakdown: jobCounts,
          sourceAuthorizationConfigured: isSourceAuthorizationConfigured(),
          embeddings: getEmbeddingProviderStatus(),
          storageAdapters: getProductionAdaptersStatus(),
          circuits: getCircuitSnapshot(),
          generatedAt: new Date().toISOString(),
        });
      } catch {
        sendProblem(req, res, {
          status: 500,
          detail: 'Unable to load intelligence overview.',
        });
      }
    },
  );

  /**
   * Runtime service-boundary descriptor for operators (admin/reviewer only).
   * Strictly exposes logical topology & counters — never env values, tokens, or paths.
   */
  router.get('/architecture/topology', requireRole('admin', 'reviewer'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Veritas-Boundary', 'internal-bff-v1');
    res.json({
      contractVersion: 'v1',
      architectureGeneration: '3.0-strangler-foundation',
      deploymentMode: 'modular-monolith-with-bff-boundaries',
      activeBoundaries: [
        { name: 'public-intake-bff', prefix: '/api/public/v1', auth: 'public-rate-limited' },
        { name: 'internal-ops-bff', prefix: '/api/internal/v1', auth: 'session-bearer-rbac' },
        { name: 'legacy-api-compat', prefix: '/api', auth: 'mixed-preserved' },
        { name: 'observability-probes', prefix: '/health/*', auth: 'probe-safe' },
      ],
      persistence: {
        activeEngine: 'sqlite-wal-via-python-bridge',
        targetEngine: 'postgresql-pgvector-domain-schemas',
        outboxPattern: 'enabled-in-schema',
      },
      observability: {
        traceContext: 'w3c-traceparent',
        correlationHeader: 'X-Correlation-Id',
        errorFormat: 'rfc-9457-problem-json',
        metrics: metricsRegistry.snapshot(),
      },
    });
  });

  return router;
}
