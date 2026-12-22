import { Router } from 'express';
import { callPythonDb, stateScope } from '../../db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../../middleware/auth.mjs';

export function createSettingsRouter() {
  const router = Router();

  router.put('/', requireAuth, requireRole('admin'), async (req, res) => {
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

  return router;
}
