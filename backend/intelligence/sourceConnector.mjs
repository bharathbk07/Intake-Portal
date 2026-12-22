import { callMcpReadOnlyTool, sanitizeUntrustedText } from '../integrations/mcpKnowledgeService.mjs';
import { isSourceAuthorizationConfigured } from '../auth/authService.mjs';

/**
 * Abstract connector interface contract implemented by MCP, REST, and Fixture adapters:
 *  - discoverCapabilities()
 *  - validateConnection()
 *  - discoverSources(scope)
 *  - fetchDocument(reference)
 *  - fetchChanges(checkpoint)
 *  - fetchPermissions(reference)
 *  - normalizeDocument(document)
 */

// Lightweight per-connection circuit breaker (in-process)
const circuitState = new Map();

function getCircuit(key) {
  const cur = circuitState.get(key) || { failures: 0, openUntil: 0 };
  if (cur.openUntil && Date.now() > cur.openUntil) {
    return { failures: 0, openUntil: 0 };
  }
  return cur;
}

export function recordConnectorOutcome(key, ok, { threshold = 3, cooldownMs = 60000 } = {}) {
  const cur = getCircuit(key);
  if (ok) {
    circuitState.set(key, { failures: 0, openUntil: 0 });
    return;
  }
  const failures = cur.failures + 1;
  circuitState.set(key, {
    failures,
    openUntil: failures >= threshold ? Date.now() + cooldownMs : 0,
  });
}

export function isCircuitOpen(key) {
  const cur = getCircuit(key);
  return Boolean(cur.openUntil && Date.now() < cur.openUntil);
}

export function getCircuitSnapshot() {
  const out = {};
  for (const [k, v] of circuitState.entries()) {
    out[k] = {
      failures: v.failures,
      open: Boolean(v.openUntil && Date.now() < v.openUntil),
      openUntil: v.openUntil ? new Date(v.openUntil).toISOString() : null,
    };
  }
  return out;
}

export function resetCircuitBreakers() {
  circuitState.clear();
}

export async function withRetryBackoff(fn, { maxRetries = 2, baseMs = 400, isRetryable = () => true } = {}) {
  let attempt = 0;
  let lastErr;
  while (attempt <= maxRetries) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxRetries || !isRetryable(err)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 150);
      const retryAfterMs = Number(err?.retryAfterMs) || 0;
      const delay = Math.max(retryAfterMs, baseMs * (2 ** attempt) + jitter);
      await new Promise((r) => setTimeout(r, Math.min(delay, 10000)));
      attempt += 1;
    }
  }
  throw lastErr;
}

/**
 * MCP Read-Only Connector Adapter wrapping existing SSRF-guarded JSON-RPC transport.
 * Explicitly reports capability limitations (e.g., MCP alone may not expose deletions or ACLs).
 */
