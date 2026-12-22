import { Router } from 'express';
import { isDemoMode } from '../../backend/auth/authService.mjs';
import { generateKnowledgeBase } from '../../backend/integrations/mcpKnowledgeService.mjs';
import {
  ALLOWED_ASSIGNEE_STATUSES,
  ALLOWED_REVIEWER_STATUSES,
  VALID_COORD_STATUSES,
  VALID_PRIORITIES,
} from '../config/constants.mjs';
import { callPythonDb, stateScope } from '../db/pythonBridge.mjs';
import { requireAuth, requireRole } from '../middleware/auth.mjs';
import {
  cleanString,
  sanitizeAiFollowUps,
  sanitizeAnswersObject,
  sanitizeExecutionReport,
} from '../utils/sanitize.mjs';

export function createPortalRouter() {
  const router = Router();

  router.get('/portal', requireAuth, async (req, res) => {
    try {
      const result = await callPythonDb('get_state', stateScope(req.authUser));
      res.json(result.data);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Unable to load portal state.' });
    }
  });

  router.post('/requests', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const body = req.body || {};
      const title = cleanString(body.title, 180);
      const applicationName = cleanString(body.applicationName, 140);
      const businessUnit = cleanString(body.businessUnit, 120);
      const category = cleanString(body.category, 32).toLowerCase();
      const priority = cleanString(body.priority, 32);
      const targetReleaseDate = cleanString(body.targetReleaseDate, 32);
      const environment = cleanString(body.environment, 100);

      if (!title || !applicationName || !businessUnit || !environment || !targetReleaseDate) {
        res.status(400).json({
          error:
            'Title, application name, business unit, environment, and target release date are required.',
        });
        return;
      }
      const tracksRes = await callPythonDb('list_tracks', { includeCounts: false });
      const tracks = Array.isArray(tracksRes.data) ? tracksRes.data : [];
      const matchedTrack = tracks.find((t) => t.id === category);
      if (!matchedTrack) {
        res.status(400).json({ error: 'Invalid testing track category.' });
        return;
      }
      if (!VALID_PRIORITIES.has(priority)) {
        res.status(400).json({ error: 'Invalid priority level.' });
        return;
      }

      // Derive submitter identity strictly from the server-verified session
      const result = await callPythonDb('create_request', {
        ...stateScope(req.authUser),
        title,
        applicationName,
        businessUnit,
        category,
        categoryLabel: matchedTrack.label,
        priority,
        targetReleaseDate,
        environment,
        submitterId: req.authUser.id,
        submitterName: req.authUser.name,
        submitterEmail: req.authUser.email,
        answers: sanitizeAnswersObject(body.answers),
        aiFollowUps: sanitizeAiFollowUps(body.aiFollowUps),
      });

      res.status(201).json({ createdId: result.createdId, state: result.data });
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to create request.' });
    }
  });

  router.patch('/requests/:id', requireAuth, async (req, res) => {
    try {
      const reqId = cleanString(req.params.id, 48);
      const actor = req.authUser;
      const body = req.body || {};

      const existingRes = await callPythonDb('get_request_by_id', {
        id: reqId,
        demoMode: isDemoMode(),
      });
      const existing = existingRes.data;
      const update = {
        ...stateScope(actor),
        id: reqId,
      };
      const desiredStatus =
        body.status !== undefined ? cleanString(body.status, 32) : existing.status;

      if (actor.role === 'submitter') {
        if (existing.submitterId !== actor.id) {
          res.status(403).json({ error: 'You can only modify your own requests.' });
          return;
        }
        if (existing.status !== 'changes_requested') {
          res.status(403).json({
            error: 'Requests can only be edited by the submitter while changes are requested.',
          });
          return;
        }
        if (desiredStatus !== 'submitted' && desiredStatus !== 'changes_requested') {
          res.status(403).json({ error: 'Submitters may only resubmit requests for review.' });
          return;
        }
        update.status = desiredStatus;
        if (body.title !== undefined) update.title = cleanString(body.title, 180) || existing.title;
        if (body.applicationName !== undefined) {
          update.applicationName = cleanString(body.applicationName, 140) || existing.applicationName;
        }
        if (body.businessUnit !== undefined) {
          update.businessUnit = cleanString(body.businessUnit, 120) || existing.businessUnit;
        }
        if (body.environment !== undefined) {
          update.environment = cleanString(body.environment, 100) || existing.environment;
        }
        if (body.targetReleaseDate !== undefined) {
          update.targetReleaseDate =
            cleanString(body.targetReleaseDate, 32) || existing.targetReleaseDate;
        }
        if (body.priority !== undefined && VALID_PRIORITIES.has(body.priority)) {
          update.priority = body.priority;
        }
        if (body.answers !== undefined) update.answers = sanitizeAnswersObject(body.answers);
        if (body.aiFollowUps !== undefined) {
          update.aiFollowUps = sanitizeAiFollowUps(body.aiFollowUps);
        }
        update.activityEvent = {
          actorName: actor.name,
          actorRole: actor.role,
          action: cleanString(body.activityEvent?.action || 'Resubmitted updated request', 200),
          comment: cleanString(body.activityEvent?.comment || '', 600) || undefined,
        };
      } else if (actor.role === 'reviewer' || actor.role === 'admin') {
        if (!ALLOWED_REVIEWER_STATUSES.has(desiredStatus)) {
          res.status(400).json({ error: 'Invalid request status.' });
          return;
        }
        update.status = desiredStatus;
        update.reviewerId = actor.id;
        update.reviewerName = actor.name;
        if (body.reviewerNotes !== undefined) {
          update.reviewerNotes = cleanString(body.reviewerNotes, 1500);
        }
        if (desiredStatus === 'assigned' || body.assigneeId !== undefined) {
          const targetAssigneeId = cleanString(body.assigneeId || '', 64);
          if (desiredStatus === 'assigned' && !targetAssigneeId) {
            res.status(400).json({ error: 'An active team member must be selected when assigning.' });
            return;
          }
          if (targetAssigneeId) {
            const userRes = await callPythonDb('get_user_by_id', { id: targetAssigneeId });
            const assignee = userRes.data;
            if (!assignee || !assignee.active || assignee.role !== 'team_member') {
              res.status(400).json({ error: 'Assignee must be an active team member.' });
              return;
            }
            update.assigneeId = assignee.id;
            update.assigneeName = assignee.name;
          }
        }
        if (body.dueDate !== undefined) update.dueDate = cleanString(body.dueDate, 32) || null;
        if (body.coordinationStatus !== undefined && VALID_COORD_STATUSES.has(body.coordinationStatus)) {
          update.coordinationStatus = body.coordinationStatus;
        }
        if (body.nextStep !== undefined) update.nextStep = cleanString(body.nextStep, 500);
        update.activityEvent = {
          actorName: actor.name,
          actorRole: actor.role,
          action: cleanString(
            body.activityEvent?.action || `Updated request status to ${desiredStatus}`,
            200,
          ),
          comment:
            cleanString(body.activityEvent?.comment || body.reviewerNotes || '', 600) || undefined,
        };
      } else if (actor.role === 'team_member') {
        if (existing.assigneeId !== actor.id) {
          res.status(403).json({ error: 'You can only update requests assigned to you.' });
          return;
        }
        if (!ALLOWED_ASSIGNEE_STATUSES.has(desiredStatus)) {
          res.status(403).json({
            error: 'Assignees may only move tasks between assigned, in progress, and completed.',
          });
          return;
        }
        update.status = desiredStatus;
        if (body.coordinationStatus !== undefined) {
          if (!VALID_COORD_STATUSES.has(body.coordinationStatus)) {
            res.status(400).json({ error: 'Invalid coordination status.' });
            return;
          }
          update.coordinationStatus = body.coordinationStatus;
        }
        if (body.nextStep !== undefined) update.nextStep = cleanString(body.nextStep, 500);
        if (body.executionReport !== undefined) {
          const repCheck = sanitizeExecutionReport(body.executionReport, actor.name);
          if (repCheck.error) {
            res.status(400).json({ error: repCheck.error });
            return;
          }
          update.executionReport = repCheck.value;
        }
        update.activityEvent = {
          actorName: actor.name,
          actorRole: actor.role,
          action: cleanString(
            body.activityEvent?.action || `Updated assigned task (${desiredStatus})`,
            200,
          ),
          comment: cleanString(body.activityEvent?.comment || '', 600) || undefined,
        };
      } else {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const result = await callPythonDb('update_request', update);

      // Automatically prepare request knowledge base when reviewer assigns a request
      if (desiredStatus === 'assigned' && existing.status !== 'assigned') {
        try {
          const [mcpRes, connRes, llmRes, updatedReqRes] = await Promise.all([
            callPythonDb('get_mcp_settings'),
            callPythonDb('list_mcp_connections'),
            callPythonDb('get_litellm_settings'),
            callPythonDb('get_request_by_id', { id: reqId, demoMode: isDemoMode() }),
          ]);
          if (mcpRes.data?.autoRunOnAssign && updatedReqRes.data) {
            const kb = await generateKnowledgeBase({
              request: updatedReqRes.data,
              mcpSettings: mcpRes.data,
              connections: connRes.data || [],
              litellmSettings: llmRes.data,
              demoMode: isDemoMode(),
            });
            await callPythonDb('save_knowledge_base', {
              requestId: reqId,
              knowledgeBase: kb,
            });
          }
        } catch (kbErr) {
          console.error('Auto KB generation skipped:', cleanString(kbErr?.message || 'error', 120));
        }
      }

      res.json({ state: result.data });
    } catch (err) {
      const code = Number(err?.statusCode) || 400;
      res.status(code).json({ error: err?.message || 'Unable to update request.' });
    }
  });

  // Demo reset strictly locked to Admin + VERITAS_DEMO_MODE=true
  router.post('/reset-demo', requireAuth, requireRole('admin'), async (_req, res) => {
    if (!isDemoMode()) {
      res.status(403).json({
        error: 'Demo reset is disabled outside explicit VERITAS_DEMO_MODE=true.',
      });
      return;
    }
    try {
      const result = await callPythonDb('reset_demo', { demoMode: true });
      res.json({ state: result.data });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      res.status(statusCode).json({ error: err?.message || 'Unable to reset demo data.' });
    }
  });

  return router;
}
