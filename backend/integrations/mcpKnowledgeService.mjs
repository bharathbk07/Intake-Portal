import dns from 'node:dns/promises';
import net from 'node:net';
import { isSourceAuthorizationConfigured } from '../auth/authService.mjs';
import { synthesizeKnowledgeBaseWithLiteLlm } from './litellmService.mjs';

// Read-only MCP tool allowlist enforced strictly on the server.
// Write, transition, comment, or delete tools are never permitted.
export const ALLOWED_READ_ONLY_TOOLS = Object.freeze([
  {
    id: 'jira_search_issues',
    connector: 'jira',
    label: 'Search Jira Issues',
    description: 'Read-only JQL lookup scoped to allowed project keys.',
  },
  {
    id: 'jira_get_issue',
    connector: 'jira',
    label: 'Read Jira Story Details',
    description: 'Reads summary, status, labels, owner, and link for matched issues.',
  },
  {
    id: 'jira_get_acceptance_criteria',
    connector: 'jira',
    label: 'Read Story Acceptance Criteria',
    description: 'Extracts documented acceptance criteria from matched Jira stories.',
  },
  {
    id: 'confluence_search_pages',
    connector: 'confluence',
    label: 'Search Confluence Pages',
    description: 'Read-only CQL lookup scoped to allowed Confluence spaces.',
  },
  {
    id: 'confluence_get_page',
    connector: 'confluence',
    label: 'Read Confluence Page Content',
    description: 'Reads architecture, scope, and runbook excerpts for matched pages.',
  },
]);

export const ALLOWED_TOOL_IDS = new Set(ALLOWED_READ_ONLY_TOOLS.map((t) => t.id));

const SAFE_PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,19}$/;
const ENV_VAR_NAME_RE = /^[A-Z][A-Z0-9_]{2,63}$/;
const MAX_STORIES_PER_CONNECTION = 5;
const MAX_PAGES_PER_CONNECTION = 4;

export function sanitizeUntrustedText(value, maxLen = 500) {
  if (typeof value !== 'string') return '';
  // Remove control characters except standard spacing and collapse excess whitespace
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function isSafeHttpUrl(raw) {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw.trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password;
  } catch {
    return false;
  }
}

function isDisallowedIpAddress(ip) {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true; // unspecified, private, loopback
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('ff')) return true; // multicast
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIP(mapped) === 4) return isDisallowedIpAddress(mapped);
    }
    return false;
  }
  return true;
}

export async function validateSafeOutboundUrl(raw, { allowLoopbackForTest = false } = {}) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Endpoint URL is required.' };
  }
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, error: 'Endpoint URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Endpoint URL must use https:// or http://.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Endpoint URL must not contain embedded credentials.' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'Endpoint URL must not include query strings or fragments.' };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) {
    return { ok: false, error: 'Endpoint hostname is required.' };
  }

  if (allowLoopbackForTest) {
    return { ok: true, url: parsed };
  }

  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.internal')) {
    return { ok: false, error: 'Localhost and internal hostnames are blocked for outbound MCP connections.' };
  }

  if (net.isIP(hostname)) {
    if (isDisallowedIpAddress(hostname)) {
      return { ok: false, error: 'Private, loopback, and metadata IP addresses are blocked.' };
    }
    return { ok: true, url: parsed };
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      return { ok: false, error: 'Endpoint hostname did not resolve to any IP address.' };
    }
    for (const rec of records) {
      if (isDisallowedIpAddress(rec.address)) {
        return { ok: false, error: 'Endpoint resolves to a blocked private, loopback, or metadata IP address.' };
      }
    }
  } catch {
    return { ok: false, error: 'Unable to validate endpoint hostname resolution.' };
  }

  return { ok: true, url: parsed };
}

export function isServerAuthConfigured() {
  // Real session authentication is now enabled in Veritas NFT; keep source-level
  // Jira/Confluence authorization gated separately via isSourceAuthorizationConfigured().
  return true;
}

export function getMcpEnvStatus(connections = []) {
  const jiraUrl = (process.env.JIRA_MCP_BASE_URL || '').trim();
  const jiraToken = (process.env.JIRA_MCP_API_TOKEN || '').trim();
  const confUrl = (process.env.CONFLUENCE_MCP_BASE_URL || '').trim();
  const confToken = (process.env.CONFLUENCE_MCP_API_TOKEN || '').trim();

  let jiraHost = null;
  let jiraUrlValid = false;
  if (jiraUrl && isSafeHttpUrl(jiraUrl)) {
    jiraHost = new URL(jiraUrl).host;
    jiraUrlValid = true;
  }

  let confHost = null;
  let confUrlValid = false;
  if (confUrl && isSafeHttpUrl(confUrl)) {
    confHost = new URL(confUrl).host;
    confUrlValid = true;
  }

  const secretVarStatus = {};
  for (const conn of Array.isArray(connections) ? connections : []) {
    if (conn?.secretEnvVar && ENV_VAR_NAME_RE.test(conn.secretEnvVar)) {
      secretVarStatus[conn.secretEnvVar] = Boolean((process.env[conn.secretEnvVar] || '').trim());
    }
  }

  return {
    serverAuthConfigured: isServerAuthConfigured(),
    sourceAuthorizationConfigured: isSourceAuthorizationConfigured(),
    jira: {
      urlConfigured: jiraUrlValid,
      endpointHost: jiraHost,
      tokenConfigured: Boolean(jiraToken),
    },
    confluence: {
      urlConfigured: confUrlValid,
      endpointHost: confHost,
      tokenConfigured: Boolean(confToken),
    },
    secretVarStatus,
    serverEnvVars: [
      'JIRA_MCP_BASE_URL',
      'JIRA_MCP_API_TOKEN',
      'CONFLUENCE_MCP_BASE_URL',
      'CONFLUENCE_MCP_API_TOKEN',
    ],
  };
}

