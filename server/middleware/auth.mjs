import { sendProblem } from '../../packages/api-contracts/problemDetails.mjs';
import { isDemoToken } from '../../services/demo-session/index.mjs';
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
  // Zero Trust boundary: enterprise endpoints MUST NEVER accept demo-issued identities
  if (isDemoToken(token)) return null;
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
      sendProblem(req, res, {
        status: 401,
        detail: 'Authentication required. Please sign in.',
      });
      return;
    }
    if (!isInternalRole(session.user.role)) {
      sendProblem(req, res, {
        status: 403,
        detail: 'Portal sign-in is restricted to admins, reviewers, and team members.',
      });
      return;
    }
    req.authUser = session.user;
    req.authTokenHash = session.tokenHash;
    req.authExpiresAt = session.expiresAt;
    next();
  } catch (err) {
    sendProblem(req, res, {
      status: 500,
      detail: err?.message || 'Unable to verify session.',
    });
  }
}

export function requireRole(...allowedRoles) {
  const roleSet = new Set(allowedRoles);
  return (req, res, next) => {
    if (!req.authUser || !roleSet.has(req.authUser.role)) {
      sendProblem(req, res, {
        status: 403,
        detail: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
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
