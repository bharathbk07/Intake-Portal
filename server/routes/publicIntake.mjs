import { Router } from 'express';
import { isDemoMode } from '../../backend/auth/authService.mjs';
import {
  validatePublicFollowUpsRequest,
  validatePublicIntakeSubmission,
} from '../../backend/validation/intakeValidation.mjs';
import { generateAiFollowUps, getLiteLlmStatus } from '../../backend/integrations/litellmService.mjs';
import { callPythonDb } from '../db/pythonBridge.mjs';
import { clientRateKey, sendRateLimited } from '../middleware/rateLimit.mjs';

export function createPublicIntakeRouter(limiters) {
  const router = Router();
  const { publicConfigLimiter, publicFollowUpsLimiter, publicSubmitLimiter } = limiters;

  // Narrowly scoped unauthenticated public intake endpoints.
  // Exposes ONLY portal form config, visible questions, safe follow-up suggestions, and request submission.
  router.get('/config', async (req, res) => {
    const rate = publicConfigLimiter(clientRateKey(req));
    if (!rate.ok) {
      sendRateLimited(res, rate.retryAfterSec);
      return;
    }
    try {
      const [configRes, llmRes] = await Promise.all([
        callPythonDb('get_public_intake_config'),
        callPythonDb('get_litellm_settings'),
      ]);
      const aiFull = getLiteLlmStatus(llmRes.data);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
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
      res.status(500).json({ error: 'Unable to load intake form configuration.' });
    }
  });

  router.post('/follow-ups', async (req, res) => {
    const rate = publicFollowUpsLimiter(clientRateKey(req));
    if (!rate.ok) {
      sendRateLimited(res, rate.retryAfterSec);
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
        res.status(checked.statusCode).json({ error: checked.error });
        return;
      }
      const result = await generateAiFollowUps(checked.value, llmRes.data);
      // Strip internal env var names or upstream host details from public fallback notices
      const publicFallbackReason = result.fallbackUsed
        ? 'AI follow-up service is currently unavailable. Showing contextual sample follow-up questions instead.'
        : null;
      res.json({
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
      res.status(statusCode).json({
        error:
          statusCode === 503
            ? 'AI follow-up suggestions are currently unavailable. You can submit your request normally.'
            : 'Unable to generate follow-up questions right now. You can submit your request normally.',
      });
    }
  });

  router.post('/requests', async (req, res) => {
    const rate = publicSubmitLimiter(clientRateKey(req));
    if (!rate.ok) {
      sendRateLimited(res, rate.retryAfterSec);
      return;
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
        res.status(checked.statusCode).json({ error: checked.error });
        return;
      }
      const created = await callPythonDb('create_public_request', checked.value);
      res.status(201).json({
        createdId: created.createdId,
        submittedAt: created.createdAt,
        category: checked.value.category,
        status: 'submitted',
        trackingNote:
          'Save this reference ID for your records. Because intake submission does not require an account, status updates and follow-up changes are handled directly with the Internal Testing Reviewer team using your contact email.',
      });
    } catch (err) {
      const code = Number(err?.statusCode) || 400;
      res.status(code).json({ error: err?.message || 'Unable to submit intake request.' });
    }
  });

  return router;
}
