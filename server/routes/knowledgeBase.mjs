import { Router } from 'express';
import { isDemoMode } from '../../backend/auth/authService.mjs';
import {
  computeMcpStatus,
  generateKnowledgeBase,
} from '../../backend/integrations/mcpKnowledgeService.mjs';
import { callPythonDb } from '../db/pythonBridge.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { cleanString } from '../utils/sanitize.mjs';

export function createKnowledgeBaseRouter() {
  const router = Router();

  router.get('/requests/:id/knowledge-base', requireAuth, async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const [reqRes, mcpRes, connRes] = await Promise.all([
        callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() }),
        callPythonDb('get_mcp_settings'),
        callPythonDb('list_mcp_connections'),
      ]);
      const requestRecord = reqRes.data;
      const actor = req.authUser;
      const allowedRole =
        actor.role === 'admin' ||
        actor.role === 'reviewer' ||
        (actor.role === 'team_member' && requestRecord.assigneeId === actor.id);
      if (!allowedRole) {
        res.status(403).json({
          error:
            'Access restricted: only the assigned team member, reviewer, or admin can view this request knowledge base.',
        });
        return;
      }

      const kbRes = await callPythonDb('get_knowledge_base', { requestId: requestRecord.id });
      res.json({
        knowledgeBase: kbRes.data,
        mcpStatus: computeMcpStatus(mcpRes.data, connRes.data || [], isDemoMode()),
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      res.status(statusCode).json({ error: err?.message || 'Unable to load knowledge base.' });
    }
  });

  router.post('/requests/:id/knowledge-base/generate', requireAuth, async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const [reqRes, mcpRes, connRes, llmRes] = await Promise.all([
        callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() }),
        callPythonDb('get_mcp_settings'),
        callPythonDb('list_mcp_connections'),
        callPythonDb('get_litellm_settings'),
      ]);
      const requestRecord = reqRes.data;
      const actor = req.authUser;
      const allowedRole =
        actor.role === 'admin' ||
        actor.role === 'reviewer' ||
        (actor.role === 'team_member' && requestRecord.assigneeId === actor.id);
      if (!allowedRole) {
        res.status(403).json({
          error:
            'Access restricted: only the assigned team member, reviewer, or admin can generate this request knowledge base.',
        });
        return;
      }

      if (!['assigned', 'in_progress', 'completed'].includes(requestRecord.status)) {
        res.status(400).json({
          error: 'The MCP knowledge base runs only after a reviewer assigns this request.',
        });
        return;
      }

      const scenarioOverride =
        isDemoMode() && typeof req.body?.scenarioOverride === 'string'
          ? req.body.scenarioOverride
          : undefined;
      const kb = await generateKnowledgeBase({
        request: requestRecord,
        mcpSettings: mcpRes.data,
        connections: connRes.data || [],
        litellmSettings: llmRes.data,
        demoMode: isDemoMode(),
        scenarioOverride,
      });

      // Persist standard runs (skip overwriting saved KB during demo ad-hoc previews)
      if (!scenarioOverride) {
        await callPythonDb('save_knowledge_base', {
          requestId: requestRecord.id,
          knowledgeBase: kb,
        });
      }

      const mcpStatus = computeMcpStatus(mcpRes.data, connRes.data || [], isDemoMode());
      if (kb.status === 'auth_required') {
        res.status(403).json({
          error: kb.statusMessage,
          knowledgeBase: kb,
          mcpStatus,
        });
        return;
      }

      res.json({
        knowledgeBase: kb,
        mcpStatus,
        isPreview: Boolean(scenarioOverride),
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      res.status(statusCode).json({ error: err?.message || 'Unable to generate knowledge base.' });
    }
  });

  return router;
}
