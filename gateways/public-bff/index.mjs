/**
 * Veritas Architecture 3.0 — Public Intake BFF (/api/public/v1).
 *
 * Security boundary:
 * - Unauthenticated, strictly scoped to public intake operations.
 * - Never returns internal users, reviewer notes, secrets, or internal hostnames.
 * - Supports optional `Idempotency-Key` header on POST /intake/requests.
 * - Emits RFC 9457 Problem Details (`application/problem+json`) on errors.
 */
import { Router } from 'express';
import { isDemoMode } from '../../backend/auth/authService.mjs';
import {
  generateAiFollowUps,
  getLiteLlmStatus,
} from '../../backend/integrations/litellmService.mjs';
import {
  validatePublicFollowUpsRequest,
  validatePublicIntakeSubmission,
} from '../../backend/validation/intakeValidation.mjs';
import { sendProblem } from '../../packages/api-contracts/problemDetails.mjs';
import {
  createEventEnvelope,
  DOMAIN_EVENTS,
} from '../../packages/event-contracts/index.mjs';
import { createIdempotencyStore } from '../../packages/security-utilities/index.mjs';
import { logStructured } from '../../packages/telemetry/index.mjs';
import { callPythonDb } from '../../server/db/pythonBridge.mjs';
import { clientRateKey } from '../../server/middleware/rateLimit.mjs';

const submitIdempotency = createIdempotencyStore({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 500,
});

