/**
 * Veritas Experience Lab — Isolated Per-Visitor Sandbox & Demo Session Service.
 *
 * Zero Trust guarantees:
 * - Short-lived HMAC-signed session tokens prefixed `vlab_` (distinct issuer & audience).
 * - Enterprise auth rejects `vlab_` tokens; Demo BFF rejects enterprise tokens.
 * - Each visitor receives an independent `sandboxId` with isolated cloned state.
 * - All personas within one visitor's sandbox share that sandbox's data;
 *   other visitors can never read or mutate another visitor's sandbox.
 * - Automatic expiration & periodic cleanup + max active sandbox quota.
 */
import crypto from 'node:crypto';
import {
  DEMO_AUDIENCE,
  DEMO_DEFAULT_TTL_MS,
  DEMO_ISSUER,
  DEMO_MAX_SANDBOXES,
  DEMO_PERSONA_BY_ID,
  DEMO_TOKEN_PREFIX,
} from '../../packages/demo-contracts/index.mjs';
import { generateDemoSandboxData } from '../../packages/demo-fixtures/index.mjs';
import { DEMO_SCENARIO_MAP } from '../../packages/demo-scenarios/index.mjs';

// Ephemeral per-process HMAC secret if not supplied via env (never logged, never sent to client)
const DEMO_SIGNING_SECRET =
  process.env.VERITAS_DEMO_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

const sandboxes = new Map(); // sandboxId -> { id, data, createdAt, expiresAt, lastSeenAt }
const sessions = new Map();  // tokenHash -> { sandboxId, personaId, expiresAt, createdAt }

