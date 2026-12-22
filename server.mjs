import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import {
  computeSessionExpiryIso,
  extractBearerToken,
  generateSessionToken,
  getAuthSecuritySummary,
  getEnvAdminPasscode,
  hashPassword,
  hashSessionToken,
  isDemoMode,
  isInternalRole,
  isSourceAuthorizationConfigured,
  validatePasswordInput,
  verifyPasscodeConstantTime,
  verifyPassword,
} from './backend/authService.mjs';
import {
  createRateLimiter,
  validatePublicFollowUpsRequest,
  validatePublicIntakeSubmission,
} from './backend/intakeValidation.mjs';
import { generateAiFollowUps, getLiteLlmStatus } from './backend/litellmService.mjs';
import {
  computeMcpStatus,
  generateKnowledgeBase,
  validateSafeOutboundUrl,
} from './backend/mcpKnowledgeService.mjs';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PYTHON_SERVICE_PATH = path.join(__dirname, 'backend', 'db_service.py');
const PORT = Number(process.env.PORT || 3000);

const VALID_CATEGORIES = new Set(['e2e', 'performance', 'resilience', 'security']);
const CATEGORY_LABELS = {
  e2e: 'End-to-End Systems Testing',
  performance: 'Performance & Load Testing',
  resilience: 'Resilience & Chaos Engineering',
  security: 'Security & Penetration Audit',
};
const VALID_PRIORITIES = new Set(['P0 - Critical', 'P1 - High', 'P2 - Standard']);
const VALID_COORD_STATUSES = new Set([
  'On Track',
  'Waiting on Team',
  'Environment Blocked',
  'Ready for Sign-Off',
]);
const VALID_VERDICTS = new Set(['Pass', 'Conditional Pass', 'Fail']);
const VALID_ROLES = new Set(['submitter', 'reviewer', 'team_member', 'admin']);

