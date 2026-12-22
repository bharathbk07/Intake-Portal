import { Router } from 'express';
import {
  extractBearerToken,
  getAuthSecuritySummary,
  getEnvAdminPasscode,
  hashPassword,
  hashSessionToken,
  isDemoMode,
  isInternalRole,
  validatePasswordInput,
  verifyPasscodeConstantTime,
  verifyPassword,
} from '../../backend/auth/authService.mjs';
import { callPythonDb, stateScope } from '../db/pythonBridge.mjs';
import {
  createSessionForUser,
  requireAuth,
  resolveSessionUser,
} from '../middleware/auth.mjs';
import { clientRateKey, sendRateLimited } from '../middleware/rateLimit.mjs';
import { cleanString } from '../utils/sanitize.mjs';

export function createAuthRouter(limiters) {
  const router = Router();
  const { loginLimiter } = limiters;

  router.get('/health', async (_req, res) => {
    try {
      await callPythonDb('get_auth_bootstrap_status');
      res.json({ ok: true, engine: 'mjs+python+sqlite', demoMode: isDemoMode() });
    } catch (err) {
      res.status(500).json({ ok: false, error: err?.message || 'Database error' });
    }
  });

  router.get('/auth/status', async (req, res) => {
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

  router.post('/auth/claim-admin', async (req, res) => {
    try {
      if (getEnvAdminPasscode()) {
        res.status(403).json({
          error:
            'First-run admin claim is disabled because VERITAS_ADMIN_PASSCODE is configured on the server.',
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

  router.post('/auth/login', async (req, res) => {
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

  router.post('/auth/logout', async (req, res) => {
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

  router.post('/auth/set-password', requireAuth, async (req, res) => {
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

  return router;
}
