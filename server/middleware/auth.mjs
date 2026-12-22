import {
  computeSessionExpiryIso,
  extractBearerToken,
  generateSessionToken,
  hashSessionToken,
  isInternalRole,
} from '../../backend/auth/authService.mjs';
import { callPythonDb } from '../db/pythonBridge.mjs';

export async function resolveSessionUser(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const res = await callPythonDb('get_session_user', { tokenHash });
  const user = res.data?.user;
  if (!user || !isInternalRole(user.role)) return null;
  return { user, expiresAt: res.data.expiresAt, tokenHash };
}

export async function requireAuth(req, res, next) {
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

export function requireRole(...allowedRoles) {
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

export async function createSessionForUser(userId) {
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