function signPayload(b64Payload) {
  return crypto
    .createHmac('sha256', DEMO_SIGNING_SECRET)
    .update(`${DEMO_ISSUER}:${DEMO_AUDIENCE}:${b64Payload}`)
    .digest('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function mintDemoToken(sandboxId, personaId, expiresAt) {
  const payload = {
    iss: DEMO_ISSUER,
    aud: DEMO_AUDIENCE,
    sid: sandboxId,
    pid: personaId,
    exp: expiresAt,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = signPayload(b64);
  return `${DEMO_TOKEN_PREFIX}${b64}.${sig}`;
}

export function isDemoToken(token) {
  return typeof token === 'string' && token.startsWith(DEMO_TOKEN_PREFIX);
}

export function verifyDemoToken(token) {
  if (!isDemoToken(token)) return null;
  const raw = token.slice(DEMO_TOKEN_PREFIX.length);
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const b64 = raw.slice(0, dot);
  const providedSig = raw.slice(dot + 1);
  const expectedSig = signPayload(b64);
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  let payload;
  try {
    payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (payload.iss !== DEMO_ISSUER || payload.aud !== DEMO_AUDIENCE) return null;
  if (typeof payload.exp !== 'number' || Date.now() >= payload.exp) return null;

  const session = sessions.get(hashToken(token));
  if (!session || Date.now() >= session.expiresAt) return null;
  const sandbox = sandboxes.get(session.sandboxId);
  if (!sandbox || Date.now() >= sandbox.expiresAt) return null;
  const persona = DEMO_PERSONA_BY_ID.get(session.personaId);
  if (!persona) return null;

  sandbox.lastSeenAt = Date.now();
  return {
    sandbox,
    persona,
    session,
    tokenHash: hashToken(token),
    user: {
      id: persona.userId,
      name: persona.name,
      email: persona.email,
      role: persona.role,
      title: persona.title,
      specialties:
        persona.role === 'team_member'
          ? ['performance', 'resilience', 'e2e']
          : persona.role === 'reviewer'
            ? ['e2e', 'performance', 'resilience', 'security', 'cadf', 'client_implementation']
            : [],
      active: true,
    },
  };
}

export function cleanupExpiredSandboxes() {
  const now = Date.now();
  let removedSandboxes = 0;
  let removedSessions = 0;
  for (const [sid, sb] of sandboxes.entries()) {
    if (now >= sb.expiresAt) {
      sandboxes.delete(sid);
      removedSandboxes += 1;
    }
  }
  for (const [th, sess] of sessions.entries()) {
    if (now >= sess.expiresAt || !sandboxes.has(sess.sandboxId)) {
      sessions.delete(th);
      removedSessions += 1;
    }
  }
  return { removedSandboxes, removedSessions };
}

function evictOldestIfNeeded() {
  cleanupExpiredSandboxes();
  while (sandboxes.size >= DEMO_MAX_SANDBOXES) {
    let oldestId = null;
    let oldestSeen = Infinity;
    for (const [id, sb] of sandboxes.entries()) {
      if (sb.lastSeenAt < oldestSeen) {
        oldestSeen = sb.lastSeenAt;
        oldestId = id;
      }
    }
    if (!oldestId) break;
    sandboxes.delete(oldestId);
  }
}

export function createDemoSession({
  personaId = 'reviewer',
  scenarioId = 'healthy',
  profile = 'standard',
  templateSettings = null,
  templateTracks = null,
  templateQuestions = null,
} = {}) {
  const persona = DEMO_PERSONA_BY_ID.get(personaId) || DEMO_PERSONA_BY_ID.get('reviewer');
  const scenario = DEMO_SCENARIO_MAP.get(scenarioId)?.id || 'healthy';

  evictOldestIfNeeded();

  const sandboxId = `sb_${crypto.randomBytes(12).toString('hex')}`;
  const now = Date.now();
  const expiresAt = now + DEMO_DEFAULT_TTL_MS;

  const data = generateDemoSandboxData({
    profile,
    scenarioId: scenario,
    baseNowMs: now,
    templateSettings,
    templateTracks,
    templateQuestions,
  });

  sandboxes.set(sandboxId, {
    id: sandboxId,
    data,
    createdAt: now,
    expiresAt,
    lastSeenAt: now,
    templates: { templateSettings, templateTracks, templateQuestions },
  });

  const token = mintDemoToken(sandboxId, persona.id, expiresAt);
  sessions.set(hashToken(token), { sandboxId, personaId: persona.id, createdAt: now, expiresAt });

  return {
    token,
    sandboxId,
    persona,
    user: {
      id: persona.userId,
      name: persona.name,
      email: persona.email,
      role: persona.role,
      title: persona.title,
      specialties: persona.role === 'team_member' ? ['performance', 'resilience', 'e2e'] : [],
      active: true,
    },
    scenarioId: scenario,
    profile: data.profile,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function switchDemoPersona(currentTokenHash, sandbox, nextPersonaId) {
  const persona = DEMO_PERSONA_BY_ID.get(nextPersonaId);
  if (!persona) return null;
  const now = Date.now();
  const expiresAt = Math.min(sandbox.expiresAt, now + DEMO_DEFAULT_TTL_MS);
  // Rotate token on persona switch so old persona token cannot be replayed
  sessions.delete(currentTokenHash);
  const token = mintDemoToken(sandbox.id, persona.id, expiresAt);
  sessions.set(hashToken(token), { sandboxId: sandbox.id, personaId: persona.id, createdAt: now, expiresAt });
  sandbox.data.auditEvents.unshift({
    id: `aud_demo_${Date.now()}`,
    actorName: persona.name,
    actorRole: persona.role,
    action: 'demo_persona_switch',
    resourceType: 'demo_session',
    resourceId: persona.id,
    outcome: 'ok',
    detail: `Switched demo persona to ${persona.displayName}.`,
    createdAt: new Date(now).toISOString(),
  });
  return {
    token,
    persona,
    user: {
      id: persona.userId,
      name: persona.name,
      email: persona.email,
      role: persona.role,
      title: persona.title,
      specialties: persona.role === 'team_member' ? ['performance', 'resilience', 'e2e'] : [],
      active: true,
    },
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function resetDemoSandbox(sandbox, { scenarioId, profile } = {}) {
  const nextScenario = DEMO_SCENARIO_MAP.get(scenarioId)?.id || sandbox.data.scenarioId || 'healthy';
  const nextProfile = profile || sandbox.data.profile || 'standard';
  sandbox.data = generateDemoSandboxData({
    profile: nextProfile,
    scenarioId: nextScenario,
    baseNowMs: Date.now(),
    templateSettings: sandbox.templates?.templateSettings,
    templateTracks: sandbox.templates?.templateTracks,
    templateQuestions: sandbox.templates?.templateQuestions,
  });
  sandbox.lastSeenAt = Date.now();
  return sandbox.data;
}

export function destroyDemoSession(tokenHash) {
  const sess = sessions.get(tokenHash);
  if (sess) {
    sessions.delete(tokenHash);
  }
}

export function getDemoStats() {
  cleanupExpiredSandboxes();
  return {
    activeSandboxes: sandboxes.size,
    activeSessions: sessions.size,
    maxSandboxes: DEMO_MAX_SANDBOXES,
  };
}

const cleanupTimer = setInterval(cleanupExpiredSandboxes, 5 * 60 * 1000);
if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();
