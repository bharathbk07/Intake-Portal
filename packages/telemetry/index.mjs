/**
 * Veritas Architecture 3.0 — Shared Observability Foundation.
 * - W3C Trace Context (`traceparent`) parsing & propagation
 * - Correlation ID middleware (`X-Correlation-Id`)
 * - Structured JSON logging with secret/PII redaction
 * - Bounded, low-cardinality in-memory RED metrics collector & Prometheus exporter
 */
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';

const TRACEPARENT_RE = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;
const CORRELATION_ID_RE = /^[a-zA-Z0-9._:-]{8,128}$/;

const REDACTED_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'token',
  'secret',
  'apikey',
  'api_key',
  'passcode',
  'x-api-key',
  'submitteremail',
  'owneremail',
  'email',
]);

export function parseTraceparent(headerValue) {
  if (typeof headerValue !== 'string') return null;
  const match = TRACEPARENT_RE.exec(headerValue.trim());
  if (!match) return null;
  const [, version, traceId, parentId, flags] = match;
  if (traceId === '0'.repeat(32) || parentId === '0'.repeat(16)) return null;
  return { version: version.toLowerCase(), traceId: traceId.toLowerCase(), parentId: parentId.toLowerCase(), flags: flags.toLowerCase() };
}

export function createTraceContext(incomingTraceparent) {
  const parsed = parseTraceparent(incomingTraceparent);
  const traceId = parsed ? parsed.traceId : crypto.randomBytes(16).toString('hex');
  const spanId = crypto.randomBytes(8).toString('hex');
  const flags = parsed ? parsed.flags : '01';
  return {
    traceId,
    spanId,
    parentSpanId: parsed ? parsed.parentId : null,
    traceparent: `00-${traceId}-${spanId}-${flags}`,
  };
}

export function sanitizeCorrelationId(raw) {
  if (typeof raw === 'string' && CORRELATION_ID_RE.test(raw.trim())) {
    return raw.trim();
  }
  return crypto.randomUUID();
}

export function redactSensitiveFields(value, depth = 0) {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redactSensitiveFields(item, depth + 1));
  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitiveFields(val, depth + 1);
    }
  }
  return out;
}

export function logStructured(level, message, context = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: process.env.VERITAS_SERVICE_NAME || 'veritas-core',
    environment: process.env.NODE_ENV || 'development',
    message,
    ...redactSensitiveFields(context),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

/**
 * Normalize request URL path to a low-cardinality route label for metrics.
 * Prevents label explosion from UUIDs, ticket IDs, or query strings.
 */
export function normalizeRouteLabel(rawPath) {
  const pathOnly = String(rawPath || '/').split('?')[0];
  if (pathOnly.startsWith('/assets/') || /\.(?:js|css|svg|png|jpg|jpeg|webp|ico|woff2?)$/i.test(pathOnly)) {
    return '/static';
  }
  if (pathOnly.startsWith('/@') || pathOnly.startsWith('/src/') || pathOnly.startsWith('/node_modules/')) {
    return '/dev-asset';
  }
  return pathOnly
    .replace(/\bNFT-\d{4}-\d+\b/gi, ':requestId')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ':uuid')
    .replace(/\b(app|job|conn|doc|evt|req|usr|trk)_[a-zA-Z0-9_-]{6,}\b/g, ':$1Id')
    .replace(/\/\d+(?=\/|$)/g, '/:num');
}

const DURATION_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];