export function createMcpSourceConnector({ connection, timeoutMs = 10000, allowLoopbackForTest = false }) {
  const system = connection.connector; // 'jira' | 'confluence'
  const circuitKey = `mcp:${connection.id || system}`;

  return {
    name: `mcp_${system}`,
    system,
    connectionId: connection.id || 'default',

    async discoverCapabilities() {
      const enabledTools = new Set(connection.enabledTools || []);
      return {
        transport: 'mcp_json_rpc',
        sourceSystem: system,
        pagination: true,
        incrementalSync: false,
        deletionDetection: false,
        versionHistory: false,
        permissionDiscovery: false,
        attachments: false,
        supportedOperations: Array.from(enabledTools),
        limitations: [
          'MCP tool surface does not natively expose full deletion tombstones or per-document ACL trees.',
          'Use periodic full reconciliation or an approved direct read-only REST adapter for complete sync guarantees.',
        ],
      };
    },

    async validateConnection() {
      if (!isSourceAuthorizationConfigured() && !allowLoopbackForTest) {
        return {
          ok: false,
          status: 'auth_required',
          message: 'Per-user source authorization provider is not configured on the server.',
        };
      }
      if (isCircuitOpen(circuitKey)) {
        return { ok: false, status: 'circuit_open', message: 'Circuit breaker is open after repeated failures.' };
      }
      return {
        ok: Boolean(connection.enabled && connection.endpointUrl),
        status: connection.enabled ? 'configured_fail_closed' : 'disabled',
        message: connection.enabled ? 'Connection settings valid; outbound execution gated by source authorization.' : 'Connection disabled.',
      };
    },

    async discoverSources(scope) {
      if (!isSourceAuthorizationConfigured() && !allowLoopbackForTest) {
        const err = new Error('Source authorization required before discovering remote records.');
        err.classification = 'auth_required';
        throw err;
      }
      if (isCircuitOpen(circuitKey)) {
        const err = new Error(`Circuit breaker open for connection '${connection.name}'.`);
        err.classification = 'circuit_open';
        throw err;
      }
      const limit = Math.min(50, Math.max(1, Number(scope.maxRecords || 25)));
      const toolId = system === 'jira' ? 'jira_search_issues' : 'confluence_search_pages';
      const args = system === 'jira'
        ? { query: scope.query || '', projectKeys: scope.scopeKeys || [], limit }
        : { query: scope.query || '', spaceKeys: scope.scopeKeys || [], limit };
      try {
        const res = await withRetryBackoff(
          () => callMcpReadOnlyTool({ connection, toolId, args, timeoutMsOverride: timeoutMs, allowLoopbackForTest }),
          { maxRetries: 1, baseMs: 300, isRetryable: (e) => /timeout|HTTP 429|HTTP 503|HTTP 502/i.test(String(e?.message || '')) },
        );
        recordConnectorOutcome(circuitKey, true);
        const list = system === 'jira' ? (res?.issues || []) : (res?.pages || []);
        return list.slice(0, limit).map((item) => ({
          externalDocId: String(system === 'jira' ? item.key : item.id),
          sourceSystem: system,
          scopeKey: String(system === 'jira' ? (item.project || scope.scopeKeys?.[0] || '') : (item.space || scope.scopeKeys?.[0] || '')).toUpperCase(),
          title: sanitizeUntrustedText(item.title || item.summary || String(item.key || item.id), 240),
          sourceUrl: item.sourceUrl || null,
          modifiedAt: item.updatedAt || null,
          raw: item,
        }));
      } catch (err) {
        recordConnectorOutcome(circuitKey, false);
        throw err;
      }
    },

    async fetchDocument(reference) {
      if (!isSourceAuthorizationConfigured() && !allowLoopbackForTest) {
        const err = new Error('Source authorization required.');
        err.classification = 'auth_required';
        throw err;
      }
      const toolId = system === 'jira' ? 'jira_get_issue' : 'confluence_get_page';
      const args = system === 'jira' ? { key: reference.externalDocId } : { id: reference.externalDocId };
      const res = await callMcpReadOnlyTool({ connection, toolId, args, timeoutMsOverride: timeoutMs, allowLoopbackForTest });
      const data = system === 'jira' ? (res?.issue || reference.raw || {}) : (res?.page || reference.raw || {});
      return this.normalizeDocument({ ...reference, raw: data });
    },

    async fetchChanges(checkpoint) {
      // MCP baseline falls back to bounded discoverSources; reports unsupported native watermark
      const refs = await this.discoverSources({
        scopeKeys: checkpoint.scopeKeys || [],
        query: checkpoint.query || '',
        maxRecords: checkpoint.maxRecords || 50,
      });
      return {
        documents: refs,
        deletedExternalIds: [],
        nextCursor: null,
        supportsIncremental: false,
        watermarkModifiedAt: new Date().toISOString(),
      };
    },

    async fetchPermissions() {
      // Fail-closed metadata: MCP does not return ACLs
      return {
        discovered: false,
        permissions: [{ principalType: 'role', principalId: 'admin' }],
        note: 'Source ACLs unavailable via MCP; defaulted to least-privilege admin-only until verified.',
      };
    },

    normalizeDocument(ref) {
      const r = ref.raw || {};
      const ac = Array.isArray(r.acceptanceCriteria) ? r.acceptanceCriteria.map((x) => `- ${x}`).join('\n') : '';
      const rawContent = system === 'jira'
        ? [r.summary || '', r.description || '', ac ? `## Acceptance Criteria\n${ac}` : '', r.comments ? `## Comments\n${JSON.stringify(r.comments)}` : '']
          .filter(Boolean).join('\n\n')
        : String(r.body || r.excerpt || '');
      return {
        sourceSystem: system,
        sourceInstanceId: connection.id || 'default',
        externalDocId: ref.externalDocId,
        scopeKey: ref.scopeKey,
        title: ref.title || ref.externalDocId,
        sourceUrl: ref.sourceUrl || r.sourceUrl || null,
        rawContent,
        contentType: r.contentType || 'text/markdown',
        sourceVersion: String(r.version || r.updatedAt || '1'),
        sourceModifiedAt: r.updatedAt || ref.modifiedAt || new Date().toISOString(),
        parentExternalId: r.parentId || null,
        metadata: {
          status: r.status || null,
          owner: r.owner || null,
          labels: Array.isArray(r.labels) ? r.labels : [],
          issueType: r.issueType || (system === 'jira' ? 'Story' : 'Page'),
          components: Array.isArray(r.components) ? r.components : [],
          fixVersions: Array.isArray(r.fixVersions) ? r.fixVersions : [],
        },
        permissions: [{ principalType: 'role', principalId: 'admin' }],
      };
    },
  };
}

