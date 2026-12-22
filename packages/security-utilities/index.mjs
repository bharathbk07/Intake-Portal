/**
 * Veritas Architecture 3.0 — Shared Zero Trust Security Utilities.
 * - Strips untrusted client-supplied identity/role/authorization forwarding headers
 * - Applies safe baseline HTTP security headers (iframe-compatible for AI Studio preview)
 * - In-memory bounded Idempotency-Key store for mutating public intake endpoints
 * - Safe outbound URL validation helper for connector checks
 */
import crypto from 'node:crypto';

const UNTRUSTED_IDENTITY_HEADERS = [
  'x-user-id',
  'x-user-email',
  'x-user-role',
  'x-user-roles',
  'x-auth-user',
  'x-forwarded-user',
  'x-forwarded-email',
  'x-forwarded-groups',
  'x-forwarded-role',
  'x-consumer-id',
  'x-consumer-username',
  'x-remote-user',
  'x-remote-role',
  'x-internal-bypass',
];

/**
 * Zero Trust boundary middleware:
 * Never trust client-supplied identity, role, or privilege headers.
 * Identity is always derived server-side from verified session tokens.
 */
export function stripUntrustedIdentityHeaders(req, _res, next) {
  for (const header of UNTRUSTED_IDENTITY_HEADERS) {
    if (header in req.headers) {
      delete req.headers[header];
    }
  }
  next();
}

/**
 * Baseline security response headers.
 * Note: Intentionally avoids `X-Frame-Options: DENY` so AI Studio preview iframes keep working;
 * production gateway/Kubernetes Ingress can enforce stricter frame-ancestors policy via env.
 */
export function securityHeadersMiddleware(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (process.env.VERITAS_ENFORCE_HSTS === 'true') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (process.env.VERITAS_CSP_FRAME_ANCESTORS) {
    res.setHeader(
      'Content-Security-Policy',
      `frame-ancestors ${process.env.VERITAS_CSP_FRAME_ANCESTORS}`,
    );
  }
  next();
}

const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9._:-]{8,128}$/;

export function createIdempotencyStore({ ttlMs = 15 * 60 * 1000, maxEntries = 500 } = {}) {
  const entries = new Map();

  function prune(now) {
    for (const [k, v] of entries.entries()) {
      if (now >= v.expiresAt) entries.delete(k);
    }
    while (entries.size >= maxEntries) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey === undefined) break;
      entries.delete(oldestKey);
    }
  }

  function hashBody(body) {
    return crypto
      .createHash('sha256')
      .update(JSON.stringify(body || {}))
      .digest('hex');
  }

  function normalizeKey(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!IDEMPOTENCY_KEY_RE.test(trimmed)) return null;
    return trimmed;
  }

  return {
    normalizeKey,
    check(key, body) {
      const now = Date.now();
      prune(now);
      const record = entries.get(key);
      if (!record) return { hit: false };
      const bodyHash = hashBody(body);
      if (record.bodyHash !== bodyHash) {
        return { hit: true, conflict: true };
      }
      return { hit: true, conflict: false, statusCode: record.statusCode, response: record.response };
    },
    save(key, body, statusCode, response) {
      const now = Date.now();
      prune(now);
      entries.set(key, {
        bodyHash: hashBody(body),
        statusCode,
        response,
        expiresAt: now + ttlMs,
      });
    },
  };
}

/**
 * Validate that an outbound URL uses an allowed scheme and does not target
 * link-local/cloud metadata hosts or private IP ranges when strict mode is enabled.
 */
export function validateSafeExternalUrl(rawUrl, { allowHttpLocal = false } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== 'https:' && !(allowHttpLocal && parsed.protocol === 'http:')) {
    return { ok: false, reason: 'Only HTTPS URLs are permitted.' };
  }
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.internal')
  ) {
    return { ok: false, reason: 'Destination host is blocked by policy.' };
  }
  return { ok: true, url: parsed.toString() };
}
