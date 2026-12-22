/**
 * Veritas Architecture 3.0 — Automated Contract, Security Boundary & Probe Verification.
 * Uses only Node built-ins (`node:assert/strict`, global `fetch`).
 *
 * Usage: node tests/architecture/verify-arch3.mjs
 * Optional env: VERITAS_TEST_BASE_URL=http://127.0.0.1:3000
 */
import assert from 'node:assert/strict';

const BASE = (process.env.VERITAS_TEST_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');

async function run() {
  const results = [];
  async function check(name, fn) {
    const start = performance.now();
    await fn();
    const ms = Math.round((performance.now() - start) * 10) / 10;
    results.push({ name, ms });
    console.log(`PASS  ${name} (${ms}ms)`);
  }

  // 1. Health probes
  await check('GET /health/live returns 200 JSON alive', async () => {
    const r = await fetch(`${BASE}/health/live`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.status, 'alive');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(r.headers.get('x-correlation-id'));
    assert.ok(r.headers.get('traceparent'));
  });

  await check('GET /health/startup returns 200 started', async () => {
    const r = await fetch(`${BASE}/health/startup`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.status, 'started');
  });

  await check('GET /health/ready returns 200 ready with persistence ok', async () => {
    const r = await fetch(`${BASE}/health/ready`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.status, 'ready');
    assert.equal(body.checks?.persistence, 'ok');
  });

  // 2. W3C Trace Context propagation
  await check('W3C traceparent & X-Correlation-Id propagated', async () => {
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const incomingTp = `00-${traceId}-00f067aa0ba902b7-01`;
    const incomingCorr = 'arch3-verify-corr-001';
    const r = await fetch(`${BASE}/health/live`, {
      headers: {
        traceparent: incomingTp,
        'x-correlation-id': incomingCorr,
      },
    });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-correlation-id'), incomingCorr);
    const echoedTp = r.headers.get('traceparent') || '';
    assert.ok(echoedTp.startsWith(`00-${traceId}-`), `Expected traceId ${traceId}, got ${echoedTp}`);
  });

  // 3. Public BFF v1 contract & no internal data leak
  await check('GET /api/public/v1/intake/config returns 200 without internal secrets', async () => {
    const r = await fetch(`${BASE}/api/public/v1/intake/config`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-veritas-boundary'), 'public-bff-v1');
    const body = await r.json();
    assert.equal(body.contractVersion, 'v1');
    assert.ok(Array.isArray(body.tracks));
    assert.ok(Array.isArray(body.questions));
    const serialized = JSON.stringify(body).toLowerCase();
    assert.ok(!serialized.includes('passwordhash'));
    assert.ok(!serialized.includes('apikey'));
    assert.ok(!serialized.includes('secret_env_var'));
  });

  // 4. Internal BFF v1 fail-closed & spoofed header rejection
  await check('GET /api/internal/v1/workspace/summary denies unauthenticated & spoofed headers (RFC 9457)', async () => {
    const r = await fetch(`${BASE}/api/internal/v1/workspace/summary`, {
      headers: {
        'X-User-Id': 'spoofed-admin',
        'X-User-Role': 'admin',
        'X-Forwarded-User': 'root@example.com',
        'X-Forwarded-Role': 'admin',
      },
    });
    assert.equal(r.status, 401);
    const ct = r.headers.get('content-type') || '';
    assert.ok(ct.includes('application/problem+json'), `Expected problem+json, got ${ct}`);
    const body = await r.json();
    assert.equal(body.status, 401);
    assert.ok(body.type);
    assert.ok(body.title);
    assert.ok(body.detail);
    assert.ok(body.error); // legacy compatibility field
    assert.ok(body.correlationId);
  });

  await check('GET /api/internal/v1/intelligence/overview denies unauthenticated', async () => {
    const r = await fetch(`${BASE}/api/internal/v1/intelligence/overview`);
    assert.equal(r.status, 401);
  });

  await check('GET /api/internal/v1/architecture/topology denies unauthenticated', async () => {
    const r = await fetch(`${BASE}/api/internal/v1/architecture/topology`);
    assert.equal(r.status, 401);
  });

  // 5. Legacy API backward compatibility
  await check('Legacy GET /api/public/intake/config remains 200', async () => {
    const r = await fetch(`${BASE}/api/public/intake/config`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.ok(Array.isArray(body.tracks));
  });

  await check('Legacy GET /api/auth/status remains 200', async () => {
    const r = await fetch(`${BASE}/api/auth/status`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(typeof body.authenticated, 'boolean');
  });

  await check('Legacy GET /api/portal remains 401 unauthenticated (RFC 9457)', async () => {
    const r = await fetch(`${BASE}/api/portal`);
    assert.equal(r.status, 401);
    const body = await r.json();
    assert.equal(body.status, 401);
  });

  // 6. Prometheus RED metrics endpoint
  await check('GET /metrics exports valid low-cardinality Prometheus RED metrics', async () => {
    const r = await fetch(`${BASE}/metrics`);
    assert.equal(r.status, 200);
    const text = await r.text();
    assert.ok(text.includes('veritas_process_uptime_seconds'));
    assert.ok(text.includes('veritas_http_requests_total'));
    assert.ok(text.includes('veritas_http_request_duration_ms_bucket'));
    assert.ok(text.includes('veritas_db_bridge_calls_total'));
  });

  // 7. Malformed JSON produces RFC 9457 400 (no stack trace)
  await check('Malformed JSON body returns RFC 9457 400 without stack trace', async () => {
    const r = await fetch(`${BASE}/api/public/v1/intake/requests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(r.status, 400);
    const body = await r.json();
    assert.equal(body.status, 400);
    assert.ok(!('stack' in body));
  });

  console.log(`\nALL ${results.length} ARCHITECTURE 3.0 CHECKS PASSED.`);
}

run().catch((err) => {
  console.error('ARCH3 VERIFICATION FAILED:', err);
  process.exit(1);
});
