/**
 * Veritas Architecture 3.0 — Shared API Contracts & RFC 9457 Problem Details.
 * Preserves backward compatibility with legacy `{ error }` field while adding
 * standard `application/problem+json` fields (`type`, `title`, `status`, `detail`,
 * `instance`, `correlationId`, `traceId`).
 */

export const API_VERSIONS = Object.freeze({
  publicV1: '/api/public/v1',
  internalV1: '/api/internal/v1',
  legacy: '/api',
});

const DEFAULT_TITLES = Object.freeze({
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
});

/**
 * Build an RFC 9457 Problem Details object.
 * Includes `error` alias for backward compatibility with existing UI clients.
 */
export function createProblemDetails({
  status = 500,
  title,
  detail,
  type,
  instance,
  correlationId,
  traceId,
  errors,
} = {}) {
  const safeStatus = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
  const safeTitle = title || DEFAULT_TITLES[safeStatus] || 'Request Error';
  const safeDetail = detail || safeTitle;
  const problem = {
    type: type || `https://veritas.local/problems/http-${safeStatus}`,
    title: safeTitle,
    status: safeStatus,
    detail: safeDetail,
    error: safeDetail, // Legacy field preserved for Experience 2.0 clients
    ...(instance ? { instance } : {}),
    ...(correlationId ? { correlationId } : {}),
    ...(traceId ? { traceId } : {}),
    ...(Array.isArray(errors) && errors.length > 0 ? { errors } : {}),
  };
  return problem;
}

/**
 * Send an RFC 9457 problem response on Express `res` using request trace metadata.
 */
export function sendProblem(req, res, opts = {}) {
  const problem = createProblemDetails({
    ...opts,
    instance: opts.instance || req?.originalUrl || req?.url,
    correlationId: opts.correlationId || req?.correlationId,
    traceId: opts.traceId || req?.traceContext?.traceId,
  });
  res.setHeader('Content-Type', 'application/problem+json; charset=utf-8');
  return res.status(problem.status).json(problem);
}
