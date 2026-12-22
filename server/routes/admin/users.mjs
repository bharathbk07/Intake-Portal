import { Router } from 'express';
import { VALID_ROLES } from '../../config/constants.mjs';
import { callPythonDb, stateScope } from '../../db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../../middleware/auth.mjs';
import { cleanString } from '../../utils/sanitize.mjs';

export function createUsersRouter() {
  const router = Router();

  router.put('/:id', requireAuth, requireRole('admin'), async (req, res) => {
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

  router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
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

  return router;
}