export function createMetricsRegistry() {
  const startedAt = Date.now();
  const requestsTotal = new Map(); // key: method|route|statusClass
  const errorsTotal = new Map();   // key: method|route|status
  const durationSum = new Map();   // key: method|route
  const durationCount = new Map(); // key: method|route
  const durationBuckets = new Map(); // key: method|route -> array of bucket counts
  const dbBridgeCount = new Map(); // action -> { ok, err, sumMs }
  const MAX_SERIES = 250;

  function safeInc(map, key, amount = 1) {
    if (!map.has(key) && map.size >= MAX_SERIES) return;
    map.set(key, (map.get(key) || 0) + amount);
  }

  function recordHttpRequest({ method, route, statusCode, durationMs }) {
    const m = String(method || 'GET').toUpperCase();
    const r = normalizeRouteLabel(route);
    if (r === '/dev-asset') return;
    const statusClass = `${Math.floor(Number(statusCode || 200) / 100)}xx`;
    safeInc(requestsTotal, `${m}|${r}|${statusClass}`);
    if (statusCode >= 400) {
      safeInc(errorsTotal, `${m}|${r}|${statusCode}`);
    }
    const baseKey = `${m}|${r}`;
    safeInc(durationSum, baseKey, durationMs);
    safeInc(durationCount, baseKey, 1);
    if (!durationBuckets.has(baseKey) && durationBuckets.size < MAX_SERIES) {
      durationBuckets.set(baseKey, new Array(DURATION_BUCKETS_MS.length).fill(0));
    }
    const buckets = durationBuckets.get(baseKey);
    if (buckets) {
      for (let i = 0; i < DURATION_BUCKETS_MS.length; i += 1) {
        if (durationMs <= DURATION_BUCKETS_MS[i]) buckets[i] += 1;
      }
    }
  }

  function recordDbBridgeCall(action, durationMs, ok) {
    const safeAction = String(action || 'unknown').slice(0, 48);
    if (!dbBridgeCount.has(safeAction) && dbBridgeCount.size >= 100) return;
    const cur = dbBridgeCount.get(safeAction) || { ok: 0, err: 0, sumMs: 0 };
    if (ok) cur.ok += 1;
    else cur.err += 1;
    cur.sumMs += durationMs;
    dbBridgeCount.set(safeAction, cur);
  }

  function toPrometheusText() {
    const lines = [];
    const mem = process.memoryUsage();
    const uptimeSec = Math.floor((Date.now() - startedAt) / 1000);

    lines.push('# HELP veritas_process_uptime_seconds Process uptime in seconds.');
    lines.push('# TYPE veritas_process_uptime_seconds gauge');
    lines.push(`veritas_process_uptime_seconds ${uptimeSec}`);

    lines.push('# HELP veritas_process_resident_memory_bytes Resident memory size in bytes.');
    lines.push('# TYPE veritas_process_resident_memory_bytes gauge');
    lines.push(`veritas_process_resident_memory_bytes ${mem.rss}`);

    lines.push('# HELP veritas_http_requests_total Total HTTP requests by method, normalized route, and status class.');
    lines.push('# TYPE veritas_http_requests_total counter');
    for (const [k, v] of requestsTotal.entries()) {
      const [method, route, status_class] = k.split('|');
      lines.push(`veritas_http_requests_total{method="${method}",route="${route}",status_class="${status_class}"} ${v}`);
    }

    lines.push('# HELP veritas_http_request_errors_total Total HTTP 4xx/5xx responses.');
    lines.push('# TYPE veritas_http_request_errors_total counter');
    for (const [k, v] of errorsTotal.entries()) {
      const [method, route, status] = k.split('|');
      lines.push(`veritas_http_request_errors_total{method="${method}",route="${route}",status="${status}"} ${v}`);
    }

    lines.push('# HELP veritas_http_request_duration_ms HTTP request duration histogram in milliseconds.');
    lines.push('# TYPE veritas_http_request_duration_ms histogram');
    for (const [k, buckets] of durationBuckets.entries()) {
      const [method, route] = k.split('|');
      for (let i = 0; i < DURATION_BUCKETS_MS.length; i += 1) {
        lines.push(`veritas_http_request_duration_ms_bucket{method="${method}",route="${route}",le="${DURATION_BUCKETS_MS[i]}"} ${buckets[i]}`);
      }
      const totalCount = durationCount.get(k) || 0;
      const totalSum = Math.round((durationSum.get(k) || 0) * 100) / 100;
      lines.push(`veritas_http_request_duration_ms_bucket{method="${method}",route="${route}",le="+Inf"} ${totalCount}`);
      lines.push(`veritas_http_request_duration_ms_sum{method="${method}",route="${route}"} ${totalSum}`);
      lines.push(`veritas_http_request_duration_ms_count{method="${method}",route="${route}"} ${totalCount}`);
    }

    lines.push('# HELP veritas_db_bridge_calls_total Total Python SQLite bridge invocations by action and outcome.');
    lines.push('# TYPE veritas_db_bridge_calls_total counter');
    for (const [action, stat] of dbBridgeCount.entries()) {
      lines.push(`veritas_db_bridge_calls_total{action="${action}",outcome="ok"} ${stat.ok}`);
      lines.push(`veritas_db_bridge_calls_total{action="${action}",outcome="error"} ${stat.err}`);
    }

    return `${lines.join('\n')}\n`;
  }

  function snapshot() {
    let totalRequests = 0;
    let totalErrors = 0;
    for (const v of requestsTotal.values()) totalRequests += v;
    for (const v of errorsTotal.values()) totalErrors += v;
    return {
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      totalRequests,
      totalErrors,
      trackedRoutes: durationCount.size,
      memoryRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    };
  }

  return { recordHttpRequest, recordDbBridgeCall, toPrometheusText, snapshot };
}

export const metricsRegistry = createMetricsRegistry();

/**
 * Express middleware: attaches W3C trace context, correlation ID, response headers,
 * structured request logs (API routes only), and RED metrics.
 */
export function telemetryMiddleware(req, res, next) {
  const start = performance.now();
  const correlationId = sanitizeCorrelationId(req.headers['x-correlation-id']);
  const traceContext = createTraceContext(req.headers['traceparent']);

  req.correlationId = correlationId;
  req.traceContext = traceContext;

  res.setHeader('X-Correlation-Id', correlationId);
  res.setHeader('traceparent', traceContext.traceparent);

  res.on('finish', () => {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    const rawPath = req.originalUrl || req.url || '/';
    metricsRegistry.recordHttpRequest({
      method: req.method,
      route: rawPath,
      statusCode: res.statusCode,
      durationMs,
    });
    if (rawPath.startsWith('/api/') || rawPath.startsWith('/health/')) {
      logStructured(res.statusCode >= 500 ? 'error' : 'info', 'http_request', {
        method: req.method,
        route: normalizeRouteLabel(rawPath),
        status: res.statusCode,
        durationMs,
        correlationId,
        traceId: traceContext.traceId,
        spanId: traceContext.spanId,
      });
    }
  });

  next();
}
