import crypto from 'node:crypto';

const SCRYPT_KEY_LEN = 64;
const DEFAULT_SESSION_HOURS = 12;
export const INTERNAL_ROLES = new Set(['admin', 'reviewer', 'team_member']);

export function isInternalRole(role) {
  return INTERNAL_ROLES.has(role);
}

export function isDemoMode() {
  return process.env.VERITAS_DEMO_MODE === 'true';
}

export function getEnvAdminPasscode() {
  const val = process.env.VERITAS_ADMIN_PASSCODE;
  return typeof val === 'string' && val.trim().length > 0 ? val : null;
}

export function isSourceAuthorizationConfigured() {
  // Fail closed for real external Jira/Confluence MCP access until a real
  // per-user source authorization provider (e.g., OAuth 3LO / scoped token
  // exchange) is wired on the server.
  return false;
}

export function validatePasswordInput(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Password is required.' };
  }
  if (raw.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (raw.length > 128) {
    return { ok: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { ok: true, value: raw };
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEY_LEN).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, expectedHashHex, saltHex) {
  if (
    typeof password !== 'string' ||
    typeof expectedHashHex !== 'string' ||
    typeof saltHex !== 'string' ||
    !expectedHashHex ||
    !saltHex
  ) {
    return false;
  }
  try {
    const actual = crypto.scryptSync(password, saltHex, SCRYPT_KEY_LEN);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function verifyPasscodeConstantTime(supplied, expected) {
  if (typeof supplied !== 'string' || typeof expected !== 'string' || !expected) {
    return false;
  }
  const a = crypto.createHash('sha256').update(supplied).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

export function computeSessionExpiryIso(hours = DEFAULT_SESSION_HOURS) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

export function extractBearerToken(req) {
  const header = req.get('authorization') || '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token || token.length < 16 || token.length > 256) return null;
  return token;
}

export function getAuthSecuritySummary() {
  return {
    sessionAuthConfigured: true,
    externalIdpConfigured: false,
    sourceAuthorizationConfigured: isSourceAuthorizationConfigured(),
    envPasscodeConfigured: Boolean(getEnvAdminPasscode()),
    demoMode: isDemoMode(),
  };
}