export function computeMcpStatus(settings, connections = [], demoMode = false) {
  const env = getMcpEnvStatus(connections);
  const mode = settings?.mode === 'live_mcp' ? 'live_mcp' : 'synthetic_demo';
  const enabled = Boolean(settings?.enabled);
  const activeConns = (Array.isArray(connections) ? connections : []).filter((c) => c?.enabled);
  const hasActiveJira = activeConns.some((c) => c.connector === 'jira');
  const hasActiveConf = activeConns.some((c) => c.connector === 'confluence');
  const liveReady =
    env.serverAuthConfigured &&
    env.sourceAuthorizationConfigured &&
    (hasActiveJira || hasActiveConf);

  let effectiveState = 'not_configured';
  if (!enabled) {
    effectiveState = 'disabled';
  } else if (demoMode && mode === 'synthetic_demo') {
    effectiveState = 'synthetic_demo';
  } else if (activeConns.length === 0) {
    effectiveState = 'not_configured';
  } else if (!env.sourceAuthorizationConfigured) {
    effectiveState = 'blocked_auth_required';
  } else if (liveReady) {
    effectiveState = 'connected_live';
  }

  return {
    enabled,
    mode,
    effectiveState,
    demoMode: Boolean(demoMode),
    autoRunOnAssign: Boolean(settings?.autoRunOnAssign),
    jiraEnabled: Boolean(settings?.jiraEnabled),
    confluenceEnabled: Boolean(settings?.confluenceEnabled),
    timeoutMs: Number(settings?.timeoutMs || 10000),
    allowedJiraProjects: Array.isArray(settings?.allowedJiraProjects)
      ? settings.allowedJiraProjects.filter((k) => SAFE_PROJECT_KEY_RE.test(k))
      : [],
    allowedConfluenceSpaces: Array.isArray(settings?.allowedConfluenceSpaces)
      ? settings.allowedConfluenceSpaces.filter((k) => SAFE_PROJECT_KEY_RE.test(k))
      : [],
    enabledTools: Array.isArray(settings?.enabledTools)
      ? settings.enabledTools.filter((t) => ALLOWED_TOOL_IDS.has(t))
      : [],
    demoScenario: settings?.demoScenario || 'normal',
    updatedAt: settings?.updatedAt || null,
    updatedBy: settings?.updatedBy || null,
    connectionCount: Array.isArray(connections) ? connections.length : 0,
    activeConnectionCount: activeConns.length,
    env,
    readOnlyToolsCatalog: ALLOWED_READ_ONLY_TOOLS,
    sources: {
      credentials: 'server_env',
      endpoints: 'admin_settings',
      agentConfig: 'admin_settings',
      authGate: 'server_policy',
    },
  };
}

