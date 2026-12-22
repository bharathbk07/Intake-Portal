import { Router } from 'express';
import { isDemoMode } from '../../backend/auth/authService.mjs';
import { buildRequestIntelligence } from '../../backend/intelligence/aiOrchestrator.mjs';
import { runEvaluationSuite } from '../../backend/intelligence/evaluationHarness.mjs';
import { getEmbeddingProviderStatus, reciprocalRankFusion } from '../../backend/intelligence/hybridSearch.mjs';
import { runNextJob, runSchedulerTick } from '../../backend/intelligence/pipelineWorker.mjs';
import { getCircuitSnapshot } from '../../backend/intelligence/sourceConnector.mjs';
import { getProductionAdaptersStatus } from '../../backend/intelligence/storageAdapters.mjs';
import { callPythonDb } from '../db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../middleware/auth.mjs';
import { cleanString } from '../utils/sanitize.mjs';

function canViewRequest(actor, requestRecord) {
  return (
    actor.role === 'admin' ||
    actor.role === 'reviewer' ||
    (actor.role === 'team_member' && requestRecord.assigneeId === actor.id)
  );
}

function cleanStringArray(arr, maxItems = 20, maxLen = 120) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x) => cleanString(x, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function createIntelligenceRouter() {
  const router = Router();

  // --- Application Registry ---
  router.get('/applications', requireAuth, async (req, res) => {
    try {
      const search = cleanString(req.query.search, 120);
      const out = await callPythonDb('intel_list_applications', {
        demoMode: isDemoMode(),
        viewerRole: req.authUser.role,
        viewerId: req.authUser.id,
        search,
      });
      res.json({ applications: out.data || [] });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to list applications.' });
    }
  });

  router.post('/applications', requireAuth, requireRole('admin', 'reviewer'), async (req, res) => {
    try {
      const b = req.body || {};
      const name = cleanString(b.name, 140);
      if (!name) {
        res.status(400).json({ error: 'Application name is required.' });
        return;
      }
      const out = await callPythonDb('intel_upsert_application', {
        name,
        apmId: cleanString(b.apmId, 64) || null,
        businessDomain: cleanString(b.businessDomain, 120),
        description: cleanString(b.description, 1000),
        businessCriticality: cleanString(b.businessCriticality, 16) || 'medium',
        ownerName: cleanString(b.ownerName, 120),
        ownerEmail: cleanString(b.ownerEmail, 160),
        engineeringTeam: cleanString(b.engineeringTeam, 120),
        environments: cleanStringArray(b.environments, 12, 48),
        techStack: cleanStringArray(b.techStack, 25, 64),
        repoRefs: cleanStringArray(b.repoRefs, 15, 200),
        approvedDocLinks: cleanStringArray(b.approvedDocLinks, 15, 300),
        aliases: cleanStringArray(b.aliases, 15, 120),
        lifecycleStatus: cleanString(b.lifecycleStatus, 32) || 'active',
        allowedRoles: Array.isArray(b.allowedRoles) ? cleanStringArray(b.allowedRoles, 5, 32) : ['admin', 'reviewer', 'team_member'],
        allowedUserIds: cleanStringArray(b.allowedUserIds, 50, 64),
        isDemoFixture: false,
        createdBy: req.authUser.name,
      });
      await callPythonDb('intel_record_audit', {
        actorId: req.authUser.id,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        action: 'create_application',
        resourceType: 'application',
        resourceId: out.data?.id,
        detail: `Created application '${name}'.`,
      });
      res.status(201).json({ application: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to create application.' });
    }
  });

  router.get('/applications/:id', requireAuth, async (req, res) => {
    try {
      const out = await callPythonDb('intel_get_application', {
        id: cleanString(req.params.id, 64),
        demoMode: isDemoMode(),
        viewerRole: req.authUser.role,
        viewerId: req.authUser.id,
      });
      res.json({ application: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load application.' });
    }
  });

  router.patch('/applications/:id', requireAuth, requireRole('admin', 'reviewer'), async (req, res) => {
    try {
      const appId = cleanString(req.params.id, 64);
      const existing = await callPythonDb('intel_get_application', {
        id: appId,
        demoMode: isDemoMode(),
        viewerRole: req.authUser.role,
        viewerId: req.authUser.id,
      });
      const cur = existing.data;
      const b = req.body || {};
      const out = await callPythonDb('intel_upsert_application', {
        id: appId,
        name: b.name !== undefined ? cleanString(b.name, 140) : cur.name,
        apmId: b.apmId !== undefined ? (cleanString(b.apmId, 64) || null) : cur.apmId,
        businessDomain: b.businessDomain !== undefined ? cleanString(b.businessDomain, 120) : cur.businessDomain,
        description: b.description !== undefined ? cleanString(b.description, 1000) : cur.description,
        businessCriticality: b.businessCriticality !== undefined ? cleanString(b.businessCriticality, 16) : cur.businessCriticality,
        ownerName: b.ownerName !== undefined ? cleanString(b.ownerName, 120) : cur.ownerName,
        ownerEmail: b.ownerEmail !== undefined ? cleanString(b.ownerEmail, 160) : cur.ownerEmail,
        engineeringTeam: b.engineeringTeam !== undefined ? cleanString(b.engineeringTeam, 120) : cur.engineeringTeam,
        environments: b.environments !== undefined ? cleanStringArray(b.environments, 12, 48) : cur.environments,
        techStack: b.techStack !== undefined ? cleanStringArray(b.techStack, 25, 64) : cur.techStack,
        repoRefs: b.repoRefs !== undefined ? cleanStringArray(b.repoRefs, 15, 200) : cur.repoRefs,
        approvedDocLinks: b.approvedDocLinks !== undefined ? cleanStringArray(b.approvedDocLinks, 15, 300) : cur.approvedDocLinks,
        lifecycleStatus: b.lifecycleStatus !== undefined ? cleanString(b.lifecycleStatus, 32) : cur.lifecycleStatus,
        allowedRoles: b.allowedRoles !== undefined ? cleanStringArray(b.allowedRoles, 5, 32) : cur.allowedRoles,
        allowedUserIds: b.allowedUserIds !== undefined ? cleanStringArray(b.allowedUserIds, 50, 64) : cur.allowedUserIds,
      });
      await callPythonDb('intel_record_audit', {
        actorId: req.authUser.id,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        action: 'update_application',
        resourceType: 'application',
        resourceId: appId,
      });
      res.json({ application: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to update application.' });
    }
  });

  router.delete('/applications/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const appId = cleanString(req.params.id, 64);
      const out = await callPythonDb('intel_delete_application', { id: appId });
      await callPythonDb('intel_record_audit', {
        actorId: req.authUser.id,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        action: 'delete_application',
        resourceType: 'application',
        resourceId: appId,
      });
      res.json(out.data);
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to delete application.' });
    }
  });

  router.post('/applications/:id/aliases', requireAuth, requireRole('admin', 'reviewer'), async (req, res) => {
    try {
      const out = await callPythonDb('intel_add_alias', {
        applicationId: cleanString(req.params.id, 64),
        alias: cleanString(req.body?.alias, 120),
      });
      res.status(201).json({ application: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to add alias.' });
    }
  });

  router.post('/applications/:id/sources', requireAuth, requireRole('admin', 'reviewer'), async (req, res) => {
    try {
      const b = req.body || {};
      const approved = req.authUser.role === 'admin' ? Boolean(b.approved) : false;
      const out = await callPythonDb('intel_upsert_app_source', {
        applicationId: cleanString(req.params.id, 64),
        sourceSystem: cleanString(b.sourceSystem, 24).toLowerCase(),
        connectionId: cleanString(b.connectionId, 64) || null,
        scopeKey: cleanString(b.scopeKey, 40).toUpperCase(),
        scopeLabel: cleanString(b.scopeLabel, 120),
        filterQuery: cleanString(b.filterQuery, 300),
        approved,
        approvedBy: approved ? req.authUser.name : null,
        enabled: b.enabled !== false,
      });
      await callPythonDb('intel_record_audit', {
        actorId: req.authUser.id,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        action: 'upsert_application_source',
        resourceType: 'application',
        resourceId: cleanString(req.params.id, 64),
        detail: `${cleanString(b.sourceSystem, 24)}:${cleanString(b.scopeKey, 40)} (approved=${approved})`,
      });
      res.status(201).json({ application: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to update source mapping.' });
    }
  });

  router.post('/applications/:id/confirm-identity', requireAuth, requireRole('admin', 'reviewer'), async (req, res) => {
    try {
      const appId = cleanString(req.params.id, 64);
      const requestId = cleanString(req.body?.requestId, 48);
      if (!requestId) {
        res.status(400).json({ error: 'requestId is required.' });
        return;
      }
      const status = req.body?.confirmationStatus === 'rejected' ? 'rejected' : 'confirmed';
      const out = await callPythonDb('intel_link_request', {
        applicationId: appId,
        requestId,
        matchMethod: 'manual',
        matchScore: 1.0,
        confirmationStatus: status,
        confirmedBy: req.authUser.name,
      });
      await callPythonDb('intel_record_audit', {
        actorId: req.authUser.id,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        action: `confirm_identity_${status}`,
        resourceType: 'application_request_link',
        resourceId: `${appId}:${requestId}`,
      });
      res.json({ link: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to confirm identity.' });
    }
  });

  // --- Application Intelligence Views ---
  async function loadScopedAppIntel(req, res) {
    const appId = cleanString(req.params.id, 64);
    await callPythonDb('intel_get_application', {
      id: appId,
      demoMode: isDemoMode(),
      viewerRole: req.authUser.role,
      viewerId: req.authUser.id,
    });
    const out = await callPythonDb('intel_get_app_intelligence', {
      applicationId: appId,
      viewerRole: req.authUser.role,
      viewerId: req.authUser.id,
    });
    return { appId, data: out.data };
  }

  router.get('/applications/:id/intelligence', requireAuth, async (req, res) => {
    try {
      const { data } = await loadScopedAppIntel(req, res);
      res.json(data);
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load application intelligence.' });
    }
  });

  router.get('/applications/:id/architecture', requireAuth, async (req, res) => {
    try {
      const { data } = await loadScopedAppIntel(req, res);
      res.json({
        relationships: data.relationships || [],
        architectureFacts: (data.facts || []).filter((f) => ['architecture', 'tech_stack', 'api', 'infrastructure'].includes(f.category)),
        profileVersion: data.profileVersion,
      });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load architecture.' });
    }
  });

  router.get('/applications/:id/nfrs', requireAuth, async (req, res) => {
    try {
      const { data } = await loadScopedAppIntel(req, res);
      res.json({
        nfrs: (data.facts || []).filter((f) => f.category === 'nfr'),
        conflicts: (data.conflicts || []).filter((c) => c.category === 'nfr'),
        gaps: (data.gaps || []).filter((g) => ['nfr', 'resilience'].includes(g.category)),
        profileVersion: data.profileVersion,
      });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load NFRs.' });
    }
  });

  router.get('/applications/:id/risks', requireAuth, async (req, res) => {
    try {
      const { data } = await loadScopedAppIntel(req, res);
      res.json({
        risks: (data.facts || []).filter((f) => f.category === 'risk'),
        conflicts: data.conflicts || [],
        gaps: data.gaps || [],
        incidents: (data.facts || []).filter((f) => f.category === 'incident'),
      });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load risks.' });
    }
  });

  router.get('/applications/:id/sources', requireAuth, async (req, res) => {
    try {
      const appId = cleanString(req.params.id, 64);
      await callPythonDb('intel_get_application', {
        id: appId,
        demoMode: isDemoMode(),
        viewerRole: req.authUser.role,
        viewerId: req.authUser.id,
      });
      const out = await callPythonDb('intel_list_source_documents', {
        applicationId: appId,
        sourceSystem: cleanString(req.query.sourceSystem, 24).toLowerCase() || undefined,
        classification: cleanString(req.query.classification, 48) || undefined,
        search: cleanString(req.query.search, 120) || undefined,
        viewerRole: req.authUser.role,
        viewerId: req.authUser.id,
      });
      res.json({ documents: out.data || [] });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to list source documents.' });
    }
  });

  router.get('/applications/:id/versions', requireAuth, async (req, res) => {
    try {
      const appId = cleanString(req.params.id, 64);
      await callPythonDb('intel_get_application', {
        id: appId,
        demoMode: isDemoMode(),
        viewerRole: req.authUser.role,
        viewerId: req.authUser.id,
      });
      const out = await callPythonDb('intel_list_profile_versions', { applicationId: appId });
      res.json({ versions: out.data || [] });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load versions.' });
    }
  });

  router.get('/applications/:id/sync-history', requireAuth, async (req, res) => {
    try {
      const appId = cleanString(req.params.id, 64);
      await callPythonDb('intel_get_application', {
        id: appId,
        demoMode: isDemoMode(),
        viewerRole: req.authUser.role,
        viewerId: req.authUser.id,
      });
      const out = await callPythonDb('intel_list_jobs', { applicationId: appId, limit: 30 });
      res.json({ jobs: out.data || [] });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load sync history.' });
    }
  });

  router.post('/applications/:id/refresh', requireAuth, requireRole('admin', 'reviewer'), async (req, res) => {
    try {
      const appId = cleanString(req.params.id, 64);
      await callPythonDb('intel_get_application', { id: appId, demoMode: isDemoMode(), viewerRole: req.authUser.role, viewerId: req.authUser.id });
      const enq = await callPythonDb('intel_enqueue_job', {
        applicationId: appId,
        triggerType: 'manual_refresh',
        dedupeKey: `manual:${appId}`,
        requestedBy: req.authUser.name,
      });
      await callPythonDb('intel_record_audit', {
        actorId: req.authUser.id,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        action: 'manual_refresh_application',
        resourceType: 'application',
        resourceId: appId,
      });
      // Kick worker asynchronously when not disabled
      if (process.env.VERITAS_DISABLE_BG_WORKER !== 'true') {
        setImmediate(() => {
          runNextJob(callPythonDb).catch(() => {});
        });
      }
      res.status(202).json(enq.data);
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to enqueue refresh.' });
    }
  });

  router.post('/applications/:id/reprocess', requireAuth, requireRole('admin', 'reviewer'), async (req, res) => {
    try {
      const appId = cleanString(req.params.id, 64);
      await callPythonDb('intel_get_application', { id: appId, demoMode: isDemoMode(), viewerRole: req.authUser.role, viewerId: req.authUser.id });
      const enq = await callPythonDb('intel_enqueue_job', {
        applicationId: appId,
        triggerType: 'reprocess',
        dedupeKey: `reprocess:${appId}`,
        requestedBy: req.authUser.name,
      });
      if (process.env.VERITAS_DISABLE_BG_WORKER !== 'true') {
        setImmediate(() => {
          runNextJob(callPythonDb).catch(() => {});
        });
      }
      res.status(202).json(enq.data);
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to enqueue reprocess job.' });
    }
  });

  // --- Request-Specific Intelligence & Human Reviews ---
  router.get('/requests/:id/intelligence', requireAuth, async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const reqRes = await callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() });
      if (!canViewRequest(req.authUser, reqRes.data)) {
        res.status(403).json({ error: 'Access denied for this request intelligence.' });
        return;
      }
      const out = await callPythonDb('intel_get_request_intelligence', { requestId: reqId });
      res.json(out.data);
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load request intelligence.' });
    }
  });

  router.post('/requests/:id/intelligence/refresh', requireAuth, async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const reqRes = await callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() });
      if (!canViewRequest(req.authUser, reqRes.data)) {
        res.status(403).json({ error: 'Access denied for this request intelligence.' });
        return;
      }
      const existingLinks = await callPythonDb('intel_get_request_intelligence', { requestId: reqId });
      const confirmedLink = (existingLinks.data?.applicationLinks || []).find((l) => l.confirmationStatus === 'confirmed');

      let app = null;
      let appIntel = null;
      if (confirmedLink) {
        const aRes = await callPythonDb('intel_get_application', { id: confirmedLink.applicationId, demoMode: isDemoMode(), viewerRole: req.authUser.role, viewerId: req.authUser.id });
        app = aRes.data;
        const iRes = await callPythonDb('intel_get_app_intelligence', { applicationId: confirmedLink.applicationId, viewerRole: req.authUser.role, viewerId: req.authUser.id });
        appIntel = iRes.data;
      }

      const analysis = buildRequestIntelligence({ request: reqRes.data, application: app, appIntelligence: appIntel });
      await callPythonDb('intel_save_request_intelligence', {
        requestId: reqId,
        applicationId: app?.id || null,
        profileVersion: appIntel?.profileVersion || 0,
        analysis,
        dataSource: appIntel?.dataSource || 'none',
        isSynthetic: Boolean(appIntel?.isSynthetic),
        synthesisMode: 'deterministic_evidence_rollup',
        synthesisModel: 'deterministic-extractor-v1',
      });
      res.json({ intelligence: { requestId: reqId, applicationId: app?.id || null, profileVersion: appIntel?.profileVersion || 0, analysis } });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to refresh request intelligence.' });
    }
  });

  router.post('/requests/:id/intelligence/reviews', requireAuth, requireRole('admin', 'reviewer', 'team_member'), async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const reqRes = await callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() });
      if (!canViewRequest(req.authUser, reqRes.data)) {
        res.status(403).json({ error: 'Access denied for this request review.' });
        return;
      }
      const b = req.body || {};
      const decision = cleanString(b.decision, 32);
      if (!['accepted', 'rejected', 'corrected', 'needs_info'].includes(decision)) {
        res.status(400).json({ error: 'Invalid review decision.' });
        return;
      }
      const targetType = cleanString(b.targetType, 32) || 'recommendation';
      const targetId = cleanString(b.targetId, 120);
      if (!targetId) {
        res.status(400).json({ error: 'targetId is required.' });
        return;
      }
      const out = await callPythonDb('intel_save_review', {
        targetType,
        targetId,
        applicationId: cleanString(b.applicationId, 64) || null,
        requestId: reqId,
        decision,
        comment: cleanString(b.comment, 600),
        reviewerId: req.authUser.id,
        reviewerName: req.authUser.name,
        reviewerRole: req.authUser.role,
      });
      res.status(201).json({ review: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to save review.' });
    }
  });

  // --- Permission-Scoped Knowledge Search (Keyword + RRF Fallback) ---
  router.get('/knowledge/search', requireAuth, async (req, res) => {
    try {
      const query = cleanString(req.query.q, 200);
      const applicationId = cleanString(req.query.applicationId, 64) || undefined;
      const sourceSystem = cleanString(req.query.sourceSystem, 24).toLowerCase() || undefined;
      const classification = cleanString(req.query.classification, 48) || undefined;
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

      const [settingsRes, searchRes] = await Promise.all([
        callPythonDb('intel_get_settings', {}),
        callPythonDb('intel_search_chunks', {
          query,
          applicationId,
          sourceSystem,
          classification,
          viewerRole: req.authUser.role,
          viewerId: req.authUser.id,
          limit,
        }),
      ]);

      const fused = reciprocalRankFusion([searchRes.data || []], { maxPerDocument: 3, limit });
      res.json({
        results: fused,
        retrievalMode: 'keyword_rrf_fallback',
        embeddingStatus: getEmbeddingProviderStatus(settingsRes.data),
      });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to search knowledge base.' });
    }
  });

  // --- Admin Intelligence Control Center ---
  router.get('/admin/intelligence/settings', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const out = await callPythonDb('intel_get_settings', {});
      res.json({
        settings: out.data,
        embeddingStatus: getEmbeddingProviderStatus(out.data),
        circuitBreakers: getCircuitSnapshot(),
      });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load intelligence settings.' });
    }
  });

  router.patch('/admin/intelligence/settings', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const out = await callPythonDb('intel_update_settings', {
        ...(req.body || {}),
        actorId: req.authUser.id,
        updatedBy: req.authUser.name,
      });
      res.json({
        settings: out.data,
        embeddingStatus: getEmbeddingProviderStatus(out.data),
      });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to update intelligence settings.' });
    }
  });

  router.get('/admin/intelligence/jobs', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const out = await callPythonDb('intel_list_jobs', {
        applicationId: cleanString(req.query.applicationId, 64) || undefined,
        status: cleanString(req.query.status, 32) || undefined,
        limit: Math.min(100, Math.max(1, Number(req.query.limit) || 50)),
      });
      res.json({ jobs: out.data || [] });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to list jobs.' });
    }
  });

  router.get('/admin/intelligence/jobs/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const out = await callPythonDb('intel_get_job', { id: cleanString(req.params.id, 64) });
      res.json({ job: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load job details.' });
    }
  });

  router.post('/admin/intelligence/jobs/:id/retry', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const out = await callPythonDb('intel_retry_job', {
        id: cleanString(req.params.id, 64),
        actorId: req.authUser.id,
        requestedBy: req.authUser.name,
        actorRole: req.authUser.role,
      });
      if (process.env.VERITAS_DISABLE_BG_WORKER !== 'true') {
        setImmediate(() => {
          runNextJob(callPythonDb).catch(() => {});
        });
      }
      res.json({ job: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to retry job.' });
    }
  });

  router.post('/admin/intelligence/jobs/:id/cancel', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const out = await callPythonDb('intel_cancel_job', {
        id: cleanString(req.params.id, 64),
        actorId: req.authUser.id,
        requestedBy: req.authUser.name,
        actorRole: req.authUser.role,
      });
      res.json({ job: out.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to cancel job.' });
    }
  });

  router.get('/admin/intelligence/metrics', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const [metricsRes, settingsRes] = await Promise.all([
        callPythonDb('intel_dashboard_metrics', {}),
        callPythonDb('intel_get_settings', {}),
      ]);
      res.json({
        metrics: metricsRes.data,
        embeddingStatus: getEmbeddingProviderStatus(settingsRes.data),
        circuitBreakers: getCircuitSnapshot(),
        schedulerMode: process.env.VERITAS_DISABLE_BG_WORKER === 'true' ? 'paused' : 'in_process_polling',
      });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load metrics.' });
    }
  });

  router.get('/admin/intelligence/audit', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const out = await callPythonDb('intel_list_audit', { limit: Math.min(100, Number(req.query.limit) || 50) });
      res.json({ events: out.data || [] });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load audit log.' });
    }
  });

  router.get('/admin/intelligence/adapters', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const settingsRes = await callPythonDb('intel_get_settings', {});
      res.json({
        adapters: getProductionAdaptersStatus(settingsRes.data),
        embeddingStatus: getEmbeddingProviderStatus(settingsRes.data),
      });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load adapter status.' });
    }
  });

  router.post('/admin/intelligence/run-scheduler', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const result = await runSchedulerTick(callPythonDb, { force: true });
      res.json(result);
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to trigger scheduler.' });
    }
  });

  router.get('/admin/intelligence/evaluations', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const out = await callPythonDb('intel_list_evaluations', {});
      res.json({ evaluations: out.data || [] });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to load evaluations.' });
    }
  });

  router.post('/admin/intelligence/evaluate', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const report = await runEvaluationSuite({ runBy: req.authUser.name });
      const saved = await callPythonDb('intel_save_evaluation', report);
      res.status(201).json({ evaluation: { ...report, id: saved.data?.id, createdAt: saved.data?.createdAt } });
    } catch (err) {
      res.status(Number(err?.statusCode) || 500).json({ error: err?.message || 'Unable to run evaluation suite.' });
    }
  });

  return router;
}
