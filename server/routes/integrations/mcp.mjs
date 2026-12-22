import { Router } from 'express';
import {
  isDemoMode,
  isSourceAuthorizationConfigured,
} from '../../../backend/auth/authService.mjs';
import {
  computeMcpStatus,
  validateSafeOutboundUrl,
} from '../../../backend/integrations/mcpKnowledgeService.mjs';
import { callPythonDb } from '../../db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../../middleware/auth.mjs';
import { cleanString } from '../../utils/sanitize.mjs';

async function saveMcpConnection(req, res, forcedId) {
  const payload = { ...(req.body || {}) };
  if (forcedId) payload.id = cleanString(forcedId, 64);

  // Validate outbound endpoint URL against private/loopback/metadata IPs
  const urlCheck = await validateSafeOutboundUrl(payload.endpointUrl);
  if (!urlCheck.ok) {
    res.status(400).json({ error: urlCheck.error });
    return;
  }

  try {
    const [saveRes, mcpRes] = await Promise.all([
      callPythonDb('upsert_mcp_connection', {
        actorName: req.authUser.name,
        connection: {
          ...payload,
          endpointUrl: urlCheck.url.toString(),
        },
      }),
      callPythonDb('get_mcp_settings'),
    ]);
    const connections = saveRes.data || [];
    res.status(forcedId ? 200 : 201).json({
      id: saveRes.id,
      connections,
      status: computeMcpStatus(mcpRes.data, connections, isDemoMode()),
    });
  } catch (err) {
    const statusCode = Number(err?.statusCode) || 400;
    res.status(statusCode).json({ error: err?.message || 'Unable to save MCP connection.' });
  }
}

export function createMcpRouter() {
  const router = Router();

  router.get('/settings', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const [mcpRes, connRes] = await Promise.all([
        callPythonDb('get_mcp_settings'),
        callPythonDb('list_mcp_connections'),
      ]);
      const connections = connRes.data || [];
      res.json({
        settings: mcpRes.data,
        connections,
        status: computeMcpStatus(mcpRes.data, connections, isDemoMode()),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to read MCP settings.' });
    }
  });

  router.put('/settings', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      if (req.body?.mode === 'live_mcp' && !isSourceAuthorizationConfigured()) {
        res.status(403).json({
          error:
            'Fail-closed policy: Live MCP execution cannot be activated until per-user Jira/Confluence source authorization is configured on the server.',
        });
        return;
      }

      const result = await callPythonDb('update_mcp_settings', {
        actorUserId: req.authUser.id,
        settings: req.body || {},
      });
      const connRes = await callPythonDb('list_mcp_connections');
      const connections = connRes.data || [];
      res.json({
        settings: result.data,
        connections,
        status: computeMcpStatus(result.data, connections, isDemoMode()),
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 400;
      res.status(statusCode).json({ error: err?.message || 'Unable to update MCP settings.' });
    }
  });

  router.get('/connections', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const [mcpRes, connRes] = await Promise.all([
        callPythonDb('get_mcp_settings'),
        callPythonDb('list_mcp_connections'),
      ]);
      const connections = connRes.data || [];
      res.json({
        connections,
        status: computeMcpStatus(mcpRes.data, connections, isDemoMode()),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to list MCP connections.' });
    }
  });

  router.post('/connections', requireAuth, requireRole('admin'), (req, res) =>
    saveMcpConnection(req, res, null),
  );

  router.put('/connections/:id', requireAuth, requireRole('admin'), (req, res) =>
    saveMcpConnection(req, res, req.params.id),
  );

  router.delete('/connections/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const [delRes, mcpRes] = await Promise.all([
        callPythonDb('delete_mcp_connection', { id: cleanString(req.params.id, 64) }),
        callPythonDb('get_mcp_settings'),
      ]);
      const connections = delRes.data || [];
      res.json({
        connections,
        status: computeMcpStatus(mcpRes.data, connections, isDemoMode()),
      });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to delete MCP connection.' });
    }
  });

  return router;
}
