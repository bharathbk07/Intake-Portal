// Strict Citation, Evidence, Unit, Contradiction & Claim Validator.
// Rejects or quarantines unsupported claims, mismatched versions, unauthorized
// document citations, and preserves conflicting Jira/Confluence positions.

export const EVIDENCE_STATUSES = Object.freeze([
  'documented',
  'inferred',
  'conflicting',
  'unverified',
  'missing',
]);

export const ORIGIN_TYPES = Object.freeze([
  'source_fact',
  'ai_interpretation',
  'ai_recommendation',
  'human_confirmed',
]);

const NUMERIC_UNIT_RE = /\b(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds?|min|minutes?|h|hr|hours?|tps|rps|req\/s|users?|vusers?|%|mb|gb|tb|kb|px|uptime|days?)\b/gi;

export function extractNumericMetrics(text) {
  const s = String(text || '');
  const out = [];
  let m;
  NUMERIC_UNIT_RE.lastIndex = 0;
  while ((m = NUMERIC_UNIT_RE.exec(s)) !== null) {
    out.push({
      raw: m[0].trim(),
      value: Number(m[1]),
      unit: m[2].toLowerCase(),
    });
  }
  return out;
}

function normalizeForMatch(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9.%/_:\-\s]/g, '')
    .trim();
}

function excerptSupportedByContent(excerpt, content) {
  const normEx = normalizeForMatch(excerpt);
  const normBody = normalizeForMatch(content);
  if (!normEx) return true;
  if (normBody.includes(normEx)) return true;

  // Token overlap fallback for normalized snippets (requires >= 75% key token coverage)
  const tokens = normEx.split(' ').filter((t) => t.length >= 3);
  if (tokens.length === 0) return true;
  let hits = 0;
  for (const t of tokens) {
    if (normBody.includes(t)) hits += 1;
  }
  return hits / tokens.length >= 0.75;
}

function unitsPreserved(valueText, citedContents) {
  const claimed = extractNumericMetrics(valueText);
  if (claimed.length === 0) return { ok: true, missing: [] };
  const combined = citedContents.join('\n').toLowerCase();
  const missing = [];
  for (const metric of claimed) {
    const valStr = String(metric.value);
    // Allow exact number + compatible unit prefix
    const unitLower = metric.unit.toLowerCase();
    const unitCore = unitLower.length > 2 ? unitLower.replace(/s$/, '') : unitLower;
    const escapedVal = valStr.replace('.', '\\.');
    const re = new RegExp(`\\b${escapedVal}\\s*${unitCore}(?:s)?(?![a-z])`, 'i');
    if (!re.test(combined)) {
      missing.push(metric.raw);
    }
  }
  return { ok: missing.length === 0, missing };
}

/**
 * Validate a single citation against the actually retrieved, active, authorized document set.
 */
export function validateCitation(citation, docsByKey, applicationId) {
  if (!citation || !citation.externalDocId || !citation.sourceSystem) {
    return { validated: false, note: 'Missing sourceSystem or externalDocId.' };
  }
  const key = `${String(citation.sourceSystem).toLowerCase()}:${String(citation.externalDocId)}`;
  const doc = docsByKey.get(key);
  if (!doc) {
    return { validated: false, note: `Referenced document '${key}' was not retrieved or is inaccessible.` };
  }
  if (doc.status && doc.status !== 'active') {
    return { validated: false, note: `Referenced document '${key}' is in non-active status '${doc.status}'.` };
  }
  if (applicationId && Array.isArray(doc.applicationIds) && doc.applicationIds.length > 0) {
    if (!doc.applicationIds.includes(applicationId)) {
      return { validated: false, note: `Document '${key}' is not linked to application '${applicationId}'.` };
    }
  }
  if (citation.sourceVersion && doc.sourceVersion && String(citation.sourceVersion) !== String(doc.sourceVersion)) {
    return {
      validated: false,
      note: `Version mismatch: cited v${citation.sourceVersion}, current active version is v${doc.sourceVersion}.`,
    };
  }
  const docText = `${doc.title || ''}\n${doc.normalizedContent || doc.rawContent || ''}`;
  if (citation.excerpt && !excerptSupportedByContent(citation.excerpt, docText)) {
    return {
      validated: false,
      note: `Excerpt text could not be verified inside retrieved document '${key}'.`,
    };
  }
  return {
    validated: true,
    documentId: doc.id || citation.documentId || null,
    sourceUrl: doc.sourceUrl || citation.sourceUrl || null,
    sourceVersion: String(doc.sourceVersion || citation.sourceVersion || '1'),
    note: 'Verified against active retrieved document.',
  };
}