export function createPublicBffRouter(limiters) {
  const router = Router();
  const { publicConfigLimiter, publicFollowUpsLimiter, publicSubmitLimiter } = limiters;

  router.get('/intake/config', async (req, res) => {
    const rate = publicConfigLimiter(clientRateKey(req));
    if (!rate.ok) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      sendProblem(req, res, {
        status: 429,
        title: 'Rate Limit Exceeded',
        detail: `Too many requests. Please wait ${rate.retryAfterSec} seconds and try again.`,
      });
      return;
    }
    try {
      const [configRes, llmRes] = await Promise.all([
        callPythonDb('get_public_intake_config'),
        callPythonDb('get_litellm_settings'),
      ]);
      const aiFull = getLiteLlmStatus(llmRes.data);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Veritas-Boundary', 'public-bff-v1');
      res.json({
        contractVersion: 'v1',
        settings: configRes.data.settings,
        tracks: configRes.data.tracks || [],
        questions: configRes.data.questions,
        aiStatus: {
          enabled: aiFull.enabled,
          mode: aiFull.mode,
          configured: aiFull.configured,
          mockFallbackEnabled: aiFull.mockFallbackEnabled,
          maxQuestions: aiFull.maxQuestions,
        },
        demoMode: isDemoMode(),
      });
    } catch {
      sendProblem(req, res, {
        status: 500,
        title: 'Configuration Unavailable',
        detail: 'Unable to load intake form configuration.',
      });
    }
  });

  router.post('/intake/follow-ups', async (req, res) => {
    const rate = publicFollowUpsLimiter(clientRateKey(req));
    if (!rate.ok) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      sendProblem(req, res, {
        status: 429,
        title: 'Rate Limit Exceeded',
        detail: `Too many requests. Please wait ${rate.retryAfterSec} seconds and try again.`,
      });
      return;
    }
    try {
      const [configRes, llmRes] = await Promise.all([
        callPythonDb('get_public_intake_config'),
        callPythonDb('get_litellm_settings'),
      ]);
      const checked = validatePublicFollowUpsRequest(
        req.body,
        configRes.data.settings,
        configRes.data.questions,
        configRes.data.tracks,
      );
      if (!checked.ok) {
        sendProblem(req, res, {
          status: checked.statusCode,
          detail: checked.error,
        });
        return;
      }
      const result = await generateAiFollowUps(checked.value, llmRes.data);
      const publicFallbackReason = result.fallbackUsed
        ? 'AI follow-up service is currently unavailable. Showing contextual sample follow-up questions instead.'
        : null;
      res.setHeader('X-Veritas-Boundary', 'public-bff-v1');
      res.json({
        contractVersion: 'v1',
        mode: result.mode,
        fallbackUsed: Boolean(result.fallbackUsed),
        fallbackReason: publicFallbackReason,
        model: result.mode === 'litellm' ? 'configured-model' : 'sample-fallback',
        generatedAt: result.generatedAt,
        reviewerBrief: result.reviewerBrief,
        questions: result.questions,
      });
    } catch (err) {
      const statusCode = Number(err?.statusCode) === 503 ? 503 : 502;
      sendProblem(req, res, {
        status: statusCode,
        detail:
          statusCode === 503
            ? 'AI follow-up suggestions are currently unavailable. You can submit your request normally.'
            : 'Unable to generate follow-up questions right now. You can submit your request normally.',
      });
    }
  });

  router.post('/intake/requests', async (req, res) => {
    const rate = publicSubmitLimiter(clientRateKey(req));
    if (!rate.ok) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      sendProblem(req, res, {
        status: 429,
        title: 'Rate Limit Exceeded',
        detail: `Too many requests. Please wait ${rate.retryAfterSec} seconds and try again.`,
      });
      return;
    }

    const rawIdemKey = req.headers['idempotency-key'];
    let idempotencyKey = null;
    if (rawIdemKey !== undefined) {
      idempotencyKey = submitIdempotency.normalizeKey(String(rawIdemKey));
      if (!idempotencyKey) {
        sendProblem(req, res, {
          status: 400,
          title: 'Invalid Idempotency-Key',
          detail: 'Idempotency-Key must be 8-128 alphanumeric, dot, underscore, colon, or hyphen characters.',
        });
        return;
      }
      const cached = submitIdempotency.check(idempotencyKey, req.body);
      if (cached.hit) {
        if (cached.conflict) {
          sendProblem(req, res, {
            status: 409,
            title: 'Idempotency Conflict',
            detail: 'Idempotency-Key was already used with a different submission payload.',
          });
          return;
        }
        res.setHeader('X-Idempotency-Replayed', 'true');
        res.setHeader('X-Veritas-Boundary', 'public-bff-v1');
        res.status(200).json(cached.response);
        return;
      }
    }

    try {
      const configRes = await callPythonDb('get_public_intake_config');
      const checked = validatePublicIntakeSubmission(
        req.body,
        configRes.data.settings,
        configRes.data.questions,
        configRes.data.tracks,
      );
      if (!checked.ok) {
        sendProblem(req, res, {
          status: checked.statusCode,
          detail: checked.error,
        });
        return;
      }
      const created = await callPythonDb('create_public_request', checked.value);

      const envelope = createEventEnvelope({
        eventType: DOMAIN_EVENTS.REQUEST_SUBMITTED,
        aggregateType: 'request',
        aggregateId: created.createdId,
        source: 'public-bff-v1',
        correlationId: req.correlationId,
        traceId: req.traceContext?.traceId,
        idempotencyKey: idempotencyKey || undefined,
        payload: {
          category: checked.value.category,
          priority: checked.value.priority,
          environment: checked.value.environment,
        },
      });
      logStructured('info', 'domain_event_emitted', {
        eventId: envelope.eventId,
        eventType: envelope.eventType,
        aggregateId: envelope.aggregateId,
        correlationId: envelope.correlationId,
        traceId: envelope.traceId,
      });

      const responsePayload = {
        contractVersion: 'v1',
        createdId: created.createdId,
        submittedAt: created.createdAt,
        category: checked.value.category,
        status: 'submitted',
        correlationId: req.correlationId,
        trackingNote:
          'Save this reference ID for your records. Because intake submission does not require an account, status updates and follow-up changes are handled directly with the Internal Testing Reviewer team using your contact email.',
      };

      if (idempotencyKey) {
        submitIdempotency.save(idempotencyKey, req.body, 201, responsePayload);
      }

      res.setHeader('X-Veritas-Boundary', 'public-bff-v1');
      res.status(201).json(responsePayload);
    } catch (err) {
      const code = Number(err?.statusCode) || 400;
      sendProblem(req, res, {
        status: code,
        detail: err?.message || 'Unable to submit intake request.',
      });
    }
  });

  return router;
}
