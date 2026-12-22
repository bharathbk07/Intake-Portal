import { Router } from 'express';
import { callPythonDb, stateScope } from '../../db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../../middleware/auth.mjs';
import { cleanString } from '../../utils/sanitize.mjs';

export function createQuestionsRouter() {
  const router = Router();

  router.post('/reorder', requireAuth, requireRole('admin'), async (req, res) => {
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

  router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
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

  router.put('/:id', requireAuth, requireRole('admin'), async (req, res) => {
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

  router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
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

  return router;
}