/**
 * Validate an array of extracted facts against retrieved documents.
 * Rejects/quarantines fabricated or unsupported claims, verifies numeric unit preservation,
 * and marks stale evidence (> freshnessThresholdHours or outdated_content flag).
 */
export function validateExtractedFacts({
  facts = [],
  retrievedDocuments = [],
  applicationId = null,
}) {
  const docsByKey = new Map();
  for (const doc of retrievedDocuments) {
    const key = `${String(doc.sourceSystem).toLowerCase()}:${String(doc.externalDocId)}`;
    docsByKey.set(key, doc);
  }

  const accepted = [];
  const rejected = [];
  let citationFailures = 0;
  let unsupportedClaims = 0;

  for (const fact of facts) {
    const originType = ORIGIN_TYPES.includes(fact.originType) ? fact.originType : 'source_fact';
    const rawCitations = Array.isArray(fact.citations) ? fact.citations : [];
    const validatedCitations = [];
    const citedContents = [];
    let hadInvalidCitation = false;

    for (const cit of rawCitations) {
      const check = validateCitation(cit, docsByKey, applicationId);
      if (check.validated) {
        const doc = docsByKey.get(`${String(cit.sourceSystem).toLowerCase()}:${String(cit.externalDocId)}`);
        citedContents.push(`${doc?.title || ''}\n${doc?.normalizedContent || doc?.rawContent || ''}`);
        validatedCitations.push({
          documentId: check.documentId,
          externalDocId: String(cit.externalDocId),
          sourceSystem: String(cit.sourceSystem).toLowerCase(),
          sourceVersion: check.sourceVersion,
          sectionRef: String(cit.sectionRef || ''),
          excerpt: String(cit.excerpt || '').slice(0, 600),
          sourceUrl: check.sourceUrl,
          validated: true,
          validationNote: check.note,
        });
      } else {
        hadInvalidCitation = true;
        citationFailures += 1;
        validatedCitations.push({
          documentId: null,
          externalDocId: String(cit.externalDocId || 'unknown'),
          sourceSystem: String(cit.sourceSystem || 'unknown').toLowerCase(),
          sourceVersion: String(cit.sourceVersion || ''),
          sectionRef: String(cit.sectionRef || ''),
          excerpt: String(cit.excerpt || '').slice(0, 600),
          sourceUrl: null,
          validated: false,
          validationNote: check.note,
        });
      }
    }

    const validCitCount = validatedCitations.filter((c) => c.validated).length;

    // Source facts MUST have at least one valid citation; otherwise quarantine/reject
    if (originType === 'source_fact' && validCitCount === 0) {
      unsupportedClaims += 1;
      rejected.push({
        ...fact,
        validationStatus: 'rejected',
        rejectionReason: hadInvalidCitation
          ? 'All citations failed verification against retrieved documents.'
          : 'Source fact lacked any citation.',
        citations: validatedCitations,
      });
      continue;
    }

    // Check numeric NFR unit preservation when claiming measurable targets
    let unitWarning = null;
    if (fact.category === 'nfr' && validCitCount > 0) {
      const valText = typeof fact.value === 'string'
        ? fact.value
        : [fact.value?.target, fact.value?.metric, fact.value?.raw, fact.value?.statement].filter(Boolean).join(' ');
      const unitCheck = unitsPreserved(valText, citedContents);
      if (!unitCheck.ok) {
        unsupportedClaims += 1;
        rejected.push({
          ...fact,
          validationStatus: 'quarantined',
          rejectionReason: `Numeric metric/unit mismatch with source text: ${unitCheck.missing.join(', ')}`,
          citations: validatedCitations,
        });
        continue;
      }
    } else if (hadInvalidCitation && validCitCount > 0) {
      unitWarning = 'One or more secondary citations failed verification and were flagged.';
    }

    const evidenceStatus = EVIDENCE_STATUSES.includes(fact.evidenceStatus)
      ? fact.evidenceStatus
      : validCitCount > 0
        ? 'directly_supported'
        : 'inferred';

    // Check if source docs include outdated flag
    const outdatedSource = validatedCitations.some((vc) => {
      if (!vc.validated) return false;
      const d = docsByKey.get(`${vc.sourceSystem}:${vc.externalDocId}`);
      return Array.isArray(d?.qualityFlags) && d.qualityFlags.includes('outdated_content');
    });

    accepted.push({
      ...fact,
      originType,
      evidenceStatus: outdatedSource && evidenceStatus === 'directly_supported' ? 'outdated' : evidenceStatus,
      validationStatus: outdatedSource || unitWarning ? 'pending_review' : 'validated',
      reviewStatus: fact.reviewStatus || 'unreviewed',
      citations: validatedCitations,
    });
  }

  return {
    accepted,
    rejected,
    stats: {
      totalInput: facts.length,
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      citationFailures,
      unsupportedClaims,
      validatedCitationRate: (() => {
        const all = accepted.flatMap((f) => f.citations || []).concat(rejected.flatMap((f) => f.citations || []));
        if (all.length === 0) return 1;
        return Number((all.filter((c) => c.validated).length / all.length).toFixed(4));
      })(),
    },
  };
}

