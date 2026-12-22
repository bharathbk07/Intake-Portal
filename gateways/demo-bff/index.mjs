/**
 * Veritas Experience Lab — Isolated Demo BFF (/api/demo/v1).
 *
 * Security invariants:
 * - Rejects enterprise tokens; requires HMAC-verified `vlab_` short-lived session token.
 * - Never reads or writes enterprise SQLite tables for visitor mutations
 *   (only reads public intake config template once on sandbox creation).
 * - Every mutation is scoped strictly to `req.demoSandbox.data`.
 * - Role & assignment authorization is enforced identically to enterprise mode.
 * - Blocks arbitrary external URLs, real credentials, and outbound network calls.
 */
import { Router } from 'express';
import {
  generateDemoAiFollowUps,
  runSimulatedPipelineSync,
} from '../../adapters/demo/index.mjs';
import { extractBearerToken } from '../../backend/auth/authService.mjs';
import {
  validatePublicFollowUpsRequest,
  validatePublicIntakeSubmission,
} from '../../backend/validation/intakeValidation.mjs';
import { sendProblem } from '../../packages/api-contracts/problemDetails.mjs';
import {
  DEMO_DATASET_PROFILES,
  DEMO_PERSONA_BY_ID,
  DEMO_PERSONAS,
} from '../../packages/demo-contracts/index.mjs';
import { DEMO_SCENARIO_MAP, DEMO_SCENARIOS } from '../../packages/demo-scenarios/index.mjs';
import { callPythonDb } from '../../server/db/pythonBridge.mjs';
import {
  cleanString,
  sanitizeAiFollowUps,
  sanitizeAnswersObject,
  sanitizeExecutionReport,
} from '../../server/utils/sanitize.mjs';
import {
  createDemoSession,
  destroyDemoSession,
  getDemoStats,
  resetDemoSandbox,
  switchDemoPersona,
  verifyDemoToken,
} from '../../services/demo-session/index.mjs';

function buildPortalStateForRole(data, user) {
  let visibleRequests = data.requests;
  if (user.role === 'submitter') {
    visibleRequests = data.requests.filter((r) => r.submitterId === user.id);
  } else if (user.role === 'team_member') {
    visibleRequests = data.requests.filter((r) => r.assigneeId === user.id);
  }
  const countsByTrack = {};
  const qCountsByTrack = {};
  for (const r of data.requests) countsByTrack[r.category] = (countsByTrack[r.category] || 0) + 1;
  for (const q of data.questions) {
    if (q.categoryScope && q.categoryScope !== 'all') {
      qCountsByTrack[q.categoryScope] = (qCountsByTrack[q.categoryScope] || 0) + 1;
    }
  }
  return {
    settings: data.settings,
    tracks: data.tracks.map((t) => ({
      ...t,
      requestCount: countsByTrack[t.id] || 0,
      questionCount: qCountsByTrack[t.id] || 0,
    })),
    questions: data.questions,
    users: data.users.map((u) => ({ ...u, hasPassword: false })),
    requests: visibleRequests,
  };
}

