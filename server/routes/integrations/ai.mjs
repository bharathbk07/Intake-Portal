import { Router } from 'express';
import { generateAiFollowUps, getLiteLlmStatus } from '../../../backend/integrations/litellmService.mjs';
import { callPythonDb } from '../../db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../../middleware/auth.mjs';

export function createAiRouter() {
  const router = Router();

  router.get('/status', requireAuth, async (_req, res) => {
    try {
      const settingsRes = await callPythonDb('get_litellm_settings');
      res.json(getLiteLlmStatus(settingsRes.data));
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to read AI status.' });
    }
  });

  router.get('/settings', requireAuth, requireRole('admin'), async (_req, res) => {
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

  router.put('/settings', requireAuth, requireRole('admin'), async (req, res) => {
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

  router.post('/follow-ups', requireAuth, async (req, res) => {
    try {
      const settingsRes = await callPythonDb('get_litellm_settings');
      const result = await generateAiFollowUps(req.body || {}, settingsRes.data);
      res.json(result);
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 502;
      res.status(statusCode).json({ error: err?.message || 'Unable to generate follow-up questions.' });
    }
  });

  return router;
}