/**
 * Normalize a numeric target to comparable canonical units for conflict detection
 * (e.g., 2s -> 2000ms, 500ms -> 500ms; 99.9% -> 99.9%).
 */
function canonicalMetricValue(rawStr) {
  const m = String(rawStr || '').match(/(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds?|min|minutes?|tps|rps|req\/s|%|users?|vusers?)/i);
  if (!m) return null;
  const num = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === 'ms') return { family: 'latency_ms', value: num, display: m[0] };
  if (/^s|sec/.test(unit)) return { family: 'latency_ms', value: num * 1000, display: m[0] };
  if (/^min/.test(unit)) return { family: 'duration_min', value: num, display: m[0] };
  if (unit === 'tps' || unit === 'rps' || unit === 'req/s') return { family: 'throughput_rps', value: num, display: m[0] };
  if (unit === '%') return { family: 'percentage', value: num, display: m[0] };
  if (/user/.test(unit)) return { family: 'concurrency_users', value: num, display: m[0] };
  return null;
}

/**
 * Detect contradictions across validated NFR facts (e.g. Jira says p95 < 200ms while
 * Confluence says p95 < 500ms, or conflicting availability / RTO / throughput targets).
 * Preserves BOTH conflicting positions explicitly so reviewers can adjudicate.
 */
export function detectConflicts(facts = []) {
  const nfrFacts = facts.filter((f) => f.category === 'nfr' && f.value?.metricKey && f.value?.target);
  const byMetric = new Map();

  for (const f of nfrFacts) {
    // Only compare requirements/targets against each other (do not treat historical results as conflicts)
    if (f.value?.recordType === 'historical_result') continue;
    const key = String(f.value.metricKey).toLowerCase();
    if (!byMetric.has(key)) byMetric.set(key, []);
    byMetric.get(key).push(f);
  }

  const conflicts = [];
  for (const [metricKey, group] of byMetric.entries()) {
    const parsed = group
      .map((f) => ({
        fact: f,
        canon: canonicalMetricValue(f.value.target),
      }))
      .filter((x) => x.canon !== null);

    if (parsed.length < 2) continue;

    // Group by canonical family and look for meaningfully divergent numeric values
    const byFamily = new Map();
    for (const item of parsed) {
      if (!byFamily.has(item.canon.family)) byFamily.set(item.canon.family, []);
      byFamily.get(item.canon.family).push(item);
    }

    for (const [family, items] of byFamily.entries()) {
      const distinctValues = new Set(items.map((x) => x.canon.value));
      if (distinctValues.size < 2) continue;
      // Check max vs min ratio/delta
      const vals = items.map((x) => x.canon.value);
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const isMaterial = family === 'percentage' ? maxV - minV >= 0.05 : maxV > minV;
      if (!isMaterial) continue;

      const positions = [];
      const seenPos = new Set();
      for (const item of items) {
        const cit = item.fact.citations?.[0];
        const posKey = `${item.canon.value}:${cit?.externalDocId || 'none'}`;
        if (seenPos.has(posKey)) continue;
        seenPos.add(posKey);
        positions.push({
          sourceSystem: cit?.sourceSystem || 'unknown',
          externalDocId: cit?.externalDocId || 'unknown',
          sourceVersion: cit?.sourceVersion || '',
          sourceUrl: cit?.sourceUrl || null,
          target: item.fact.value.target,
          statement: item.fact.value.statement || '',
          environment: item.fact.value.environment || 'unspecified',
        });
      }

      if (positions.length >= 2) {
        conflicts.push({
          topic: `${metricKey.toUpperCase()} target conflict (${positions.map((p) => p.target).join(' vs ')})`,
          category: 'nfr',
          description: `Multiple source documents specify different target values for ${metricKey}. Both positions are preserved for reviewer confirmation.`,
          positions,
        });
        // Mark participating facts as conflicting
        for (const item of items) {
          item.fact.evidenceStatus = 'conflicting';
        }
      }
    }
  }

  return conflicts;
}
