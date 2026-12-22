// Hybrid deterministic Application Identity Resolver.
// AI ranking is optional and never grants additional source access scopes.

export function normalizeAppKey(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function tokenize(input) {
  return new Set(
    normalizeAppKey(input)
      .split(' ')
      .filter((t) => t.length >= 2 && !['v1', 'v2', 'v3', 'app', 'service', 'api', 'the'].includes(t)),
  );
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  return inter / (a.size + b.size - inter);
}

/**
 * Resolve an incoming request's application identity against the canonical registry.
 * Order:
 *  1. Exact APM / external ID match
 *  2. Exact normalized application name match
 *  3. Known alias match
 *  4. Configured Jira project mapping match (from request metadata/answers)
 *  5. Configured Confluence space mapping match
 *  6. Controlled fuzzy token match (flagged pending_review if ambiguous)
 */
export function resolveApplicationIdentity({
  applicationName,
  apmId = null,
  jiraProjectKeys = [],
  confluenceSpaceKeys = [],
  applications = [],
}) {
  const normTarget = normalizeAppKey(applicationName);
  const normApm = apmId ? String(apmId).trim().toLowerCase() : '';
  const jiraSet = new Set(jiraProjectKeys.map((k) => String(k || '').trim().toUpperCase()).filter(Boolean));
  const confSet = new Set(confluenceSpaceKeys.map((k) => String(k || '').trim().toUpperCase()).filter(Boolean));
  const targetTokens = tokenize(applicationName);

  const candidates = [];

  for (const app of applications) {
    if (app.lifecycleStatus === 'archived') continue;
    const normAppName = normalizeAppKey(app.name);
    const appApm = app.apmId ? String(app.apmId).trim().toLowerCase() : '';
    const aliases = (app.aliases || []).map((a) => normalizeAppKey(typeof a === 'string' ? a : a.alias));
    const appJira = new Set(
      (app.sources || []).filter((s) => s.sourceSystem === 'jira' && s.enabled).map((s) => s.scopeKey.toUpperCase()),
    );
    const appConf = new Set(
      (app.sources || []).filter((s) => s.sourceSystem === 'confluence' && s.enabled).map((s) => s.scopeKey.toUpperCase()),
    );

    if (normApm && appApm && normApm === appApm) {
      candidates.push({ app, method: 'exact_apm_id', score: 1.0, requiresConfirmation: false });
      continue;
    }
    if (normTarget && normAppName && normTarget === normAppName) {
      candidates.push({ app, method: 'exact_name', score: 0.98, requiresConfirmation: false });
      continue;
    }
    if (normTarget && aliases.includes(normTarget)) {
      candidates.push({ app, method: 'exact_alias', score: 0.95, requiresConfirmation: false });
      continue;
    }

    let jiraOverlap = 0;
    for (const k of jiraSet) if (appJira.has(k)) jiraOverlap += 1;
    let confOverlap = 0;
    for (const k of confSet) if (appConf.has(k)) confOverlap += 1;

    if (jiraOverlap > 0) {
      candidates.push({
        app,
        method: 'jira_project_mapping',
        score: Math.min(0.92, 0.78 + jiraOverlap * 0.07),
        requiresConfirmation: jiraOverlap === 1 && confOverlap === 0,
      });
      continue;
    }
    if (confOverlap > 0) {
      candidates.push({
        app,
        method: 'confluence_space_mapping',
        score: Math.min(0.88, 0.72 + confOverlap * 0.07),
        requiresConfirmation: true,
      });
      continue;
    }

    // Controlled fuzzy matching (never auto-confirms without reviewer review)
    let bestFuzzy = jaccard(targetTokens, tokenize(app.name));
    for (const al of aliases) {
      bestFuzzy = Math.max(bestFuzzy, jaccard(targetTokens, tokenize(al)));
    }
    if (normTarget && normAppName && (normAppName.includes(normTarget) || normTarget.includes(normAppName))) {
      bestFuzzy = Math.max(bestFuzzy, 0.65);
    }
    if (bestFuzzy >= 0.45) {
      candidates.push({
        app,
        method: 'fuzzy_match',
        score: Number(bestFuzzy.toFixed(3)),
        requiresConfirmation: true,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    return {
      status: 'unresolved',
      bestMatch: null,
      candidates: [],
      requiresConfirmation: true,
    };
  }

  const top = candidates[0];
  const second = candidates[1];
  const ambiguous = Boolean(second && Math.abs(top.score - second.score) < 0.12 && top.score < 0.95);

  if (ambiguous || top.requiresConfirmation) {
    return {
      status: 'ambiguous',
      bestMatch: top,
      candidates: candidates.slice(0, 5),
      requiresConfirmation: true,
    };
  }

  return {
    status: 'resolved',
    bestMatch: top,
    candidates: candidates.slice(0, 5),
    requiresConfirmation: false,
  };
}