/**
 * Direct Read-Only REST Adapter boundary (prepared for production bulk sync,
 * pagination, deletion detection, and ACL discovery). Disabled until configured.
 */
export function createDirectRestAdapterBoundary({ system }) {
  return {
    name: `rest_${system}_adapter`,
    system,
    operational: false,
    async discoverCapabilities() {
      return {
        transport: 'direct_rest_read_only',
        sourceSystem: system,
        operational: false,
        reason: 'Requires approved read-only service identity, base URL, and OAuth/token vault configuration.',
        plannedCapabilities: ['pagination', 'incremental_updated_since', 'deletion_reconciliation', 'version_history', 'acl_discovery'],
      };
    },
  };
}

/**
 * Strictly isolated Synthetic Fixture Connector for automated tests, AI evaluation,
 * and explicit VERITAS_DEMO_MODE=true verification. NEVER used in normal dev/QA runtime.
 */
export function createFixtureSourceConnector({ system, documents = [], deletedExternalIds = [], failWith = null }) {
  return {
    name: `fixture_${system}`,
    system,
    connectionId: `fixture_${system}`,
    async discoverCapabilities() {
      return {
        transport: 'synthetic_fixture',
        sourceSystem: system,
        pagination: true,
        incrementalSync: true,
        deletionDetection: true,
        versionHistory: true,
        permissionDiscovery: true,
        attachments: false,
      };
    },
    async validateConnection() {
      if (failWith) return { ok: false, status: 'error', message: failWith };
      return { ok: true, status: 'synthetic_fixture', message: 'Isolated synthetic test fixture connector.' };
    },
    async discoverSources(scope) {
      if (failWith) throw new Error(failWith);
      const allowed = new Set((scope.scopeKeys || []).map((k) => k.toUpperCase()));
      const filtered = documents.filter((d) => allowed.size === 0 || allowed.has(String(d.scopeKey || '').toUpperCase()));
      const limit = Math.min(Number(scope.maxRecords || 50), filtered.length);
      return filtered.slice(0, limit).map((d) => ({ ...d, sourceSystem: system }));
    },
    async fetchDocument(reference) {
      if (failWith) throw new Error(failWith);
      return this.normalizeDocument(reference);
    },
    async fetchChanges(checkpoint) {
      if (failWith) throw new Error(failWith);
      const since = checkpoint?.watermarkModifiedAt || null;
      const allowed = new Set((checkpoint.scopeKeys || []).map((k) => k.toUpperCase()));
      const matched = documents.filter((d) => {
        const inScope = allowed.size === 0 || allowed.has(String(d.scopeKey || '').toUpperCase());
        if (!inScope) return false;
        if (since && d.sourceModifiedAt && d.sourceModifiedAt <= since) return false;
        return true;
      });
      const maxMod = documents.reduce((acc, d) => (d.sourceModifiedAt && d.sourceModifiedAt > acc ? d.sourceModifiedAt : acc), since || '');
      return {
        documents: matched.map((d) => ({ ...d, sourceSystem: system })),
        deletedExternalIds,
        nextCursor: null,
        supportsIncremental: true,
        watermarkModifiedAt: maxMod || new Date().toISOString(),
      };
    },
    async fetchPermissions(reference) {
      return {
        discovered: true,
        permissions: reference.permissions || [
          { principalType: 'role', principalId: 'admin' },
          { principalType: 'role', principalId: 'reviewer' },
          { principalType: 'role', principalId: 'team_member' },
        ],
      };
    },
    normalizeDocument(ref) {
      return {
        sourceSystem: system,
        sourceInstanceId: `fixture_${system}`,
        externalDocId: String(ref.externalDocId),
        scopeKey: String(ref.scopeKey || '').toUpperCase(),
        title: String(ref.title || ref.externalDocId),
        sourceUrl: ref.sourceUrl || null,
        rawContent: String(ref.rawContent || ''),
        contentType: ref.contentType || 'text/markdown',
        sourceVersion: String(ref.sourceVersion || '1'),
        sourceCreatedAt: ref.sourceCreatedAt || ref.sourceModifiedAt || new Date().toISOString(),
        sourceModifiedAt: ref.sourceModifiedAt || new Date().toISOString(),
        parentExternalId: ref.parentExternalId || null,
        metadata: ref.metadata || {},
        permissions: ref.permissions || [
          { principalType: 'role', principalId: 'admin' },
          { principalType: 'role', principalId: 'reviewer' },
          { principalType: 'role', principalId: 'team_member' },
        ],
        isDemoFixture: true,
      };
    },
  };
}