function recordAudit(data, actor, action, resourceType, resourceId, detail, outcome = 'ok') {
  const nowIso = new Date(Date.now() + (data.virtualClockOffsetDays || 0) * 86400000).toISOString();
  data.auditEvents.unshift({
    id: `aud_demo_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
    actorId: actor?.id || null,
    actorName: actor?.name || 'system',
    actorRole: actor?.role || 'system',
    action,
    resourceType,
    resourceId: resourceId || null,
    outcome,
    detail: cleanString(detail, 400),
    createdAt: nowIso,
  });
  if (data.auditEvents.length > 500) data.auditEvents.length = 500;
}

function requireDemoSession(req, res, next) {
  const token = extractBearerToken(req);
  const verified = verifyDemoToken(token);
  if (!verified) {
    sendProblem(req, res, {
      status: 401,
      title: 'Demo Session Required',
      detail: 'Your Experience Lab session is missing or expired. Please restart the demo.',
    });
    return;
  }
  req.demoSandbox = verified.sandbox;
  req.demoPersona = verified.persona;
  req.demoTokenHash = verified.tokenHash;
  req.demoUser = verified.user;
  req.demoExpiresAt = new Date(verified.session.expiresAt).toISOString();
  next();
}

function requireDemoRole(...allowed) {
  const set = new Set(allowed);
  return (req, res, next) => {
    if (!req.demoUser || !set.has(req.demoUser.role)) {
      sendProblem(req, res, {
        status: 403,
        title: 'Demo Permission Denied',
        detail: `Switch to ${allowed.join(' or ')} persona to perform this action.`,
      });
      return;
    }
    next();
  };
}

function getDemoMcpStatus(data) {
  return {
    enabled: Boolean(data.mcpSettings.enabled),
    mode: 'synthetic_demo',
    configured: true,
    jiraReady: Boolean(data.mcpSettings.jiraEnabled),
    confluenceReady: Boolean(data.mcpSettings.confluenceEnabled),
    connectionCount: data.mcpConnections.length,
    demoScenario: data.mcpSettings.demoScenario,
    sourceAuthRequired: false,
    note: 'Simulated local sandbox adapters — no outbound corporate connections.',
  };
}

function getDemoAiStatus(data) {
  return {
    enabled: Boolean(data.litellmSettings.enabled),
    mode: 'mock_fallback',
    configured: true,
    model: data.litellmSettings.model,
    mockFallbackEnabled: true,
    maxQuestions: data.litellmSettings.maxQuestions,
    timeoutMs: data.litellmSettings.timeoutMs,
    providerLabel: 'Demo AI — simulated responses',
    baseUrlConfigured: false,
    apiKeyConfigured: false,
  };
}

export function createDemoBffRouter(limiters) {
  const router = Router();
  const { publicConfigLimiter } = limiters;

  // --- Public Experience Lab Catalog & Session Creation ---
  router.get('/catalog', (req, res) => {
    const rate = publicConfigLimiter(req.ip || 'demo');
    if (!rate.ok) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      sendProblem(req, res, { status: 429, detail: 'Rate limit exceeded.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Veritas-Boundary', 'demo-bff-v1');
    res.json({
      name: 'Veritas Experience Lab',
      tagline: 'Explore. Experience. Understand.',
      demoEnvironment: true,
      personas: DEMO_PERSONAS,
      scenarios: DEMO_SCENARIOS,
      profiles: Object.values(DEMO_DATASET_PROFILES),
      stats: getDemoStats(),
    });
  });

  router.post('/session', async (req, res) => {
    const rate = publicConfigLimiter(req.ip || 'demo');
    if (!rate.ok) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      sendProblem(req, res, { status: 429, detail: 'Too many demo session requests.' });
      return;
    }
    try {
      const personaId = cleanString(req.body?.personaId || 'reviewer', 32);
      const scenarioId = cleanString(req.body?.scenarioId || 'healthy', 48);
      const profile = cleanString(req.body?.profile || 'standard', 24);
      if (!DEMO_PERSONA_BY_ID.has(personaId)) {
        sendProblem(req, res, { status: 400, detail: 'Invalid demo persona.' });
        return;
      }

      // Read ONLY non-sensitive public intake config template so real tracks & branching match 1:1
      let tplSettings = null;
      let tplTracks = null;
      let tplQuestions = null;
      try {
        const cfg = await callPythonDb('get_public_intake_config');
        if (cfg?.data) {
          tplSettings = cfg.data.settings;
          tplTracks = cfg.data.tracks;
          tplQuestions = cfg.data.questions;
        }
      } catch {
        // Fallback defaults inside fixture generator
      }

      const created = createDemoSession({
        personaId,
        scenarioId: DEMO_SCENARIO_MAP.has(scenarioId) ? scenarioId : 'healthy',
        profile: DEMO_DATASET_PROFILES[profile] ? profile : 'standard',
        templateSettings: tplSettings,
        templateTracks: tplTracks,
        templateQuestions: tplQuestions,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Veritas-Boundary', 'demo-bff-v1');
      res.status(201).json({
        token: created.token,
        user: created.user,
        persona: created.persona,
        scenarioId: created.scenarioId,
        profile: created.profile,
        expiresAt: created.expiresAt,
        virtualClockOffsetDays: 0,
      });
    } catch {
      sendProblem(req, res, { status: 500, detail: 'Unable to initialize Experience Lab sandbox.' });
    }
  });

  // --- All routes below require a valid HMAC-signed vlab_ demo session ---
  router.use(requireDemoSession);

  router.post('/session/persona', (req, res) => {
    const nextPersonaId = cleanString(req.body?.personaId || '', 32);
    const switched = switchDemoPersona(req.demoTokenHash, req.demoSandbox, nextPersonaId);
    if (!switched) {
      sendProblem(req, res, { status: 400, detail: 'Unsupported demo persona.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      token: switched.token,
      user: switched.user,
      persona: switched.persona,
      scenarioId: req.demoSandbox.data.scenarioId,
      profile: req.demoSandbox.data.profile,
      expiresAt: switched.expiresAt,
      virtualClockOffsetDays: req.demoSandbox.data.virtualClockOffsetDays || 0,
    });
  });

  router.post('/session/scenario', (req, res) => {
    const scenarioId = cleanString(req.body?.scenarioId || '', 48);
    if (!DEMO_SCENARIO_MAP.has(scenarioId)) {
      sendProblem(req, res, { status: 400, detail: 'Unknown demo scenario.' });
      return;
    }
    const nextData = resetDemoSandbox(req.demoSandbox, { scenarioId });
    recordAudit(nextData, req.demoUser, 'demo_scenario_switch', 'demo_sandbox', scenarioId, `Loaded scenario '${scenarioId}'.`);
    res.json({
      ok: true,
      scenarioId: nextData.scenarioId,
      profile: nextData.profile,
      virtualClockOffsetDays: nextData.virtualClockOffsetDays || 0,
      state: buildPortalStateForRole(nextData, req.demoUser),
    });
  });

  router.post('/session/reset', (req, res) => {
    const nextData = resetDemoSandbox(req.demoSandbox, {
      scenarioId: req.demoSandbox.data.scenarioId,
      profile: req.body?.profile && DEMO_DATASET_PROFILES[req.body.profile] ? req.body.profile : req.demoSandbox.data.profile,
    });
    res.json({
      ok: true,
      scenarioId: nextData.scenarioId,
      profile: nextData.profile,
      virtualClockOffsetDays: 0,
      state: buildPortalStateForRole(nextData, req.demoUser),
    });
  });

  router.post('/session/clock/advance', (req, res) => {
    const data = req.demoSandbox.data;
    const days = Math.min(30, Math.max(1, Number(req.body?.days) || 1));
    data.virtualClockOffsetDays = (data.virtualClockOffsetDays || 0) + days;
    // Mark profiles older than freshness threshold as stale to demonstrate scheduled sync
    for (const app of data.applications) {
      const intel = data.intelligenceByApp[app.id];
      if (!intel) continue;
      const lastMs = Date.parse(intel.freshness.lastSyncedAt || 0);
      const simNowMs = Date.now() + data.virtualClockOffsetDays * 86400000;
      const ageHours = Math.round((simNowMs - lastMs) / 3600000);
      intel.freshness.ageHours = Math.max(0, ageHours);
      const status = ageHours > (intel.freshness.thresholdHours || 36) ? 'stale' : 'fresh';
      intel.freshness.status = status;
      intel.profile.freshnessStatus = status;
      app.profileSummary.freshnessStatus = status;
    }
    recordAudit(data, req.demoUser, 'demo_clock_advance', 'demo_clock', `+${days}d`, `Advanced sandbox virtual clock by ${days} day(s) (offset: +${data.virtualClockOffsetDays}d).`);
    res.json({
      ok: true,
      virtualClockOffsetDays: data.virtualClockOffsetDays,
      simulatedDate: new Date(Date.now() + data.virtualClockOffsetDays * 86400000).toISOString(),
    });
  });

  router.post('/session/logout', (req, res) => {
    destroyDemoSession(req.demoTokenHash);
    res.json({ ok: true });
  });

  // --- Parity: Public Intake Routes inside Sandbox ---
  router.get('/public/intake/config', (req, res) => {
    const data = req.demoSandbox.data;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      settings: data.settings,
      tracks: data.tracks,
      questions: data.questions,
      aiStatus: {
        enabled: true,
        mode: 'mock_fallback',
        configured: true,
        mockFallbackEnabled: true,
        maxQuestions: data.litellmSettings.maxQuestions,
      },
      demoMode: true,
    });
  });

  router.post('/public/intake/follow-ups', (req, res) => {
    const data = req.demoSandbox.data;
    const checked = validatePublicFollowUpsRequest(req.body, data.settings, data.questions, data.tracks);
    if (!checked.ok) {
      sendProblem(req, res, { status: checked.statusCode, detail: checked.error });
      return;
    }
    res.json(generateDemoAiFollowUps(checked.value));
  });

  router.post('/public/intake/requests', (req, res) => {
    const data = req.demoSandbox.data;
    const checked = validatePublicIntakeSubmission(req.body, data.settings, data.questions, data.tracks);
    if (!checked.ok) {
      sendProblem(req, res, { status: checked.statusCode, detail: checked.error });
      return;
    }
    const nowIso = new Date(Date.now() + (data.virtualClockOffsetDays || 0) * 86400000).toISOString();
    const createdId = `DEMO-2026-${String(2000 + data.requests.length + 1).padStart(4, '0')}`;
    const newReq = {
      id: createdId,
      ...checked.value,
      status: 'submitted',
      submitterId: req.demoUser.id,
      submitterName: checked.value.submitterName || req.demoUser.name,
      submitterEmail: checked.value.submitterEmail || req.demoUser.email,
      activityLog: [
        {
          id: `act_${createdId}_1`,
          actorName: checked.value.submitterName || req.demoUser.name,
          actorRole: 'submitter',
          action: 'Submitted intake request via Experience Lab',
          timestamp: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    data.requests.unshift(newReq);
    recordAudit(data, req.demoUser, 'create_public_request', 'request', createdId, `Submitted '${newReq.title}' (${newReq.category}).`);
    res.status(201).json({
      createdId,
      submittedAt: nowIso,
      category: newReq.category,
      status: 'submitted',
      trackingNote: 'Switch to NFT Reviewer in the Demo Bar to triage, prioritize, and assign this request.',
    });
  });

  // --- Parity: Portal & Request Lifecycle ---
  router.get('/portal', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildPortalStateForRole(req.demoSandbox.data, req.demoUser));
  });

  router.post('/requests', (req, res) => {
    const data = req.demoSandbox.data;
    const b = req.body || {};
    const title = cleanString(b.title, 180);
    const applicationName = cleanString(b.applicationName, 140);
    if (!title || !applicationName) {
      sendProblem(req, res, { status: 400, detail: 'Title and application name are required.' });
      return;
    }
    const nowIso = new Date(Date.now() + (data.virtualClockOffsetDays || 0) * 86400000).toISOString();
    const createdId = `DEMO-2026-${String(2000 + data.requests.length + 1).padStart(4, '0')}`;
    const newReq = {
      id: createdId,
      title,
      applicationName,
      businessUnit: cleanString(b.businessUnit || 'Core Operations', 120),
      category: cleanString(b.category || 'performance', 32).toLowerCase(),
      priority: cleanString(b.priority || 'P1 - High', 32),
      targetReleaseDate: cleanString(b.targetReleaseDate || nowIso.slice(0, 10), 32),
      environment: cleanString(b.environment || 'PERF', 100),
      status: 'submitted',
      submitterId: req.demoUser.id,
      submitterName: req.demoUser.name,
      submitterEmail: req.demoUser.email,
      answers: sanitizeAnswersObject(b.answers),
      aiFollowUps: sanitizeAiFollowUps(b.aiFollowUps),
      activityLog: [
        {
          id: `act_${createdId}_1`,
          actorName: req.demoUser.name,
          actorRole: req.demoUser.role,
          action: 'Submitted new testing & engineering request in sandbox',
          timestamp: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    data.requests.unshift(newReq);
    // Automatically link to matching demo application if found
    const matchedApp = data.applications.find(
      (a) => a.name.toLowerCase() === applicationName.toLowerCase(),
    );
    if (matchedApp) {
      matchedApp.requestLinks.unshift({
        requestId: createdId,
        requestTitle: title,
        status: 'submitted',
        matchMethod: 'exact_name',
        matchScore: 1,
        confirmationStatus: 'confirmed',
      });
    }
    recordAudit(data, req.demoUser, 'create_request', 'request', createdId, `Created '${title}'.`);
    res.status(201).json({ createdId, state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.patch('/requests/:id', (req, res) => {
    const data = req.demoSandbox.data;
    const actor = req.demoUser;
    const reqId = cleanString(req.params.id, 64);
    const target = data.requests.find((r) => r.id === reqId);
    if (!target) {
      sendProblem(req, res, { status: 404, detail: 'Request not found in sandbox.' });
      return;
    }
    const b = req.body || {};
    const nowIso = new Date(Date.now() + (data.virtualClockOffsetDays || 0) * 86400000).toISOString();

    if (actor.role === 'submitter' && target.submitterId !== actor.id) {
      sendProblem(req, res, { status: 403, detail: 'You can only modify your own requests.' });
      return;
    }
    if (actor.role === 'team_member' && target.assigneeId !== actor.id) {
      sendProblem(req, res, { status: 403, detail: 'You can only update requests assigned to you.' });
      return;
    }

    if (b.status !== undefined) target.status = cleanString(b.status, 32);
    if (b.title !== undefined) target.title = cleanString(b.title, 180) || target.title;
    if (b.applicationName !== undefined) target.applicationName = cleanString(b.applicationName, 140) || target.applicationName;
    if (b.businessUnit !== undefined) target.businessUnit = cleanString(b.businessUnit, 120) || target.businessUnit;
    if (b.priority !== undefined) target.priority = cleanString(b.priority, 32) || target.priority;
    if (b.environment !== undefined) target.environment = cleanString(b.environment, 100) || target.environment;
    if (b.targetReleaseDate !== undefined) target.targetReleaseDate = cleanString(b.targetReleaseDate, 32) || target.targetReleaseDate;
    if (b.reviewerNotes !== undefined) target.reviewerNotes = cleanString(b.reviewerNotes, 1500);
    if (b.dueDate !== undefined) target.dueDate = cleanString(b.dueDate, 32) || undefined;
    if (b.coordinationStatus !== undefined) target.coordinationStatus = cleanString(b.coordinationStatus, 64);
    if (b.nextStep !== undefined) target.nextStep = cleanString(b.nextStep, 500);
    if (b.answers !== undefined) target.answers = sanitizeAnswersObject(b.answers);
    if (b.aiFollowUps !== undefined) target.aiFollowUps = sanitizeAiFollowUps(b.aiFollowUps);
    if (b.executionReport !== undefined) {
      const checked = sanitizeExecutionReport(b.executionReport, actor.name);
      if (checked.error) {
        sendProblem(req, res, { status: 400, detail: checked.error });
        return;
      }
      target.executionReport = checked.value;
    }
    if (b.assigneeId !== undefined) {
      const assignee = data.users.find((u) => u.id === b.assigneeId);
      if (assignee) {
        target.assigneeId = assignee.id;
        target.assigneeName = assignee.name;
      }
    }
    if (actor.role === 'reviewer' || actor.role === 'admin') {
      target.reviewerId = actor.id;
      target.reviewerName = actor.name;
    }
    target.updatedAt = nowIso;
    target.activityLog.push({
      id: `act_${reqId}_${Date.now()}`,
      actorName: actor.name,
      actorRole: actor.role,
      action: cleanString(b.activityEvent?.action || `Updated request (${target.status})`, 200),
      comment: cleanString(b.activityEvent?.comment || '', 600) || undefined,
      timestamp: nowIso,
    });
    recordAudit(data, actor, 'update_request', 'request', reqId, `Updated status to '${target.status}'.`);
    res.json({ state: buildPortalStateForRole(data, actor) });
  });

  router.post('/reset-demo', requireDemoRole('admin'), (req, res) => {
    const nextData = resetDemoSandbox(req.demoSandbox);
    res.json({ state: buildPortalStateForRole(nextData, req.demoUser) });
  });

  // --- Parity: Admin Configuration (Tracks, Questions, Settings, Users) ---
  router.put('/settings', requireDemoRole('admin'), (req, res) => {
    req.demoSandbox.data.settings = { ...req.demoSandbox.data.settings, ...(req.body || {}) };
    recordAudit(req.demoSandbox.data, req.demoUser, 'update_settings', 'portal_settings', '1', 'Updated sandbox portal settings.');
    res.json({ state: buildPortalStateForRole(req.demoSandbox.data, req.demoUser) });
  });

  router.post('/tracks', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const b = req.body || {};
    const id = cleanString(b.id, 32).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!id) {
      sendProblem(req, res, { status: 400, detail: 'Track ID is required.' });
      return;
    }
    data.tracks.push({
      id,
      label: cleanString(b.label, 120) || id,
      shortLabel: cleanString(b.shortLabel, 40) || id,
      description: cleanString(b.description, 400),
      isPrimary: Boolean(b.isPrimary),
      enabled: b.enabled !== false,
      order: data.tracks.length + 1,
    });
    recordAudit(data, req.demoUser, 'create_track', 'track', id, `Added track '${id}'.`);
    res.status(201).json({ id, state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.put('/tracks/:id', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const t = data.tracks.find((x) => x.id === req.params.id);
    if (!t) {
      sendProblem(req, res, { status: 404, detail: 'Track not found.' });
      return;
    }
    Object.assign(t, req.body || {}, { id: t.id });
    res.json({ id: t.id, state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.delete('/tracks/:id', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    data.tracks = data.tracks.filter((x) => x.id !== req.params.id);
    res.json({ state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.post('/tracks/reorder', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const ids = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    const map = new Map(data.tracks.map((t) => [t.id, t]));
    const ordered = ids.map((id, i) => (map.get(id) ? { ...map.get(id), order: i + 1 } : null)).filter(Boolean);
    data.tracks = ordered.length === data.tracks.length ? ordered : data.tracks;
    res.json({ state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.post('/questions', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const id = `q_demo_${Date.now()}`;
    data.questions.push({ ...(req.body || {}), id, order: data.questions.length + 1 });
    recordAudit(data, req.demoUser, 'create_question', 'question', id, 'Added question in sandbox Form Builder.');
    res.status(201).json({ state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.put('/questions/:id', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const idx = data.questions.findIndex((q) => q.id === req.params.id);
    if (idx === -1) {
      sendProblem(req, res, { status: 404, detail: 'Question not found.' });
      return;
    }
    data.questions[idx] = { ...data.questions[idx], ...(req.body || {}), id: req.params.id };
    res.json({ state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.delete('/questions/:id', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    data.questions = data.questions.filter((q) => q.id !== req.params.id);
    res.json({ state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.post('/questions/reorder', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const ids = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    const map = new Map(data.questions.map((q) => [q.id, q]));
    const ordered = ids.map((id, i) => (map.get(id) ? { ...map.get(id), order: i + 1 } : null)).filter(Boolean);
    data.questions = ordered.length === data.questions.length ? ordered : data.questions;
    res.json({ state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.post('/users', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const b = req.body || {};
    const id = `demo-usr-${Date.now()}`;
    data.users.push({
      id,
      name: cleanString(b.name, 120) || 'Synthetic User',
      email: cleanString(b.email, 160) || `${id}@demo.veritas.local`,
      role: cleanString(b.role, 32) || 'team_member',
      title: cleanString(b.title, 120) || 'Engineer',
      specialties: Array.isArray(b.specialties) ? b.specialties : [],
      active: b.active !== false,
      hasPassword: false,
    });
    res.status(201).json({ state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.put('/users/:id', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const u = data.users.find((x) => x.id === req.params.id);
    if (!u) {
      sendProblem(req, res, { status: 404, detail: 'User not found.' });
      return;
    }
    Object.assign(u, {
      name: cleanString(req.body?.name ?? u.name, 120),
      role: cleanString(req.body?.role ?? u.role, 32),
      title: cleanString(req.body?.title ?? u.title, 120),
      active: req.body?.active !== undefined ? Boolean(req.body.active) : u.active,
      specialties: Array.isArray(req.body?.specialties) ? req.body.specialties : u.specialties,
    });
    res.json({ state: buildPortalStateForRole(data, req.demoUser) });
  });

  router.post('/auth/set-password', requireDemoRole('admin'), (_req, res) => {
    res.json({ ok: true, note: 'Credentials are disabled for synthetic demo accounts.' });
  });

  // --- Parity: Demo AI & Mock MCP Integrations (Zero External Calls) ---
  router.get('/ai/status', (req, res) => res.json(getDemoAiStatus(req.demoSandbox.data)));
  router.get('/ai/settings', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    res.json({ settings: data.litellmSettings, status: getDemoAiStatus(data) });
  });
  router.put('/ai/settings', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    data.litellmSettings = {
      ...data.litellmSettings,
      enabled: Boolean(req.body?.enabled),
      maxQuestions: Math.min(8, Math.max(1, Number(req.body?.maxQuestions) || 4)),
      timeoutMs: Math.min(30000, Math.max(1000, Number(req.body?.timeoutMs) || 8000)),
      updatedAt: new Date().toISOString(),
      updatedBy: req.demoUser.name,
    };
    res.json({ settings: data.litellmSettings, status: getDemoAiStatus(data) });
  });
  router.post('/ai/follow-ups', (req, res) => {
    res.json(generateDemoAiFollowUps(req.body || {}));
  });

  router.get('/mcp/settings', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    res.json({ settings: data.mcpSettings, connections: data.mcpConnections, status: getDemoMcpStatus(data) });
  });
  router.put('/mcp/settings', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    data.mcpSettings = {
      ...data.mcpSettings,
      enabled: Boolean(req.body?.enabled),
      autoRunOnAssign: Boolean(req.body?.autoRunOnAssign),
      jiraEnabled: Boolean(req.body?.jiraEnabled),
      confluenceEnabled: Boolean(req.body?.confluenceEnabled),
      demoScenario: cleanString(req.body?.demoScenario || 'normal', 32),
      updatedAt: new Date().toISOString(),
      updatedBy: req.demoUser.name,
    };
    res.json({ settings: data.mcpSettings, connections: data.mcpConnections, status: getDemoMcpStatus(data) });
  });
  router.get('/mcp/connections', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    res.json({ connections: data.mcpConnections, status: getDemoMcpStatus(data) });
  });
  router.post('/mcp/connections', requireDemoRole('admin'), (req, res) => {
    sendProblem(req, res, {
      status: 403,
      title: 'Blocked in Demo Sandbox',
      detail: 'Adding external Jira/Confluence endpoints is disabled in Experience Lab. Use the built-in mock connectors.',
    });
  });

  router.get('/requests/:id/knowledge-base', (req, res) => {
    const data = req.demoSandbox.data;
    res.json({
      knowledgeBase: data.requestKnowledgeBases[req.params.id] || null,
      mcpStatus: getDemoMcpStatus(data),
    });
  });
  router.post('/requests/:id/knowledge-base/generate', (req, res) => {
    const data = req.demoSandbox.data;
    const reqObj = data.requests.find((r) => r.id === req.params.id);
    if (!reqObj) {
      sendProblem(req, res, { status: 404, detail: 'Request not found.' });
      return;
    }
    const app = data.applications.find((a) => a.name === reqObj.applicationName) || data.applications[0];
    const docs = data.sourceDocumentsByApp[app.id] || [];
    const kb = {
      requestId: reqObj.id,
      applicationName: app.name,
      mode: 'synthetic_demo',
      isSynthetic: true,
      generatedAt: new Date().toISOString(),
      summary: `Demo AI — simulated responses: Correlated ${docs.length} synthetic source document(s) for ${app.name}.`,
      sources: docs.slice(0, 5).map((d) => ({
        system: d.sourceSystem,
        id: d.externalDocId,
        title: d.title,
        url: d.sourceUrl,
        excerpt: d.excerpt,
      })),
    };
    data.requestKnowledgeBases[reqObj.id] = kb;
    res.json({ knowledgeBase: kb, mcpStatus: getDemoMcpStatus(data), isPreview: true });
  });

  // --- Parity: Application Registry & Intelligence Engine ---
  router.get('/applications', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const q = cleanString(String(req.query.search || ''), 120).toLowerCase();
    const list = req.demoSandbox.data.applications.filter(
      (a) => !q || a.name.toLowerCase().includes(q) || a.businessDomain.toLowerCase().includes(q) || (a.apmId || '').toLowerCase().includes(q),
    );
    res.json({ applications: list });
  });

  router.post('/applications', requireDemoRole('admin', 'reviewer'), (req, res) => {
    const data = req.demoSandbox.data;
    const name = cleanString(req.body?.name, 140);
    if (!name) {
      sendProblem(req, res, { status: 400, detail: 'Application name is required.' });
      return;
    }
    const id = `app_demo_${Date.now()}`;
    const app = {
      id,
      apmId: cleanString(req.body?.apmId, 32) || `APM-DEMO-${data.applications.length + 1}`,
      name,
      businessDomain: cleanString(req.body?.businessDomain || 'Custom Demo', 120),
      description: cleanString(req.body?.description || 'Registered in Experience Lab sandbox.', 600),
      businessCriticality: cleanString(req.body?.businessCriticality || 'medium', 16),
      ownerName: req.demoUser.name,
      ownerEmail: req.demoUser.email,
      engineeringTeam: cleanString(req.body?.engineeringTeam || 'Sandbox Team', 120),
      environments: Array.isArray(req.body?.environments) ? req.body.environments : ['DEV', 'QA', 'PERF'],
      techStack: Array.isArray(req.body?.techStack) ? req.body.techStack : ['Node.js', 'PostgreSQL'],
      lifecycleStatus: 'active',
      allowedRoles: ['admin', 'reviewer', 'team_member'],
      aliases: [],
      sources: [],
      requestLinks: [],
      isDemoFixture: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    data.applications.unshift(app);
    data.sourceDocumentsByApp[id] = [];
    recordAudit(data, req.demoUser, 'create_application', 'application', id, `Registered '${name}' in sandbox.`);
    res.status(201).json({ application: app });
  });

  router.get('/applications/:id', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const app = req.demoSandbox.data.applications.find((a) => a.id === req.params.id);
    if (!app) {
      sendProblem(req, res, { status: 404, detail: 'Application not found.' });
      return;
    }
    res.json({ application: app });
  });

  router.patch('/applications/:id', requireDemoRole('admin', 'reviewer'), (req, res) => {
    const app = req.demoSandbox.data.applications.find((a) => a.id === req.params.id);
    if (!app) {
      sendProblem(req, res, { status: 404, detail: 'Application not found.' });
      return;
    }
    Object.assign(app, req.body || {}, { id: app.id, updatedAt: new Date().toISOString() });
    res.json({ application: app });
  });

  router.get('/applications/:id/intelligence', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const intel = req.demoSandbox.data.intelligenceByApp[req.params.id];
    if (!intel) {
      res.json({
        applicationId: req.params.id,
        profile: null,
        facts: [],
        relationships: [],
        conflicts: [],
        gaps: [],
        coverage: { overallScore: 0, documentsIndexed: 0 },
        freshness: { status: 'missing' },
        dataSource: 'synthetic_demo',
        isSynthetic: true,
      });
      return;
    }
    res.json(intel);
  });

  router.get('/applications/:id/sources', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const docs = req.demoSandbox.data.sourceDocumentsByApp[req.params.id] || [];
    const sys = cleanString(String(req.query.sourceSystem || ''), 24);
    const search = cleanString(String(req.query.search || ''), 120).toLowerCase();
    const filtered = docs.filter((d) => {
      if (d.restricted && req.demoUser.role === 'team_member') return false;
      if (sys && d.sourceSystem !== sys) return false;
      if (search && !d.title.toLowerCase().includes(search) && !d.content.toLowerCase().includes(search)) return false;
      return true;
    });
    res.json({ documents: filtered });
  });

  router.get('/applications/:id/versions', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const intel = req.demoSandbox.data.intelligenceByApp[req.params.id];
    res.json({ versions: intel?.versions || [] });
  });

  router.get('/applications/:id/sync-history', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const jobs = req.demoSandbox.data.syncJobs.filter((j) => j.applicationId === req.params.id);
    res.json({ jobs });
  });

  router.post('/applications/:id/refresh', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const simulateFailure = req.demoSandbox.data.mcpSettings.demoScenario === 'partial_failure';
    const job = runSimulatedPipelineSync(req.demoSandbox.data, req.params.id, {
      actorName: req.demoUser.name,
      simulateFailure,
    });
    if (!job) {
      sendProblem(req, res, { status: 404, detail: 'Application not found.' });
      return;
    }
    res.json({ deduplicated: false, job });
  });

  router.post('/applications/:id/reprocess', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const job = runSimulatedPipelineSync(req.demoSandbox.data, req.params.id, {
      actorName: `${req.demoUser.name} (reprocess)`,
      simulateFailure: false,
    });
    if (!job) {
      sendProblem(req, res, { status: 404, detail: 'Application not found.' });
      return;
    }
    res.json({ deduplicated: false, job });
  });

  router.get('/requests/:id/intelligence', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const data = req.demoSandbox.data;
    const reqObj = data.requests.find((r) => r.id === req.params.id);
    const app = reqObj ? data.applications.find((a) => a.name === reqObj.applicationName) : null;
    const intel = app ? data.intelligenceByApp[app.id] : null;
    res.json({
      requestId: req.params.id,
      applicationId: app?.id || null,
      profileVersion: intel?.latestVersion || null,
      dataSource: 'synthetic_demo',
      isSynthetic: true,
      synthesisMode: 'ai_interpretation',
      synthesisModel: 'veritas-demo-ai-deterministic-v1',
      analysis: {
        summary: intel
          ? `Demo AI — simulated responses: Linked to ${app.name} (${intel.coverage.overallScore}% coverage, ${intel.gaps.length} gap(s)).`
          : 'No linked application intelligence profile found in sandbox.',
        recommendations: intel?.facts?.filter((f) => f.category === 'recommendation') || [],
        risks: intel?.facts?.filter((f) => f.category === 'risk') || [],
        gaps: intel?.gaps || [],
      },
    });
  });

  router.post('/requests/:id/intelligence/refresh', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const data = req.demoSandbox.data;
    const reqObj = data.requests.find((r) => r.id === req.params.id);
    const app = reqObj ? data.applications.find((a) => a.name === reqObj.applicationName) : null;
    if (app) runSimulatedPipelineSync(data, app.id, { actorName: req.demoUser.name });
    res.json({ ok: true, refreshedAt: new Date().toISOString() });
  });

  router.post('/requests/:id/intelligence/reviews', requireDemoRole('admin', 'reviewer', 'team_member'), (req, res) => {
    const id = `rev_demo_${Date.now()}`;
    recordAudit(req.demoSandbox.data, req.demoUser, 'intelligence_review', 'knowledge_fact', req.body?.targetId, `Decision: ${req.body?.decision || 'accepted'}`);
    res.status(201).json({ review: { id, createdAt: new Date().toISOString() } });
  });

  // --- Parity: Admin Intelligence Control Plane ---
  router.get('/admin/intelligence/settings', requireDemoRole('admin'), (req, res) => {
    res.json({
      settings: req.demoSandbox.data.intelligenceSettings,
      embeddingStatus: { provider: 'demo_deterministic', configured: true, mode: 'simulated' },
    });
  });
  router.patch('/admin/intelligence/settings', requireDemoRole('admin'), (req, res) => {
    req.demoSandbox.data.intelligenceSettings = {
      ...req.demoSandbox.data.intelligenceSettings,
      ...(req.body || {}),
    };
    res.json({
      settings: req.demoSandbox.data.intelligenceSettings,
      embeddingStatus: { provider: 'demo_deterministic', configured: true, mode: 'simulated' },
    });
  });
  router.get('/admin/intelligence/metrics', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    const completedJobs = data.syncJobs.filter((j) => j.status === 'completed').length;
    const partialJobs = data.syncJobs.filter((j) => j.status === 'partially_completed').length;
    const failedJobs = data.syncJobs.filter((j) => j.status === 'failed').length;
    res.json({
      metrics: {
        totalApplications: data.applications.length,
        totalDocuments: Object.values(data.sourceDocumentsByApp).reduce((s, arr) => s + arr.length, 0),
        totalJobs: data.syncJobs.length,
        completedJobs,
        partialJobs,
        failedJobs,
        openConflicts: Object.values(data.intelligenceByApp).reduce((s, i) => s + i.conflicts.length, 0),
        openGaps: Object.values(data.intelligenceByApp).reduce((s, i) => s + i.gaps.length, 0),
        totalAiCostUsd: 0,
      },
      embeddingStatus: { provider: 'demo_deterministic', configured: true, mode: 'simulated' },
      schedulerMode: 'sandbox-virtual-clock',
    });
  });
  router.get('/admin/intelligence/jobs', requireDemoRole('admin'), (req, res) => {
    const status = cleanString(String(req.query.status || ''), 32);
    const jobs = req.demoSandbox.data.syncJobs.filter((j) => !status || j.status === status);
    res.json({ jobs });
  });
  router.post('/admin/intelligence/jobs/:id/retry', requireDemoRole('admin'), (req, res) => {
    const existing = req.demoSandbox.data.syncJobs.find((j) => j.id === req.params.id);
    if (!existing) {
      sendProblem(req, res, { status: 404, detail: 'Job not found.' });
      return;
    }
    const retried = runSimulatedPipelineSync(req.demoSandbox.data, existing.applicationId, {
      actorName: `${req.demoUser.name} (retry)`,
      simulateFailure: false,
    });
    res.json({ job: retried });
  });
  router.post('/admin/intelligence/jobs/:id/cancel', requireDemoRole('admin'), (req, res) => {
    const existing = req.demoSandbox.data.syncJobs.find((j) => j.id === req.params.id);
    if (existing) existing.status = 'cancelled';
    res.json({ job: existing });
  });
  router.post('/admin/intelligence/run-scheduler', requireDemoRole('admin'), (req, res) => {
    const data = req.demoSandbox.data;
    let count = 0;
    for (const app of data.applications.slice(0, 4)) {
      runSimulatedPipelineSync(data, app.id, { actorName: 'daily_scheduler (demo)' });
      count += 1;
    }
    res.json({ triggered: true, jobsEnqueued: count });
  });
  router.get('/admin/intelligence/evaluations', requireDemoRole('admin'), (req, res) => {
    res.json({ evaluations: req.demoSandbox.data.evaluations });
  });
  router.post('/admin/intelligence/evaluate', requireDemoRole('admin'), (req, res) => {
    const ev = {
      id: `eval_demo_${Date.now()}`,
      suiteName: 'Experience Lab Citation & Grounding Suite',
      runBy: req.demoUser.name,
      totalCases: 12,
      passedCases: 12,
      metrics: { citationAccuracy: 1.0, schemaValidRate: 1.0, note: 'Simulated deterministic evaluation.' },
      createdAt: new Date().toISOString(),
    };
    req.demoSandbox.data.evaluations.unshift(ev);
    res.json({ evaluation: ev });
  });
  router.get('/admin/intelligence/adapters', requireDemoRole('admin'), (_req, res) => {
    res.json({
      adapters: [
        { name: 'Sandbox Store', configured: true, status: 'active', mode: 'in_memory_isolated' },
        { name: 'Mock Jira Connector', configured: true, status: 'active', mode: 'synthetic_demo' },
        { name: 'Mock Confluence Connector', configured: true, status: 'active', mode: 'synthetic_demo' },
        { name: 'Demo AI Adapter', configured: true, status: 'active', mode: 'simulated_deterministic' },
      ],
      embeddingStatus: { provider: 'demo_deterministic', configured: true, mode: 'simulated' },
    });
  });
  router.get('/admin/intelligence/audit', requireDemoRole('admin'), (req, res) => {
    res.json({ events: req.demoSandbox.data.auditEvents });
  });

  return router;
}
