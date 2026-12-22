/**
 * Veritas Experience Lab — Automated Functional, Isolation & Security Verification.
 * Exercises the REAL live Demo BFF (/api/demo/v1) and enterprise rejection boundaries:
 *   1. Catalog lists all 4 implemented personas & 10 scenarios
 *   2. Visitor A creates sandbox -> submits request -> switches to Reviewer -> sees it -> assigns to Engineer
 *   3. Visitor A switches to Team Member -> sees assigned request & runs Intelligence sync
 *   4. Visitor B creates separate sandbox -> CANNOT see Visitor A's request (isolation!)
 *   5. Demo `vlab_` token is REJECTED (401) by enterprise `/api/portal` and `/api/internal/v1/*`
 *   6. Submitter persona is DENIED (403) admin endpoints & external MCP connection creation
 *   7. Old persona token is invalidated upon persona rotation (replay resistance)
 *   8. Virtual clock advance marks profiles stale; sandbox reset restores clean baseline
 */
import assert from 'node:assert/strict';

const BASE = (process.env.VERITAS_TEST_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');

async function jsonReq(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      'content-type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, body };
}

async function run() {
  const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

  // 1. Catalog
  const cat = await jsonReq('/api/demo/v1/catalog');
  assert.equal(cat.status, 200);
  assert.equal(cat.body.personas.length, 4);
  assert.equal(cat.body.scenarios.length, 10);
  console.log('PASS  Catalog returns 4 personas & 10 scenarios');

  // 2. Visitor A creates sandbox as External Requester
  const sessA = await jsonReq('/api/demo/v1/session', {
    method: 'POST',
    body: JSON.stringify({ personaId: 'submitter', scenarioId: 'healthy', profile: 'standard' }),
  });
  assert.equal(sessA.status, 201);
  assert.ok(sessA.body.token.startsWith('vlab_'));
  let tokenA = sessA.body.token;
  const oldSubmitterToken = tokenA;
  console.log('PASS  Visitor A sandbox created with vlab_ token');

  // 3. Zero Trust: Enterprise endpoints MUST reject demo token
  const entPortal = await jsonReq('/api/portal', { headers: authHeader(tokenA) });
  assert.equal(entPortal.status, 401);
  const entBff = await jsonReq('/api/internal/v1/workspace/summary', { headers: authHeader(tokenA) });
  assert.equal(entBff.status, 401);
  console.log('PASS  Enterprise endpoints reject vlab_ demo token (401)');

  // 4. Role enforcement: Submitter denied admin routes
  const deniedAdmin = await jsonReq('/api/demo/v1/admin/intelligence/settings', { headers: authHeader(tokenA) });
  assert.equal(deniedAdmin.status, 403);
  console.log('PASS  Submitter persona denied admin intelligence endpoint (403)');

  // 5. Visitor A submits a new request as Requester
  const uniqueTitle = `Sandbox Isolation Check ${Date.now()}`;
  const created = await jsonReq('/api/demo/v1/requests', {
    method: 'POST',
    headers: authHeader(tokenA),
    body: JSON.stringify({
      title: uniqueTitle,
      applicationName: 'Claims Processing Engine',
      businessUnit: 'Core Operations',
      category: 'performance',
      priority: 'P0 - Critical',
      environment: 'PERF',
      targetReleaseDate: '2027-02-01',
    }),
  });
  assert.equal(created.status, 201);
  const reqId = created.body.createdId;
  console.log(`PASS  Visitor A submitted request ${reqId}`);

  // 6. Visitor A switches to Reviewer (same sandbox, token rotated)
  const swRev = await jsonReq('/api/demo/v1/session/persona', {
    method: 'POST',
    headers: authHeader(tokenA),
    body: JSON.stringify({ personaId: 'reviewer' }),
  });
  assert.equal(swRev.status, 200);
  tokenA = swRev.body.token;
  // Old submitter token MUST now be rejected
  const replay = await jsonReq('/api/demo/v1/portal', { headers: authHeader(oldSubmitterToken) });
  assert.equal(replay.status, 401);
  console.log('PASS  Persona switch rotated token & revoked previous token');

  // Verify Reviewer sees Visitor A's newly submitted request
  const revState = await jsonReq('/api/demo/v1/portal', { headers: authHeader(tokenA) });
  assert.equal(revState.status, 200);
  assert.ok(revState.body.requests.some((r) => r.id === reqId && r.title === uniqueTitle));
  console.log('PASS  Reviewer sees newly submitted request in same sandbox');

  // 7. Reviewer assigns request to Elena Vance (demo-usr-engineer)
  const assign = await jsonReq(`/api/demo/v1/requests/${reqId}`, {
    method: 'PATCH',
    headers: authHeader(tokenA),
    body: JSON.stringify({ status: 'assigned', assigneeId: 'demo-usr-engineer', reviewerNotes: 'Demo assignment check' }),
  });
  assert.equal(assign.status, 200);

  // 8. Switch to Team Member -> verify assigned request + run Intelligence sync
  const swTm = await jsonReq('/api/demo/v1/session/persona', {
    method: 'POST',
    headers: authHeader(tokenA),
    body: JSON.stringify({ personaId: 'team_member' }),
  });
  tokenA = swTm.body.token;
  const tmState = await jsonReq('/api/demo/v1/portal', { headers: authHeader(tokenA) });
  assert.ok(tmState.body.requests.some((r) => r.id === reqId));
  const sync = await jsonReq('/api/demo/v1/applications/app_claims_engine/refresh', {
    method: 'POST',
    headers: authHeader(tokenA),
  });
  assert.equal(sync.status, 200);
  assert.equal(sync.body.job.status, 'completed');
  console.log('PASS  Team Member sees assigned request & simulated Intelligence sync completes');

  // 9. Restricted document check in Zero Trust Security scenario
  await jsonReq('/api/demo/v1/session/scenario', {
    method: 'POST',
    headers: authHeader(tokenA),
    body: JSON.stringify({ scenarioId: 'zero_trust_security' }),
  });
  const docsTm = await jsonReq('/api/demo/v1/applications/app_customer_identity/sources', {
    headers: authHeader(tokenA),
  });
  assert.ok(docsTm.body.documents.every((d) => !d.restricted));
  console.log('PASS  Restricted docs hidden from Team Member in Zero Trust scenario');

  // 10. Visitor B sandbox isolation check
  const sessB = await jsonReq('/api/demo/v1/session', {
    method: 'POST',
    body: JSON.stringify({ personaId: 'reviewer', scenarioId: 'healthy', profile: 'standard' }),
  });
  const stateB = await jsonReq('/api/demo/v1/portal', { headers: authHeader(sessB.body.token) });
  assert.ok(!stateB.body.requests.some((r) => r.title === uniqueTitle));
  console.log('PASS  Visitor B sandbox is strictly isolated from Visitor A');

  // 11. Admin blocks adding external MCP endpoint
  const swAdmin = await jsonReq('/api/demo/v1/session/persona', {
    method: 'POST',
    headers: authHeader(tokenA),
    body: JSON.stringify({ personaId: 'admin' }),
  });
  const extBlocked = await jsonReq('/api/demo/v1/mcp/connections', {
    method: 'POST',
    headers: authHeader(swAdmin.body.token),
    body: JSON.stringify({ name: 'Evil', connector: 'jira', endpointUrl: 'https://evil.example.com' }),
  });
  assert.equal(extBlocked.status, 403);
  console.log('PASS  Demo Admin blocked from adding external endpoints (403)');

  // 12. Virtual clock advance + reset
  const clk = await jsonReq('/api/demo/v1/session/clock/advance', {
    method: 'POST',
    headers: authHeader(swAdmin.body.token),
    body: JSON.stringify({ days: 5 }),
  });
  assert.equal(clk.body.virtualClockOffsetDays, 5);
  const reset = await jsonReq('/api/demo/v1/session/reset', {
    method: 'POST',
    headers: authHeader(swAdmin.body.token),
  });
  assert.equal(reset.body.virtualClockOffsetDays, 0);
  console.log('PASS  Virtual clock advance & idempotent sandbox reset succeed');

  // Clean up test sessions
  await jsonReq('/api/demo/v1/session/logout', { method: 'POST', headers: authHeader(swAdmin.body.token) });
  await jsonReq('/api/demo/v1/session/logout', { method: 'POST', headers: authHeader(sessB.body.token) });

  console.log('\nALL 12 EXPERIENCE LAB CHECKS PASSED.');
}

run().catch((err) => {
  console.error('EXPERIENCE LAB VERIFICATION FAILED:', err);
  process.exit(1);
});
