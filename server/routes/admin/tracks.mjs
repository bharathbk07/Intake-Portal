import { Router } from 'express';
import { callPythonDb, stateScope } from '../../db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../../middleware/auth.mjs';
import { cleanString } from '../../utils/sanitize.mjs';

export function createTracksRouter() {
  const router = Router();

  router.post('/reorder', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds)
        ? req.body.orderedIds.map((id) => cleanString(id, 32).toLowerCase()).filter(Boolean)
        : [];
      const result = await callPythonDb('reorder_tracks', {
        ...stateScope(req.authUser),
        orderedIds,
      });
      res.json({ state: result.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 400).json({
        error: err?.message || 'Unable to reorder testing tracks.',
      });
    }
  });

  router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const raw = req.body && typeof req.body === 'object' ? req.body : {};
      const result = await callPythonDb('upsert_track', {
        ...stateScope(req.authUser),
        mode: 'create',
        actorName: req.authUser.name,
        track: {
          id: cleanString(raw.id || '', 32).toLowerCase(),
          label: cleanString(raw.label || '', 80),
          shortLabel: cleanString(raw.shortLabel || '', 36),
          description: cleanString(raw.description || '', 280),
          isPrimary: raw.isPrimary,
          enabled: raw.enabled,
          ...(raw.order !== undefined ? { order: raw.order } : {}),
        },
      });
      res.status(201).json({ id: result.id, state: result.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 400).json({
        error: err?.message || 'Unable to create testing track.',
      });
    }
  });

  router.put('/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const raw = req.body && typeof req.body === 'object' ? req.body : {};
      const fixedId = cleanString(req.params.id || '', 32).toLowerCase();
      const result = await callPythonDb('upsert_track', {
        ...stateScope(req.authUser),
        mode: 'update',
        fixedId,
        actorName: req.authUser.name,
        track: {
          id: fixedId,
          label: cleanString(raw.label || '', 80),
          shortLabel: cleanString(raw.shortLabel || '', 36),
          description: cleanString(raw.description || '', 280),
          isPrimary: raw.isPrimary,
          enabled: raw.enabled,
          ...(raw.order !== undefined ? { order: raw.order } : {}),
        },
      });
      res.json({ id: result.id, state: result.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 400).json({
        error: err?.message || 'Unable to update testing track.',
      });
    }
  });

  router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const id = cleanString(req.params.id || '', 32).toLowerCase();
      const result = await callPythonDb('delete_track', {
        ...stateScope(req.authUser),
        id,
      });
      res.json({ state: result.data });
    } catch (err) {
      res.status(Number(err?.statusCode) || 400).json({
        error: err?.message || 'Unable to delete testing track.',
      });
    }
  });

  return router;
}