function cleanString(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function callPythonDb(action, payload = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [PYTHON_SERVICE_PATH], {
      cwd: __dirname,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      reject(err);
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `Python service exited with code ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        if (!parsed.ok) {
          const dbErr = new Error(parsed.error || 'Database operation failed');
          if (parsed.statusCode) {
            dbErr.statusCode = Number(parsed.statusCode);
          }
          reject(dbErr);
          return;
        }
        resolve(parsed);
      } catch (err) {
        reject(new Error(`Invalid JSON from Python service: ${err.message}`));
      }
    });

    child.stdin.write(JSON.stringify({ action, payload }));
    child.stdin.end();
  });
}

function stateScope(user) {
  return {
    demoMode: isDemoMode(),
    viewerId: user?.id || null,
    viewerRole: user?.role || null,
  };
}

function sanitizeAnswersObject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  for (const [key, val] of Object.entries(raw).slice(0, 120)) {
    const safeKey = cleanString(key, 64);
    if (!safeKey) continue;
    if (typeof val === 'boolean') {
      clean[safeKey] = val;
    } else if (typeof val === 'string') {
      clean[safeKey] = val.slice(0, 2000);
    } else if (Array.isArray(val)) {
      clean[safeKey] = val
        .filter((item) => typeof item === 'string')
        .map((item) => item.slice(0, 200))
        .slice(0, 20);
    }
  }
  return clean;
}

function sanitizeAiFollowUps(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const items = Array.isArray(raw.items)
    ? raw.items
        .slice(0, 10)
        .map((i) => ({
          id: cleanString(i?.id || '', 64),
          label: cleanString(i?.label || '', 240),
          reason: cleanString(i?.reason || '', 280),
          answer: cleanString(i?.answer || '', 1500),
        }))
        .filter((i) => i.id && i.label)
    : [];
  if (items.length === 0) return undefined;
  return {
    mode: raw.mode === 'litellm' ? 'litellm' : 'mock_fallback',
    fallbackUsed: Boolean(raw.fallbackUsed),
    model: cleanString(raw.model || 'unknown', 120),
    generatedAt: cleanString(raw.generatedAt || new Date().toISOString(), 40),
    reviewerBrief: cleanString(raw.reviewerBrief || '', 600),
    items,
  };
}

function sanitizeExecutionReport(raw, actorName) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'Execution report must be an object.' };
  }
  const verdict = VALID_VERDICTS.has(raw.verdict) ? raw.verdict : null;
  if (!verdict) {
    return { error: 'Report verdict must be Pass, Conditional Pass, or Fail.' };
  }
  const findings = raw.findings && typeof raw.findings === 'object' ? raw.findings : {};
  const count = (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 9999 ? n : 0;
  };
  return {
    value: {
      verdict,
      summary: cleanString(raw.summary || '', 3000),
      observedMetrics: cleanString(raw.observedMetrics || '', 2000),
      recommendations: cleanString(raw.recommendations || '', 2000),
      findings: {
        critical: count(findings.critical),
        high: count(findings.high),
        medium: count(findings.medium),
        low: count(findings.low),
      },
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    },
  };
}

async function resolveSessionUser(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const res = await callPythonDb('get_session_user', { tokenHash });
  const user = res.data?.user;
  if (!user || !isInternalRole(user.role)) return null;
  return { user, expiresAt: res.data.expiresAt, tokenHash };
}

async function requireAuth(req, res, next) {
  try {
    const session = await resolveSessionUser(req);
    if (!session) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    if (!isInternalRole(session.user.role)) {
      res.status(403).json({
        error: 'Portal sign-in is restricted to admins, reviewers, and team members.',
      });
      return;
    }
    req.authUser = session.user;
    req.authTokenHash = session.tokenHash;
    req.authExpiresAt = session.expiresAt;
    next();
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Unable to verify session.' });
  }
}

function requireRole(...allowedRoles) {
  const roleSet = new Set(allowedRoles);
  return (req, res, next) => {
    if (!req.authUser || !roleSet.has(req.authUser.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

async function createSessionForUser(userId) {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = computeSessionExpiryIso(12);
  await callPythonDb('create_session', {
    tokenHash,
    userId,
    expiresAt,
  });
  return { token, expiresAt };
}

function clientRateKey(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function sendRateLimited(res, retryAfterSec) {
  res.setHeader('Retry-After', String(retryAfterSec));
  res.status(429).json({
    error: `Too many requests. Please wait ${retryAfterSec} seconds and try again.`,
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Tightly bounded payload limit on unauthenticated public intake endpoints
  app.use('/api/public/intake', express.json({ limit: '128kb' }));
  app.use(express.json({ limit: '1mb' }));

  // Handle oversized/malformed JSON bodies cleanly without stack traces
  app.use((err, _req, res, next) => {
    if (err && (err.type === 'entity.too.large' || err.status === 413)) {
      res.status(413).json({ error: 'Submission payload is too large.' });
      return;
    }
    if (err && err instanceof SyntaxError && err.status === 400) {
      res.status(400).json({ error: 'Malformed JSON payload.' });
      return;
    }
    next(err);
  });

  const publicConfigLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxPerKey: 120,
    maxGlobal: 600,
  });
  const publicFollowUpsLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxPerKey: 12,
    maxGlobal: 60,
  });
  const publicSubmitLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxPerKey: 10,
    maxGlobal: 60,
  });
  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxPerKey: 15,
    maxGlobal: 120,
  });

  // Initialize SQLite schema and safe reversible migrations on boot
  try {
    await callPythonDb('get_state', { demoMode: isDemoMode() });
  } catch (err) {
    console.error('Failed to initialize SQLite via Python service:', err?.message || err);
  }

  // --- Narrowly scoped unauthenticated public intake endpoints ---
  // Exposes ONLY portal form config, visible questions, safe follow-up suggestions, and request submission.
  // Never exposes users, emails, existing requests, admin/reviewer/team tools, MCP settings, or secrets.

  app.get('/api/public/intake/config', async (req, res) => {
    const rate = publicConfigLimiter(clientRateKey(req));
    if (!rate.ok) {
      sendRateLimited(res, rate.retryAfterSec);
      return;
    }
    try {
      const [configRes, llmRes] = await Promise.all([
        callPythonDb('get_public_intake_config'),
        callPythonDb('get_litellm_settings'),
      ]);
      const aiFull = getLiteLlmStatus(llmRes.data);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        settings: configRes.data.settings,
        questions: configRes.data.questions,
        aiStatus: {
          enabled: aiFull.enabled,
          mode: aiFull.mode,
          configured: aiFull.configured,
          mockFallbackEnabled: aiFull.mockFallbackEnabled,
          maxQuestions: aiFull.maxQuestions,
        },
        demoMode: isDemoMode(),
      });
    } catch (err) {
      res.status(500).json({ error: 'Unable to load intake form configuration.' });
    }
  });

  app.post('/api/public/intake/follow-ups', async (req, res) => {
    const rate = publicFollowUpsLimiter(clientRateKey(req));
    if (!rate.ok) {
      sendRateLimited(res, rate.retryAfterSec);
      return;
    }
    try {
      const [configRes, llmRes] = await Promise.all([
        callPythonDb('get_public_intake_config'),
        callPythonDb('get_litellm_settings'),
      ]);
      const checked = validatePublicFollowUpsRequest(
        req.body,
        configRes.data.settings,
        configRes.data.questions,
      );
      if (!checked.ok) {
        res.status(checked.statusCode).json({ error: checked.error });
        return;
      }
      const result = await generateAiFollowUps(checked.value, llmRes.data);
      // Strip internal env var names or upstream host details from public fallback notices
      const publicFallbackReason = result.fallbackUsed
        ? 'AI follow-up service is currently unavailable. Showing contextual sample follow-up questions instead.'
        : null;
      res.json({
        mode: result.mode,
        fallbackUsed: Boolean(result.fallbackUsed),
        fallbackReason: publicFallbackReason,
        model: result.mode === 'litellm' ? 'configured-model' : 'sample-fallback',
        generatedAt: result.generatedAt,
        reviewerBrief: result.reviewerBrief,
        questions: result.questions,
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) === 503 ? 503 : 502;
      res.status(statusCode).json({
        error:
          statusCode === 503
            ? 'AI follow-up suggestions are currently unavailable. You can submit your request normally.'
            : 'Unable to generate follow-up questions right now. You can submit your request normally.',
      });
    }
  });

  app.post('/api/public/intake/requests', async (req, res) => {
    const rate = publicSubmitLimiter(clientRateKey(req));
    if (!rate.ok) {
      sendRateLimited(res, rate.retryAfterSec);
      return;
    }
    try {
      const configRes = await callPythonDb('get_public_intake_config');
      const checked = validatePublicIntakeSubmission(
        req.body,
        configRes.data.settings,
        configRes.data.questions,
      );
      if (!checked.ok) {
        res.status(checked.statusCode).json({ error: checked.error });
        return;
      }
      const created = await callPythonDb('create_public_request', checked.value);
      res.status(201).json({
        createdId: created.createdId,
        submittedAt: created.createdAt,
        category: checked.value.category,
        status: 'submitted',
        trackingNote:
          'Save this reference ID for your records. Because intake submission does not require an account, status updates and follow-up changes are handled directly with the Internal Testing Reviewer team using your contact email.',
      });
    } catch (err) {
      const code = Number(err?.statusCode) || 400;
      res.status(code).json({ error: err?.message || 'Unable to submit intake request.' });
    }
  });

  // --- Public health & auth status endpoints ---

  app.get('/api/health', async (_req, res) => {
    try {
      await callPythonDb('get_auth_bootstrap_status');
      res.json({ ok: true, engine: 'mjs+python+sqlite', demoMode: isDemoMode() });
    } catch (err) {
      res.status(500).json({ ok: false, error: err?.message || 'Database error' });
    }
  });

  app.get('/api/auth/status', async (req, res) => {
    try {
      const [session, bootstrapRes] = await Promise.all([
        resolveSessionUser(req),
        callPythonDb('get_auth_bootstrap_status'),
      ]);
      const security = getAuthSecuritySummary();
      const hasClaimedAdmin = Boolean(bootstrapRes.data?.hasClaimedAdmin);
      const needsAdminClaim = !security.envPasscodeConfigured && !hasClaimedAdmin;

      res.json({
        authenticated: Boolean(session?.user),
        user: session?.user || null,
        expiresAt: session?.expiresAt || null,
        needsAdminClaim,
        primaryAdminEmail: needsAdminClaim
          ? bootstrapRes.data?.primaryAdmin?.email || null
          : null,
        ...security,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to check auth status.' });
    }
  });

  app.post('/api/auth/claim-admin', async (req, res) => {
    try {
      if (getEnvAdminPasscode()) {
        res.status(403).json({
          error: 'First-run admin claim is disabled because VERITAS_ADMIN_PASSCODE is configured on the server.',
        });
        return;
      }
      const pwCheck = validatePasswordInput(req.body?.password);
      if (!pwCheck.ok) {
        res.status(400).json({ error: pwCheck.error });
        return;
      }
      const { hash, salt } = hashPassword(pwCheck.value);
      const claimRes = await callPythonDb('claim_admin_password', {
        passwordHash: hash,
        salt,
      });
      const adminUser = claimRes.data;
      const { token, expiresAt } = await createSessionForUser(adminUser.id);
      res.status(201).json({ token, user: adminUser, expiresAt });
    } catch (err) {
      const code = Number(err?.statusCode) || 500;
      res.status(code).json({ error: err?.message || 'Unable to claim admin account.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const rate = loginLimiter(clientRateKey(req));
    if (!rate.ok) {
      sendRateLimited(res, rate.retryAfterSec);
      return;
    }
    try {
      const email = cleanString(req.body?.email || '', 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const lookupRes = await callPythonDb('get_user_by_email', { email });
      const entry = lookupRes.data;
      if (!entry || !entry.user || !entry.user.active || !isInternalRole(entry.user.role)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const envPasscode = getEnvAdminPasscode();
      let verified = false;
      if (entry.user.role === 'admin' && envPasscode) {
        verified = verifyPasscodeConstantTime(password, envPasscode);
      } else if (entry.credential) {
        verified = verifyPassword(
          password,
          entry.credential.passwordHash,
          entry.credential.salt,
        );
      }

      if (!verified) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const { token, expiresAt } = await createSessionForUser(entry.user.id);
      res.json({ token, user: entry.user, expiresAt });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to sign in.' });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      const token = extractBearerToken(req);
      if (token) {
        await callPythonDb('delete_session', { tokenHash: hashSessionToken(token) });
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to sign out.' });
    }
  });

  app.post('/api/auth/set-password', requireAuth, async (req, res) => {
    try {
      const targetUserId = cleanString(req.body?.userId || req.authUser.id, 64);
      const isSelf = targetUserId === req.authUser.id;
      const isAdmin = req.authUser.role === 'admin';
      if (!isSelf && !isAdmin) {
        res.status(403).json({ error: 'Only an admin can set another user’s password.' });
        return;
      }

      const pwCheck = validatePasswordInput(req.body?.password);
      if (!pwCheck.ok) {
        res.status(400).json({ error: pwCheck.error });
        return;
      }

      // If a non-admin updates their own password, require their current password
      if (isSelf && !isAdmin) {
        const currentPw = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        const lookupRes = await callPythonDb('get_user_by_email', { email: req.authUser.email });
        const cred = lookupRes.data?.credential;
        if (!cred || !verifyPassword(currentPw, cred.passwordHash, cred.salt)) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
      }

      const { hash, salt } = hashPassword(pwCheck.value);
      await callPythonDb('set_user_password', {
        userId: targetUserId,
        passwordHash: hash,
        salt,
        revokeSessions: !isSelf,
      });

      const stateRes = isAdmin
        ? await callPythonDb('get_state', stateScope(req.authUser))
        : null;
      res.json({ ok: true, ...(stateRes ? { state: stateRes.data } : {}) });
    } catch (err) {
      const code = Number(err?.statusCode) || 400;
      res.status(code).json({ error: err?.message || 'Unable to update password.' });
    }
  });

  // --- Authenticated Portal State & Requests ---

  app.get('/api/portal', requireAuth, async (req, res) => {
    try {
      const result = await callPythonDb('get_state', stateScope(req.authUser));
      res.json(result.data);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to load portal state.' });
    }
  });

  app.post('/api/requests', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const body = req.body || {};
      const title = cleanString(body.title, 180);
      const applicationName = cleanString(body.applicationName, 140);
      const businessUnit = cleanString(body.businessUnit, 120);
      const category = cleanString(body.category, 32).toLowerCase();
      const priority = cleanString(body.priority, 32);
      const targetReleaseDate = cleanString(body.targetReleaseDate, 32);
      const environment = cleanString(body.environment, 100);

      if (!title || !applicationName || !businessUnit || !environment || !targetReleaseDate) {
        res.status(400).json({
          error: 'Title, application name, business unit, environment, and target release date are required.',
        });
        return;
      }
      if (!VALID_CATEGORIES.has(category)) {
        res.status(400).json({ error: 'Invalid testing track category.' });
        return;
      }
      if (!VALID_PRIORITIES.has(priority)) {
        res.status(400).json({ error: 'Invalid priority level.' });
        return;
      }

      // Derive submitter identity strictly from the server-verified session
      const result = await callPythonDb('create_request', {
        ...stateScope(req.authUser),
        title,
        applicationName,
        businessUnit,
        category,
        categoryLabel: CATEGORY_LABELS[category],
        priority,
        targetReleaseDate,
        environment,
        submitterId: req.authUser.id,
        submitterName: req.authUser.name,
        submitterEmail: req.authUser.email,
        answers: sanitizeAnswersObject(body.answers),
        aiFollowUps: sanitizeAiFollowUps(body.aiFollowUps),
      });

      res.status(201).json({ createdId: result.createdId, state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to create request.' });
    }
  });

  app.patch('/api/requests/:id', requireAuth, async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const actor = req.authUser;
      const body = req.body || {};

      const existingRes = await callPythonDb('get_request_by_id', {
        id: reqId,
        demoMode: isDemoMode(),
      });
      const existing = existingRes.data;
      const update = {
        ...stateScope(actor),
        id: reqId,
      };
      const desiredStatus = body.status !== undefined ? cleanString(body.status, 32) : existing.status;

      if (actor.role === 'submitter') {
        if (existing.submitterId !== actor.id) {
          res.status(403).json({ error: 'You can only modify your own requests.' });
          return;
        }
        if (existing.status !== 'changes_requested') {
          res.status(403).json({
            error: 'Requests can only be edited by the submitter while changes are requested.',
          });
          return;
        }
        if (desiredStatus !== 'submitted' && desiredStatus !== 'changes_requested') {
          res.status(403).json({ error: 'Submitters may only resubmit requests for review.' });
          return;
        }
        update.status = desiredStatus;
        if (body.title !== undefined) update.title = cleanString(body.title, 180) || existing.title;
        if (body.applicationName !== undefined) update.applicationName = cleanString(body.applicationName, 140) || existing.applicationName;
        if (body.businessUnit !== undefined) update.businessUnit = cleanString(body.businessUnit, 120) || existing.businessUnit;
        if (body.environment !== undefined) update.environment = cleanString(body.environment, 100) || existing.environment;
        if (body.targetReleaseDate !== undefined) update.targetReleaseDate = cleanString(body.targetReleaseDate, 32) || existing.targetReleaseDate;
        if (body.priority !== undefined && VALID_PRIORITIES.has(body.priority)) update.priority = body.priority;
        if (body.answers !== undefined) update.answers = sanitizeAnswersObject(body.answers);
        if (body.aiFollowUps !== undefined) update.aiFollowUps = sanitizeAiFollowUps(body.aiFollowUps);
        update.activityEvent = {
          actorName: actor.name,
          actorRole: actor.role,
          action: cleanString(body.activityEvent?.action || 'Resubmitted updated request', 200),
          comment: cleanString(body.activityEvent?.comment || '', 600) || undefined,
        };
      } else if (actor.role === 'reviewer' || actor.role === 'admin') {
        const allowedReviewerStatuses = new Set([
          'submitted',
          'under_review',
          'changes_requested',
          'assigned',
          'in_progress',
          'completed',
          'rejected',
        ]);
        if (!allowedReviewerStatuses.has(desiredStatus)) {
          res.status(400).json({ error: 'Invalid request status.' });
          return;
        }
        update.status = desiredStatus;
        update.reviewerId = actor.id;
        update.reviewerName = actor.name;
        if (body.reviewerNotes !== undefined) {
          update.reviewerNotes = cleanString(body.reviewerNotes, 1500);
        }
        if (desiredStatus === 'assigned' || body.assigneeId !== undefined) {
          const targetAssigneeId = cleanString(body.assigneeId || '', 64);
          if (desiredStatus === 'assigned' && !targetAssigneeId) {
            res.status(400).json({ error: 'An active team member must be selected when assigning.' });
            return;
          }
          if (targetAssigneeId) {
            const userRes = await callPythonDb('get_user_by_id', { id: targetAssigneeId });
            const assignee = userRes.data;
            if (!assignee || !assignee.active || assignee.role !== 'team_member') {
              res.status(400).json({ error: 'Assignee must be an active team member.' });
              return;
            }
            update.assigneeId = assignee.id;
            update.assigneeName = assignee.name;
          }
        }
        if (body.dueDate !== undefined) update.dueDate = cleanString(body.dueDate, 32) || null;
        if (body.coordinationStatus !== undefined && VALID_COORD_STATUSES.has(body.coordinationStatus)) {
          update.coordinationStatus = body.coordinationStatus;
        }
        if (body.nextStep !== undefined) update.nextStep = cleanString(body.nextStep, 500);
        update.activityEvent = {
          actorName: actor.name,
          actorRole: actor.role,
          action: cleanString(body.activityEvent?.action || `Updated request status to ${desiredStatus}`, 200),
          comment: cleanString(body.activityEvent?.comment || body.reviewerNotes || '', 600) || undefined,
        };
      } else if (actor.role === 'team_member') {
        if (existing.assigneeId !== actor.id) {
          res.status(403).json({ error: 'You can only update requests assigned to you.' });
          return;
        }
        if (!new Set(['assigned', 'in_progress', 'completed']).has(desiredStatus)) {
          res.status(403).json({ error: 'Assignees may only move tasks between assigned, in progress, and completed.' });
          return;
        }
        update.status = desiredStatus;
        if (body.coordinationStatus !== undefined) {
          if (!VALID_COORD_STATUSES.has(body.coordinationStatus)) {
            res.status(400).json({ error: 'Invalid coordination status.' });
            return;
          }
          update.coordinationStatus = body.coordinationStatus;
        }
        if (body.nextStep !== undefined) update.nextStep = cleanString(body.nextStep, 500);
        if (body.executionReport !== undefined) {
          const repCheck = sanitizeExecutionReport(body.executionReport, actor.name);
          if (repCheck.error) {
            res.status(400).json({ error: repCheck.error });
            return;
          }
          update.executionReport = repCheck.value;
        }
        update.activityEvent = {
          actorName: actor.name,
          actorRole: actor.role,
          action: cleanString(body.activityEvent?.action || `Updated assigned task (${desiredStatus})`, 200),
          comment: cleanString(body.activityEvent?.comment || '', 600) || undefined,
        };
      } else {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const result = await callPythonDb('update_request', update);

      // Automatically prepare request knowledge base when reviewer assigns a request
      if (desiredStatus === 'assigned' && existing.status !== 'assigned') {
        try {
          const [mcpRes, connRes, llmRes, updatedReqRes] = await Promise.all([
            callPythonDb('get_mcp_settings'),
            callPythonDb('list_mcp_connections'),
            callPythonDb('get_litellm_settings'),
            callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() }),
          ]);
          if (mcpRes.data?.autoRunOnAssign && updatedReqRes.data) {
            const kb = await generateKnowledgeBase({
              request: updatedReqRes.data,
              mcpSettings: mcpRes.data,
              connections: connRes.data || [],
              litellmSettings: llmRes.data,
              demoMode: isDemoMode(),
            });
            await callPythonDb('save_knowledge_base', {
              requestId: reqId,
              knowledgeBase: kb,
            });
          }
        } catch (kbErr) {
          console.error('Auto KB generation skipped:', cleanString(kbErr?.message || 'error', 120));
        }
      }

      res.json({ state: result.data });
    } catch (err) {
      const code = Number(err?.statusCode) || 400;
      res.status(code).json({ error: err?.message || 'Unable to update request.' });
    }
  });

  // --- Admin-Only Question Builder, Settings & User Management ---

  app.put('/api/questions/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const result = await callPythonDb('upsert_question', {
        ...stateScope(req.authUser),
        question: { ...(req.body || {}), id: cleanString(req.params.id, 64) },
      });
      res.json({ state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to save question.' });
    }
  });

  app.post('/api/questions', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const question = { ...(req.body || {}) };
      if (!question.id) {
        question.id = `q-custom-${Date.now()}`;
      }
      const result = await callPythonDb('upsert_question', {
        ...stateScope(req.authUser),
        question,
      });
      res.status(201).json({ state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to create question.' });
    }
  });

  app.delete('/api/questions/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const result = await callPythonDb('delete_question', {
        ...stateScope(req.authUser),
        id: cleanString(req.params.id, 64),
      });
      res.json({ state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to delete question.' });
    }
  });

  app.post('/api/questions/reorder', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const result = await callPythonDb('reorder_questions', {
        ...stateScope(req.authUser),
        orderedIds: Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [],
      });
      res.json({ state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to reorder questions.' });
    }
  });

  app.put('/api/settings', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const result = await callPythonDb('update_settings', {
        ...stateScope(req.authUser),
        settings: req.body,
      });
      res.json({ state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to update portal settings.' });
    }
  });

  app.put('/api/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const role = cleanString(req.body?.role || '', 32);
      if (!VALID_ROLES.has(role)) {
        res.status(400).json({ error: 'Invalid user role.' });
        return;
      }
      const result = await callPythonDb('upsert_user', {
        ...stateScope(req.authUser),
        user: {
          ...(req.body || {}),
          id: cleanString(req.params.id, 64),
          name: cleanString(req.body?.name || '', 100),
          email: cleanString(req.body?.email || '', 160).toLowerCase(),
          role,
          title: cleanString(req.body?.title || '', 140),
        },
      });
      res.json({ state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to update user.' });
    }
  });

  app.post('/api/users', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const role = cleanString(req.body?.role || '', 32);
      const name = cleanString(req.body?.name || '', 100);
      const email = cleanString(req.body?.email || '', 160).toLowerCase();
      if (!name || !email || !VALID_ROLES.has(role)) {
        res.status(400).json({ error: 'Valid name, email, and role are required.' });
        return;
      }
      const user = {
        ...(req.body || {}),
        id: cleanString(req.body?.id || `usr-${Date.now()}`, 64),
        name,
        email,
        role,
        title: cleanString(req.body?.title || '', 140),
      };
      const result = await callPythonDb('upsert_user', {
        ...stateScope(req.authUser),
        user,
      });
      res.status(201).json({ state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to create user.' });
    }
  });

  // --- LiteLLM Runtime Settings & Follow-Ups ---

  app.get('/api/ai/status', requireAuth, async (_req, res) => {
    try {
      const settingsRes = await callPythonDb('get_litellm_settings');
      res.json(getLiteLlmStatus(settingsRes.data));
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to read AI status.' });
    }
  });

  app.get('/api/ai/settings', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const settingsRes = await callPythonDb('get_litellm_settings');
      res.json({
        settings: settingsRes.data,
        status: getLiteLlmStatus(settingsRes.data),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to read LiteLLM settings.' });
    }
  });

  app.put('/api/ai/settings', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const result = await callPythonDb('update_litellm_settings', {
        actorUserId: req.authUser.id,
        settings: req.body || {},
      });
      res.json({
        settings: result.data,
        status: getLiteLlmStatus(result.data),
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 400;
      res.status(statusCode).json({ error: err?.message || 'Unable to update LiteLLM settings.' });
    }
  });

  app.post('/api/ai/follow-ups', requireAuth, async (req, res) => {
    try {
      const settingsRes = await callPythonDb('get_litellm_settings');
      const result = await generateAiFollowUps(req.body || {}, settingsRes.data);
      res.json(result);
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 502;
      res.status(statusCode).json({ error: err?.message || 'Unable to generate follow-up questions.' });
    }
  });

  // --- MCP Settings & Connections Manager (Admin-only CRUD) ---

  app.get('/api/mcp/settings', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const [mcpRes, connRes] = await Promise.all([
        callPythonDb('get_mcp_settings'),
        callPythonDb('list_mcp_connections'),
      ]);
      const connections = connRes.data || [];
      res.json({
        settings: mcpRes.data,
        connections,
        status: computeMcpStatus(mcpRes.data, connections, isDemoMode()),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to read MCP settings.' });
    }
  });

  app.put('/api/mcp/settings', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      if (req.body?.mode === 'live_mcp' && !isSourceAuthorizationConfigured()) {
        // Admin may save settings, or keep fail-closed when real execution occurs; reject live activation if no source auth
        res.status(403).json({
          error:
            'Fail-closed policy: Live MCP execution cannot be activated until per-user Jira/Confluence source authorization is configured on the server.',
        });
        return;
      }

      const result = await callPythonDb('update_mcp_settings', {
        actorUserId: req.authUser.id,
        settings: req.body || {},
      });
      const connRes = await callPythonDb('list_mcp_connections');
      const connections = connRes.data || [];
      res.json({
        settings: result.data,
        connections,
        status: computeMcpStatus(result.data, connections, isDemoMode()),
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 400;
      res.status(statusCode).json({ error: err?.message || 'Unable to update MCP settings.' });
    }
  });

  app.get('/api/mcp/connections', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const [mcpRes, connRes] = await Promise.all([
        callPythonDb('get_mcp_settings'),
        callPythonDb('list_mcp_connections'),
      ]);
      const connections = connRes.data || [];
      res.json({
        connections,
        status: computeMcpStatus(mcpRes.data, connections, isDemoMode()),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to list MCP connections.' });
    }
  });

  async function saveMcpConnection(req, res, forcedId) {
    const payload = { ...(req.body || {}) };
    if (forcedId) payload.id = cleanString(forcedId, 64);

    // Validate outbound endpoint URL against private/loopback/metadata IPs
    const urlCheck = await validateSafeOutboundUrl(payload.endpointUrl);
    if (!urlCheck.ok) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }

    try {
      const [saveRes, mcpRes] = await Promise.all([
        callPythonDb('upsert_mcp_connection', {
          actorName: req.authUser.name,
          connection: {
            ...payload,
            endpointUrl: urlCheck.url.toString(),
          },
        }),
        callPythonDb('get_mcp_settings'),
      ]);
      const connections = saveRes.data || [];
      res.status(forcedId ? 200 : 201).json({
        id: saveRes.id,
        connections,
        status: computeMcpStatus(mcpRes.data, connections, isDemoMode()),
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 400;
      res.status(statusCode).json({ error: err?.message || 'Unable to save MCP connection.' });
    }
  }

  app.post('/api/mcp/connections', requireAuth, requireRole('admin'), (req, res) =>
    saveMcpConnection(req, res, null),
  );

  app.put('/api/mcp/connections/:id', requireAuth, requireRole('admin'), (req, res) =>
    saveMcpConnection(req, res, req.params.id),
  );

  app.delete('/api/mcp/connections/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const [delRes, mcpRes] = await Promise.all([
        callPythonDb('delete_mcp_connection', { id: cleanString(req.params.id, 64) }),
        callPythonDb('get_mcp_settings'),
      ]);
      const connections = delRes.data || [];
      res.json({
        connections,
        status: computeMcpStatus(mcpRes.data, connections, isDemoMode()),
      });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to delete MCP connection.' });
    }
  });

  // --- Assigned Request Knowledge Base (Reviewer, Admin, or Assigned Team Member) ---

  app.get('/api/requests/:id/knowledge-base', requireAuth, async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const [reqRes, mcpRes, connRes] = await Promise.all([
        callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() }),
        callPythonDb('get_mcp_settings'),
        callPythonDb('list_mcp_connections'),
      ]);
      const requestRecord = reqRes.data;
      const actor = req.authUser;
      const allowedRole =
        actor.role === 'admin' ||
        actor.role === 'reviewer' ||
        (actor.role === 'team_member' && requestRecord.assigneeId === actor.id);
      if (!allowedRole) {
        res.status(403).json({
          error:
            'Access restricted: only the assigned team member, reviewer, or admin can view this request knowledge base.',
        });
        return;
      }

      const kbRes = await callPythonDb('get_knowledge_base', { requestId: requestRecord.id });
      res.json({
        knowledgeBase: kbRes.data,
        mcpStatus: computeMcpStatus(mcpRes.data, connRes.data || [], isDemoMode()),
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      res.status(statusCode).json({ error: err?.message || 'Unable to load knowledge base.' });
    }
  });

  app.post('/api/requests/:id/knowledge-base/generate', requireAuth, async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const [reqRes, mcpRes, connRes, llmRes] = await Promise.all([
        callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() }),
        callPythonDb('get_mcp_settings'),
        callPythonDb('list_mcp_connections'),
        callPythonDb('get_litellm_settings'),
      ]);
      const requestRecord = reqRes.data;
      const actor = req.authUser;
      const allowedRole =
        actor.role === 'admin' ||
        actor.role === 'reviewer' ||
        (actor.role === 'team_member' && requestRecord.assigneeId === actor.id);
      if (!allowedRole) {
        res.status(403).json({
          error:
            'Access restricted: only the assigned team member, reviewer, or admin can generate this request knowledge base.',
        });
        return;
      }

      if (!['assigned', 'in_progress', 'completed'].includes(requestRecord.status)) {
        res.status(400).json({
          error: 'The MCP knowledge base runs only after a reviewer assigns this request.',
        });
        return;
      }

      const scenarioOverride =
        isDemoMode() && typeof req.body?.scenarioOverride === 'string'
          ? req.body.scenarioOverride
          : undefined;
      const kb = await generateKnowledgeBase({
        request: requestRecord,
        mcpSettings: mcpRes.data,
        connections: connRes.data || [],
        litellmSettings: llmRes.data,
        demoMode: isDemoMode(),
        scenarioOverride,
      });

      // Persist standard runs (skip overwriting saved KB during demo ad-hoc previews)
      if (!scenarioOverride) {
        await callPythonDb('save_knowledge_base', {
          requestId: requestRecord.id,
          knowledgeBase: kb,
        });
      }

      const mcpStatus = computeMcpStatus(mcpRes.data, connRes.data || [], isDemoMode());
      if (kb.status === 'auth_required') {
        res.status(403).json({
          error: kb.statusMessage,
          knowledgeBase: kb,
          mcpStatus,
        });
        return;
      }

      res.json({
        knowledgeBase: kb,
        mcpStatus,
        isPreview: Boolean(scenarioOverride),
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      res.status(statusCode).json({ error: err?.message || 'Unable to generate knowledge base.' });
    }
  });

  // --- Demo Reset (strictly locked to Admin + VERITAS_DEMO_MODE=true) ---

  app.post('/api/reset-demo', requireAuth, requireRole('admin'), async (_req, res) => {
    if (!isDemoMode()) {
      res.status(403).json({
        error: 'Demo reset is disabled outside explicit VERITAS_DEMO_MODE=true.',
      });
      return;
    }
    try {
      const result = await callPythonDb('reset_demo', { demoMode: true });
      res.json({ state: result.data });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      res.status(statusCode).json({ error: err?.message || 'Unable to reset demo data.' });
    }
  });

  const distDir = path.join(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Veritas NFT server listening on http://0.0.0.0:${PORT} (demoMode=${isDemoMode()})`);
  });
}

startServer();
