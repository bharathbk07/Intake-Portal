import { createRateLimiter } from '../../backend/validation/intakeValidation.mjs';

export function clientRateKey(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function sendRateLimited(res, retryAfterSec) {
  res.setHeader('Retry-After', String(retryAfterSec));
  res.status(429).json({
    error: `Too many requests. Please wait ${retryAfterSec} seconds and try again.`,
  });
}

export function createAppRateLimiters() {
  return {
    publicConfigLimiter: createRateLimiter({
      windowMs: 60 * 1000,
      maxPerKey: 120,
      maxGlobal: 600,
    }),
    publicFollowUpsLimiter: createRateLimiter({
      windowMs: 10 * 60 * 1000,
      maxPerKey: 12,
      maxGlobal: 60,
    }),
    publicSubmitLimiter: createRateLimiter({
      windowMs: 15 * 60 * 1000,
      maxPerKey: 10,
      maxGlobal: 60,
    }),
    loginLimiter: createRateLimiter({
      windowMs: 15 * 60 * 1000,
      maxPerKey: 15,
      maxGlobal: 120,
    }),
  };
}