// Execute a single allowlisted read-only MCP JSON-RPC 2.0 `tools/call` over HTTP.
// Never logs tokens, headers, or raw source payloads.
export async function callMcpReadOnlyTool({
  connection,
  toolId,
  args = {},
  timeoutMsOverride,
  allowLoopbackForTest = false,
}) {
  if (!ALLOWED_TOOL_IDS.has(toolId)) {
    throw new Error(`Tool '${sanitizeUntrustedText(toolId, 48)}' is blocked by the read-only allowlist.`);
  }
  const connectorPrefix = `${connection?.connector || ''}_`;
  if (!toolId.startsWith(connectorPrefix)) {
    throw new Error(`Tool '${toolId}' does not match connector '${connection?.connector}'.`);
  }
  const connTools = new Set(Array.isArray(connection?.enabledTools) ? connection.enabledTools : []);
  if (!connTools.has(toolId)) {
    throw new Error(`Tool '${toolId}' is disabled for connection '${sanitizeUntrustedText(connection?.name, 48)}'.`);
  }

  const urlCheck = await validateSafeOutboundUrl(connection?.endpointUrl, { allowLoopbackForTest });
  if (!urlCheck.ok) {
    throw new Error(`Blocked outbound URL: ${urlCheck.error}`);
  }

  const secretEnvVar = String(connection?.secretEnvVar || '').trim();
  if (!ENV_VAR_NAME_RE.test(secretEnvVar)) {
    throw new Error('Invalid server secret environment variable reference.');
  }
  const token = (process.env[secretEnvVar] || '').trim();
  if (!token && !allowLoopbackForTest) {
    throw new Error(`Missing server secret environment variable '${secretEnvVar}'.`);
  }

  const timeoutMs = Math.min(30000, Math.max(2000, Number(timeoutMsOverride || connection?.timeoutMs || 10000)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(urlCheck.url.toString(), {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: controller.signal,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `veritas-${toolId}-${Date.now()}`,
        method: 'tools/call',
        params: {
          name: toolId,
          arguments: args,
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Upstream MCP returned HTTP ${response.status}`);
    }

    const body = await response.json();
    if (body?.error) {
      const code = typeof body.error.code === 'number' ? body.error.code : 'rpc_error';
      const msg = sanitizeUntrustedText(body.error.message || 'MCP tool call failed', 140);
      throw new Error(`MCP error (${code}): ${msg}`);
    }

    const result = body?.result;
    // Standard MCP result supports either structuredContent or text JSON inside content[0].text
    if (result?.structuredContent && typeof result.structuredContent === 'object') {
      return result.structuredContent;
    }
    if (Array.isArray(result?.content)) {
      const textItem = result.content.find((c) => c && c.type === 'text' && typeof c.text === 'string');
      if (textItem) {
        try {
          return JSON.parse(textItem.text);
        } catch {
          return { text: sanitizeUntrustedText(textItem.text, 2000) };
        }
      }
    }
    return result && typeof result === 'object' ? result : {};
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`MCP tool '${toolId}' timed out after ${timeoutMs}ms.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeJiraStory(raw, allowedProjects) {
  if (!raw || typeof raw !== 'object') return null;
  const key = sanitizeUntrustedText(raw.key || '', 32).toUpperCase();
  if (!key || !/^[A-Z][A-Z0-9_]{1,19}-\d{1,7}$/.test(key)) return null;
  const project = sanitizeUntrustedText(raw.project || key.split('-')[0], 20).toUpperCase();
  if (allowedProjects.size > 0 && !allowedProjects.has(project)) return null;

  const rawUrl = typeof raw.sourceUrl === 'string' ? raw.sourceUrl.trim() : '';
  const acList = Array.isArray(raw.acceptanceCriteria)
    ? raw.acceptanceCriteria
        .map((c) => sanitizeUntrustedText(c, 280))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  return {
    key,
    project,
    title: sanitizeUntrustedText(raw.title || raw.summary || key, 200),
    status: sanitizeUntrustedText(raw.status || 'Unknown', 40),
    owner: sanitizeUntrustedText(raw.owner || 'Unassigned', 80),
    summary: sanitizeUntrustedText(raw.description || raw.summary || '', 600),
    acceptanceCriteria: acList,
    acceptanceCriteriaAvailable: acList.length > 0,
    sourceUrl: rawUrl && isSafeHttpUrl(rawUrl) && rawUrl.startsWith('https://') ? rawUrl : null,
  };
}

function normalizeConfluencePage(raw, allowedSpaces) {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeUntrustedText(String(raw.id || ''), 48);
  if (!id || !/^[A-Za-z0-9_-]{2,48}$/.test(id)) return null;
  const space = sanitizeUntrustedText(raw.space || '', 20).toUpperCase();
  if (allowedSpaces.size > 0 && !allowedSpaces.has(space)) return null;

  const rawUrl = typeof raw.sourceUrl === 'string' ? raw.sourceUrl.trim() : '';
  return {
    id,
    space,
    title: sanitizeUntrustedText(raw.title || id, 200),
    updatedAt: sanitizeUntrustedText(raw.updatedAt || '', 40) || 'Unknown',
    excerpt: sanitizeUntrustedText(raw.excerpt || raw.body || '', 900),
    sourceUrl: rawUrl && isSafeHttpUrl(rawUrl) && rawUrl.startsWith('https://') ? rawUrl : null,
  };
}

// Synthetic catalog isolated strictly to explicit VERITAS_DEMO_MODE=true testing.
const SYNTHETIC_JIRA_STORIES = [
  {
    key: 'PAY-412',
    project: 'PAY',
    title: 'Multi-currency ledger checkout & settlement idempotency',
    status: 'Done',
    owner: 'Core Payments Team',
    labels: ['checkout', 'payment', 'gateway', 'ledger', 'fx', 'payout', 'e2e', 'performance'],
    summary:
      'Implemented idempotent settlement writes with retry-safe webhook callbacks across EUR/USD/GBP checkout rails.',
    acceptanceCriteria: [
      'Replaying the same settlement idempotency key produces exactly one ledger entry and HTTP 200 OK.',
      'Checkout API maintains p95 < 180ms and p99 < 420ms at 4,500+ RPS peak load.',
      'Webhook settlement notifications deliver within 90 seconds with exponential backoff on 5xx responses.',
    ],
    sourceUrl: 'https://jira.example.invalid/browse/PAY-412',
  },
  {
    key: 'PAY-438',
    project: 'PAY',
    title: 'Soak endurance heap guardrails & connection pool recycling',
    status: 'In QA',
    owner: 'Platform Performance',
    labels: ['soak', 'heap', 'memory', 'checkout', 'payment', 'gateway', 'performance', 'rps', 'latency'],
    summary:
      'Tuned HikariCP pool sizing and JVM GC pause budgets for 8-hour sustained endurance testing.',
    acceptanceCriteria: [
      'Heap memory drift stays under 3% across an 8-hour continuous soak window.',
      'GC pause p99 remains below 40ms with zero exhausted DB pool connections.',
      'No 5xx error spike exceeds 0.05% during scheduled hourly token cleanup jobs.',
    ],
    sourceUrl: 'https://jira.example.invalid/browse/PAY-438',
  },
  {
    key: 'PLAT-289',
    project: 'PLAT',
    title: 'Cross-service E2E contract tests for merchant onboarding & KYC',
    status: 'Done',
    owner: 'Merchant Growth Squad',
    labels: ['kyc', 'merchant', 'onboarding', 'ocr', 'webhook', 'document', 'e2e'],
    summary:
      'Automated UI + REST suite validating document upload, OCR webhook ingestion, risk scoring, and merchant activation.',
    acceptanceCriteria: [
      'Desktop Chrome, WebKit, and 390px mobile viewport journeys pass with zero console errors.',
      'Synthetic KYC PDF upload triggers OCR webhook and risk engine decision within 30 seconds.',
      'Activation notification routes to MailHog sink in staging (no external email dispatched).',
    ],
    sourceUrl: 'https://jira.example.invalid/browse/PLAT-289',
  },
  {
    key: 'RES-315',
    project: 'RES',
    title: 'Multi-AZ database failover & retry storm circuit breaker',
    status: 'Done',
    owner: 'Core SRE',
    labels: ['resilience', 'chaos', 'failover', 'az', 'region', 'database', 'postgres', 'kafka', 'latency', 'circuit', 'rto', 'rpo'],
    summary:
      'Added jittered backoff limits and circuit breakers protecting upstream callers during primary DB termination.',
    acceptanceCriteria: [
      'Regional or AZ failover restores full read/write traffic inside RTO < 5 minutes with RPO = 0.',
      'Upstream callers cap retries at 2 attempts with jitter and open circuits at 50% error rate over 10s.',
      'SEV2 paging alert triggers within 2 minutes of injected primary degradation.',
    ],
    sourceUrl: 'https://jira.example.invalid/browse/RES-315',
  },
  {
    key: 'IDN-174',
    project: 'IDN',
    title: 'OAuth 2.0 token rotation & KMS key rollover resilience',
    status: 'Done',
    owner: 'Identity Platform',
    labels: ['oauth', 'oidc', 'token', 'kms', 'identity', 'jwt', 'security', 'rotation', 'tenant'],
    summary:
      'Dual-key JWKS signing window allowing zero-downtime key rotation across downstream mTLS services.',
    acceptanceCriteria: [
      'Revoked and expired access tokens are rejected at the API gateway within 60 seconds.',
      'Cross-tenant BOLA/IDOR requests return HTTP 403 and emit immutable audit log events.',
      'Active sessions validate seamlessly across overlapping primary and secondary signing keys.',
    ],
    sourceUrl: 'https://jira.example.invalid/browse/IDN-174',
  },
];

const SYNTHETIC_CONFLUENCE_PAGES = [
  {
    id: 'CONF-8810',
    space: 'ARCH',
    title: 'Payments Checkout & FX Settlement End-to-End Scope Blueprint',
    updatedAt: '2026-12-10',
    labels: ['checkout', 'payment', 'gateway', 'fx', 'payout', 'ledger', 'e2e', 'performance'],
    excerpt:
      'End-to-end scope spans API ingress, fraud scoring, ledger persistence, async Kafka payout events, and downstream reconciliation.',
    sourceUrl: 'https://confluence.example.invalid/spaces/ARCH/pages/8810',
  },
  {
    id: 'CONF-8904',
    space: 'QA',
    title: 'Standard E2E Release Readiness & Sign-Off Checklist',
    updatedAt: '2026-12-14',
    labels: ['e2e', 'kyc', 'merchant', 'checkout', 'payout', 'onboarding', 'batch', 'partner'],
    excerpt:
      'Requires 100% critical journey pass rate, zero open P0/P1 defects, verified test data reset scripts, and named go/no-go engineering sign-off.',
    sourceUrl: 'https://confluence.example.invalid/spaces/QA/pages/8904',
  },
  {
    id: 'CONF-8752',
    space: 'SRE',
    title: 'GameDay Failover Runbook & Post-Drill Cleanup Protocol',
    updatedAt: '2026-12-08',
    labels: ['resilience', 'chaos', 'failover', 'az', 'database', 'postgres', 'rto', 'rpo', 'soak', 'performance'],
    excerpt:
      'Defines safe fault-injection blast radius controls, automated rollback smoke checks, and database checksum reconciliation after primary termination.',
    sourceUrl: 'https://confluence.example.invalid/spaces/SRE/pages/8752',
  },
];

function extractRequestHaystack(request) {
  const answerVals = Object.values(request.answers || {})
    .map((v) => (Array.isArray(v) ? v.join(' ') : typeof v === 'boolean' ? '' : String(v || '')))
    .join(' ');
  const aiVals = (request.aiFollowUps?.items || [])
    .map((i) => `${i.label} ${i.answer}`)
    .join(' ');
  return [
    request.id,
    request.title,
    request.applicationName,
    request.businessUnit,
    request.category,
    request.environment,
    request.nextStep,
    answerVals,
    aiVals,
  ]
    .join(' ')
    .toLowerCase();
}

function buildSearchKeywords(request) {
  const raw = `${request.title || ''} ${request.applicationName || ''} ${request.category || ''}`;
  const tokens = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'api', 'new'].includes(w));
  return Array.from(new Set(tokens)).slice(0, 6).join(' ');
}

function scoreMatch(haystack, item, category) {
  let score = 0;
  for (const lbl of item.labels) {
    if (lbl === category) score += 3;
    else if (haystack.includes(lbl)) score += 2;
  }
  return score;
}

function buildEndToEndScopeBullets(request, matchedPages) {
  const ans = request.answers || {};
  const bullets = [];
  const scopeText =
    typeof ans['q-change-scope'] === 'string' && ans['q-change-scope'].trim()
      ? sanitizeUntrustedText(ans['q-change-scope'], 500)
      : 'Not provided in intake request — confirm scope boundaries with submitter before execution.';

  bullets.push({ label: 'Submitted Scope', detail: scopeText, sourceRef: request.id });

  if (typeof ans['q-e2e-dependencies'] === 'string' && ans['q-e2e-dependencies'].trim()) {
    bullets.push({
      label: 'Downstream Dependencies',
      detail: sanitizeUntrustedText(ans['q-e2e-dependencies'], 350),
      sourceRef: request.id,
    });
  }
  if (Array.isArray(ans['q-e2e-browsers-channels']) && ans['q-e2e-browsers-channels'].length > 0) {
    bullets.push({
      label: 'Execution Channels',
      detail: ans['q-e2e-browsers-channels'].map((v) => sanitizeUntrustedText(v, 80)).join(', '),
      sourceRef: request.id,
    });
  }
  if (typeof ans['q-perf-latency'] === 'string' && ans['q-perf-latency'].trim()) {
    bullets.push({
      label: 'Performance SLOs',
      detail: sanitizeUntrustedText(ans['q-perf-latency'], 250),
      sourceRef: request.id,
    });
  }
  if (typeof ans['q-res-rto-rpo'] === 'string' && ans['q-res-rto-rpo'].trim()) {
    bullets.push({
      label: 'Resilience Objectives',
      detail: sanitizeUntrustedText(ans['q-res-rto-rpo'], 250),
      sourceRef: request.id,
    });
  }
  if (typeof ans['q-e2e-acceptance-criteria'] === 'string' && ans['q-e2e-acceptance-criteria'].trim()) {
    bullets.push({
      label: 'Request Sign-Off Criteria',
      detail: sanitizeUntrustedText(ans['q-e2e-acceptance-criteria'], 350),
      sourceRef: request.id,
    });
  }
  if (matchedPages.length > 0) {
    bullets.push({
      label: 'Confluence Context',
      detail: matchedPages[0].excerpt,
      sourceRef: `${matchedPages[0].space}:${matchedPages[0].id}`,
    });
  }
  return bullets;
}

export async function generateKnowledgeBase({
  request,
  mcpSettings,
  connections = [],
  litellmSettings = null,
  demoMode = false,
  scenarioOverride,
  allowLoopbackForTest = false,
}) {
  const status = computeMcpStatus(mcpSettings, connections, demoMode);
  const nowIso = new Date().toISOString();
  const trace = [];
  const missingData = [];
  const errors = [];

  // Guard 1: Master disabled switch
  if (!status.enabled) {
    return {
      requestId: request.id,
      status: 'not_configured',
      dataSource: 'none',
      isSynthetic: false,
      generatedAt: nowIso,
      headline: 'MCP Agent Workflow Disabled',
      statusMessage:
        'MCP retrieval is turned off in Admin → Portal & Users → MCP Connections. Only submitted intake data is shown.',
      scopeDetails: {
        summary: `Request ${request.id} (${request.applicationName}) scope pulled from intake submission only.`,
        bullets: buildEndToEndScopeBullets(request, []),
      },
      synthesisMode: 'none',
      synthesisModel: null,
      synthesisNotice: null,
      citedKeys: [],
      jiraStories: [],
      confluencePages: [],
      missingData: ['MCP agent retrieval is disabled by Admin settings.'],
      errors: [],
      toolTrace: [],
    };
  }

  // --- Explicit Synthetic Demo Mode ONLY (disabled in normal dev/QA runtime) ---
  if (demoMode && status.mode !== 'live_mcp') {
    const scenario =
      ['normal', 'missing_data', 'connection_error'].includes(scenarioOverride)
        ? scenarioOverride
        : status.demoScenario || 'normal';
    const enabledTools = new Set(status.enabledTools);
    const haystack = extractRequestHaystack(request);

    if (scenario === 'connection_error') {
      return {
        requestId: request.id,
        status: 'connection_error',
        dataSource: 'synthetic_demo',
        isSynthetic: true,
        generatedAt: nowIso,
        headline: 'MCP Source Connection Failed (Synthetic Demo)',
        statusMessage: 'Simulated connector failure. No stories or acceptance criteria were invented.',
        scopeDetails: {
          summary: `Request ${request.id} (${request.applicationName}) — upstream connectors returned errors.`,
          bullets: buildEndToEndScopeBullets(request, []),
        },
        synthesisMode: 'none',
        synthesisModel: null,
        synthesisNotice: null,
        citedKeys: [],
        jiraStories: [],
        confluencePages: [],
        missingData: ['Prior Jira stories and Confluence pages unavailable due to simulated error.'],
        errors: ['Simulated Jira timeout.', 'Simulated Confluence HTTP 503.'],
        toolTrace: [
          { tool: 'jira_search_issues', connector: 'jira', status: 'error', detail: 'Simulated timeout.', durationMs: 420 },
          { tool: 'confluence_search_pages', connector: 'confluence', status: 'error', detail: 'Simulated HTTP 503.', durationMs: 310 },
        ],
      };
    }

    const allowedProjects = new Set(status.allowedJiraProjects);
    const allowedSpaces = new Set(status.allowedConfluenceSpaces);
    const jiraStories =
      scenario === 'missing_data' || !status.jiraEnabled || !enabledTools.has('jira_search_issues')
        ? []
        : SYNTHETIC_JIRA_STORIES.filter((s) => allowedProjects.size === 0 || allowedProjects.has(s.project))
            .map((s) => ({ s, score: scoreMatch(haystack, s, request.category) }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 3)
            .map(({ s }) => ({
              key: s.key,
              project: s.project,
              title: s.title,
              status: s.status,
              owner: s.owner,
              summary: s.summary,
              acceptanceCriteria: enabledTools.has('jira_get_acceptance_criteria') ? s.acceptanceCriteria : [],
              acceptanceCriteriaAvailable: enabledTools.has('jira_get_acceptance_criteria'),
              sourceUrl: isSafeHttpUrl(s.sourceUrl) ? s.sourceUrl : null,
            }));

    const confluencePages =
      scenario === 'missing_data' || !status.confluenceEnabled || !enabledTools.has('confluence_search_pages')
        ? []
        : SYNTHETIC_CONFLUENCE_PAGES.filter((p) => allowedSpaces.size === 0 || allowedSpaces.has(p.space))
            .map((p) => ({ p, score: scoreMatch(haystack, p, request.category) }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 2)
            .map(({ p }) => ({
              id: p.id,
              space: p.space,
              title: p.title,
              updatedAt: p.updatedAt,
              excerpt: p.excerpt,
              sourceUrl: isSafeHttpUrl(p.sourceUrl) ? p.sourceUrl : null,
            }));

    if (jiraStories.length === 0) missingData.push('No synthetic Jira stories matched this request.');
    if (confluencePages.length === 0) missingData.push('No synthetic Confluence pages matched this request.');

    const bullets = buildEndToEndScopeBullets(request, confluencePages);
    const synthesis = await synthesizeKnowledgeBaseWithLiteLlm({
      request,
      scopeBullets: bullets,
      jiraStories,
      confluencePages,
      missingData,
      errors,
      runtimeSettings: litellmSettings,
    });

    return {
      requestId: request.id,
      status: missingData.length > 0 ? 'partial_missing_data' : 'ready_synthetic',
      dataSource: 'synthetic_demo',
      isSynthetic: true,
      generatedAt: nowIso,
      headline:
        missingData.length === 0
          ? 'Request Knowledge Base Ready (Synthetic Demo)'
          : 'Partial Knowledge Base — Some Data Missing (Synthetic Demo)',
      statusMessage: 'Synthesized strictly from synthetic demo records (VERITAS_DEMO_MODE=true).',
      scopeDetails: { summary: synthesis.summary, bullets },
      synthesisMode: synthesis.synthesisMode,
      synthesisModel: synthesis.synthesisModel,
      synthesisNotice: synthesis.synthesisNotice,
      citedKeys: synthesis.citedKeys,
      jiraStories,
      confluencePages,
      missingData,
      errors,
      toolTrace: [
        { tool: 'jira_search_issues', connector: 'jira', status: jiraStories.length > 0 ? 'ok' : 'empty', detail: `Matched ${jiraStories.length} synthetic issue(s).`, durationMs: 120 },
        { tool: 'confluence_search_pages', connector: 'confluence', status: confluencePages.length > 0 ? 'ok' : 'empty', detail: `Matched ${confluencePages.length} synthetic page(s).`, durationMs: 95 },
      ],
    };
  }

  // --- Normal Dev/QA Runtime (Real Configurable MCP Transport — ZERO Synthetic Fixtures) ---
  const activeConnections = (Array.isArray(connections) ? connections : []).filter((c) => {
    if (!c?.enabled) return false;
    if (c.connector === 'jira' && !status.jiraEnabled) return false;
    if (c.connector === 'confluence' && !status.confluenceEnabled) return false;
    return true;
  });

  if (activeConnections.length === 0) {
    return {
      requestId: request.id,
      status: 'not_configured',
      dataSource: 'none',
      isSynthetic: false,
      generatedAt: nowIso,
      headline: 'No Jira or Confluence MCP Connections Configured',
      statusMessage:
        'Add and enable at least one Jira or Confluence MCP connection in Admin → Portal & Users → MCP Connections to enable source retrieval.',
      scopeDetails: {
        summary: `Request ${request.id} (${request.applicationName}) scope pulled from submitted intake data only.`,
        bullets: buildEndToEndScopeBullets(request, []),
      },
      synthesisMode: 'none',
      synthesisModel: null,
      synthesisNotice: null,
      citedKeys: [],
      jiraStories: [],
      confluencePages: [],
      missingData: ['No enabled Jira or Confluence MCP connection exists in Admin settings.'],
      errors: [],
      toolTrace: [],
    };
  }

  // Fail closed for real external MCP access until per-user source authorization exists
  if (!isSourceAuthorizationConfigured() && !allowLoopbackForTest) {
    const blockedTrace = activeConnections.map((c) => ({
      tool: 'source_auth_gate',
      connector: c.connector,
      status: 'blocked',
      detail: `Blocked outbound call to '${sanitizeUntrustedText(c.name, 48)}': per-user source authorization provider is not configured.`,
      durationMs: 1,
    }));
    return {
      requestId: request.id,
      status: 'auth_required',
      dataSource: 'none',
      isSynthetic: false,
      generatedAt: nowIso,
      headline: 'External MCP Access Blocked (Source Authorization Required)',
      statusMessage:
        'Signed-in Veritas sessions are active, but outbound Jira/Confluence MCP calls remain fail-closed until per-user source authorization (such as OAuth token exchange) is configured on the server.',
      scopeDetails: {
        summary: `Request ${request.id} (${request.applicationName}) scope shown from submitted intake data only. No external Jira or Confluence call was made.`,
        bullets: buildEndToEndScopeBullets(request, []),
      },
      synthesisMode: 'none',
      synthesisModel: null,
      synthesisNotice: null,
      citedKeys: [],
      jiraStories: [],
      confluencePages: [],
      missingData: [
        'Per-user Jira/Confluence source authorization provider is not configured.',
        'Source credentials and live external endpoints have not been validated.',
      ],
      errors: [
        'Fail-closed policy prevented outbound MCP transport without verified source-level authorization.',
      ],
      toolTrace: blockedTrace,
    };
  }

  // Execute real read-only JSON-RPC MCP tool calls across configured connections
  const globalAllowedTools = new Set(status.enabledTools);
  const keywords = buildSearchKeywords(request);
  const matchedStories = [];
  const matchedPages = [];
  const seenStoryKeys = new Set();
  const seenPageIds = new Set();

  for (const conn of activeConnections) {
    const connTools = new Set(Array.isArray(conn.enabledTools) ? conn.enabledTools : []);
    const allowedScopes = new Set(
      (Array.isArray(conn.allowedScopes) ? conn.allowedScopes : []).filter((k) => SAFE_PROJECT_KEY_RE.test(k)),
    );

    if (conn.connector === 'jira') {
      if (!globalAllowedTools.has('jira_search_issues') || !connTools.has('jira_search_issues')) {
        trace.push({
          tool: 'jira_search_issues',
          connector: 'jira',
          status: 'blocked',
          detail: `Skipped on '${conn.name}': jira_search_issues disabled.`,
          durationMs: 1,
        });
        missingData.push(`Jira search tool disabled on connection '${conn.name}'.`);
        continue;
      }

      const start = Date.now();
      try {
        const searchRes = await callMcpReadOnlyTool({
          connection: conn,
          toolId: 'jira_search_issues',
          args: {
            query: keywords,
            projectKeys: Array.from(allowedScopes),
            limit: MAX_STORIES_PER_CONNECTION,
          },
          timeoutMsOverride: Math.min(conn.timeoutMs || 10000, status.timeoutMs),
          allowLoopbackForTest,
        });
        const items = Array.isArray(searchRes?.issues) ? searchRes.issues.slice(0, MAX_STORIES_PER_CONNECTION) : [];
        let added = 0;

        for (const item of items) {
          let storyData = item;
          const candidateKey = sanitizeUntrustedText(item?.key || '', 32).toUpperCase();
          const candidateProj = sanitizeUntrustedText(item?.project || candidateKey.split('-')[0] || '', 20).toUpperCase();
          if (allowedScopes.size > 0 && candidateProj && !allowedScopes.has(candidateProj)) {
            continue;
          }
          if (candidateKey && globalAllowedTools.has('jira_get_issue') && connTools.has('jira_get_issue')) {
            try {
              const detailRes = await callMcpReadOnlyTool({
                connection: conn,
                toolId: 'jira_get_issue',
                args: { key: candidateKey },
                timeoutMsOverride: Math.min(conn.timeoutMs || 10000, status.timeoutMs),
                allowLoopbackForTest,
              });
              if (detailRes?.issue && typeof detailRes.issue === 'object') {
                storyData = { ...storyData, ...detailRes.issue };
              }
            } catch (detErr) {
              errors.push(`Jira detail read failed for ${candidateKey}: ${sanitizeUntrustedText(detErr?.message || 'error', 120)}`);
            }
          }

          if (
            candidateKey &&
            globalAllowedTools.has('jira_get_acceptance_criteria') &&
            connTools.has('jira_get_acceptance_criteria')
          ) {
            try {
              const acRes = await callMcpReadOnlyTool({
                connection: conn,
                toolId: 'jira_get_acceptance_criteria',
                args: { key: candidateKey },
                timeoutMsOverride: Math.min(conn.timeoutMs || 10000, status.timeoutMs),
                allowLoopbackForTest,
              });
              if (Array.isArray(acRes?.acceptanceCriteria)) {
                storyData = { ...storyData, acceptanceCriteria: acRes.acceptanceCriteria };
              }
            } catch (acErr) {
              errors.push(`Jira AC read failed for ${candidateKey}: ${sanitizeUntrustedText(acErr?.message || 'error', 120)}`);
            }
          }

          const normalized = normalizeJiraStory(storyData, allowedScopes);
          if (normalized && !seenStoryKeys.has(normalized.key)) {
            seenStoryKeys.add(normalized.key);
            matchedStories.push(normalized);
            added += 1;
          }
        }

        trace.push({
          tool: 'jira_search_issues',
          connector: 'jira',
          status: added > 0 ? 'ok' : 'empty',
          detail: `Connection '${conn.name}' returned ${added} validated Jira issue(s).`,
          durationMs: Date.now() - start,
        });
        if (added === 0) {
          missingData.push(`No matching Jira stories returned from '${conn.name}'.`);
        }
      } catch (err) {
        const msg = sanitizeUntrustedText(err?.message || 'Jira MCP request failed.', 140);
        trace.push({
          tool: 'jira_search_issues',
          connector: 'jira',
          status: 'error',
          detail: `Connection '${conn.name}' failed: ${msg}`,
          durationMs: Date.now() - start,
        });
        errors.push(`Jira connection '${conn.name}' error: ${msg}`);
      }
    } else if (conn.connector === 'confluence') {
      if (!globalAllowedTools.has('confluence_search_pages') || !connTools.has('confluence_search_pages')) {
        trace.push({
          tool: 'confluence_search_pages',
          connector: 'confluence',
          status: 'blocked',
          detail: `Skipped on '${conn.name}': confluence_search_pages disabled.`,
          durationMs: 1,
        });
        missingData.push(`Confluence search tool disabled on connection '${conn.name}'.`);
        continue;
      }

      const start = Date.now();
      try {
        const searchRes = await callMcpReadOnlyTool({
          connection: conn,
          toolId: 'confluence_search_pages',
          args: {
            query: keywords,
            spaceKeys: Array.from(allowedScopes),
            limit: MAX_PAGES_PER_CONNECTION,
          },
          timeoutMsOverride: Math.min(conn.timeoutMs || 10000, status.timeoutMs),
          allowLoopbackForTest,
        });
        const items = Array.isArray(searchRes?.pages) ? searchRes.pages.slice(0, MAX_PAGES_PER_CONNECTION) : [];
        let added = 0;

        for (const item of items) {
          let pageData = item;
          const candidateId = sanitizeUntrustedText(String(item?.id || ''), 48);
          const candidateSpace = sanitizeUntrustedText(String(item?.space || ''), 20).toUpperCase();
          if (allowedScopes.size > 0 && candidateSpace && !allowedScopes.has(candidateSpace)) {
            continue;
          }
          if (candidateId && globalAllowedTools.has('confluence_get_page') && connTools.has('confluence_get_page')) {
            try {
              const pageRes = await callMcpReadOnlyTool({
                connection: conn,
                toolId: 'confluence_get_page',
                args: { id: candidateId },
                timeoutMsOverride: Math.min(conn.timeoutMs || 10000, status.timeoutMs),
                allowLoopbackForTest,
              });
              if (pageRes?.page && typeof pageRes.page === 'object') {
                pageData = { ...pageData, ...pageRes.page };
              }
            } catch (pErr) {
              errors.push(`Confluence read failed for ${candidateId}: ${sanitizeUntrustedText(pErr?.message || 'error', 120)}`);
            }
          }

          const normalized = normalizeConfluencePage(pageData, allowedScopes);
          if (normalized && !seenPageIds.has(normalized.id)) {
            seenPageIds.add(normalized.id);
            matchedPages.push(normalized);
            added += 1;
          }
        }

        trace.push({
          tool: 'confluence_search_pages',
          connector: 'confluence',
          status: added > 0 ? 'ok' : 'empty',
          detail: `Connection '${conn.name}' returned ${added} validated Confluence page(s).`,
          durationMs: Date.now() - start,
        });
        if (added === 0) {
          missingData.push(`No matching Confluence pages returned from '${conn.name}'.`);
        }
      } catch (err) {
        const msg = sanitizeUntrustedText(err?.message || 'Confluence MCP request failed.', 140);
        trace.push({
          tool: 'confluence_search_pages',
          connector: 'confluence',
          status: 'error',
          detail: `Connection '${conn.name}' failed: ${msg}`,
          durationMs: Date.now() - start,
        });
        errors.push(`Confluence connection '${conn.name}' error: ${msg}`);
      }
    }
  }

  const bullets = buildEndToEndScopeBullets(request, matchedPages);
  const synthesis = await synthesizeKnowledgeBaseWithLiteLlm({
    request,
    scopeBullets: bullets,
    jiraStories: matchedStories,
    confluencePages: matchedPages,
    missingData,
    errors,
    runtimeSettings: litellmSettings,
  });

  const hasRecords = matchedStories.length > 0 || matchedPages.length > 0;
  let finalStatus = 'ready_live';
  let headline = 'Request Knowledge Base Ready';
  let statusMessage = 'Retrieved via configured read-only MCP connections and validated against allowed scopes.';

  if (!hasRecords && errors.length > 0) {
    finalStatus = 'connection_error';
    headline = 'MCP Source Connection Failed';
    statusMessage = 'Unable to retrieve Jira or Confluence records due to connector errors. No source content was invented.';
  } else if (!hasRecords || missingData.length > 0 || errors.length > 0) {
    finalStatus = 'partial_missing_data';
    headline = 'Partial Knowledge Base — Gaps or Errors Detected';
    statusMessage = 'Some source records were missing or failed to load. Explicit gaps and errors are listed below.';
  }

  return {
    requestId: request.id,
    status: finalStatus,
    dataSource: hasRecords ? 'live_mcp' : 'none',
    isSynthetic: false,
    generatedAt: nowIso,
    headline,
    statusMessage,
    scopeDetails: {
      summary: synthesis.summary,
      bullets,
    },
    synthesisMode: synthesis.synthesisMode,
    synthesisModel: synthesis.synthesisModel,
    synthesisNotice: synthesis.synthesisNotice,
    citedKeys: synthesis.citedKeys,
    jiraStories: matchedStories,
    confluencePages: matchedPages,
    missingData,
    errors,
    toolTrace: trace,
  };
}
