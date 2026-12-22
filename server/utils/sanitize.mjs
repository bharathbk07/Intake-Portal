import { VALID_VERDICTS } from '../config/constants.mjs';

export function cleanString(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function sanitizeAnswersObject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  for (const [key, val] of Object.entries(raw).slice(0, 120)) {
    const safeKey = cleanString(key, 64);
    if (!safeKey) continue;
    if (typeof val === 'boolean') {
      clean[safeKey] = val;
    } else if (typeof val === 'string') {
      clean[safeKey] = val.slice(0, 2000);
    } else if (Array.isArray(val)) {
      clean[safeKey] = val
        .filter((item) => typeof item === 'string')
        .map((item) => item.slice(0, 200))
        .slice(0, 20);
    }
  }
  return clean;
}

export function sanitizeAiFollowUps(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const items = Array.isArray(raw.items)
    ? raw.items
        .slice(0, 10)
        .map((i) => ({
          id: cleanString(i?.id || '', 64),
          label: cleanString(i?.label || '', 240),
          reason: cleanString(i?.reason || '', 280),
          answer: cleanString(i?.answer || '', 1500),
        }))
        .filter((i) => i.id && i.label)
    : [];
  if (items.length === 0) return undefined;
  return {
    mode: raw.mode === 'litellm' ? 'litellm' : 'mock_fallback',
    fallbackUsed: Boolean(raw.fallbackUsed),
    model: cleanString(raw.model || 'unknown', 120),
    generatedAt: cleanString(raw.generatedAt || new Date().toISOString(), 40),
    reviewerBrief: cleanString(raw.reviewerBrief || '', 600),
    items,
  };
}

export function sanitizeExecutionReport(raw, actorName) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'Execution report must be an object.' };
  }
  const verdict = VALID_VERDICTS.has(raw.verdict) ? raw.verdict : null;
  if (!verdict) {
    return { error: 'Report verdict must be Pass, Conditional Pass, or Fail.' };
  }
  const findings = raw.findings && typeof raw.findings === 'object' ? raw.findings : {};
  const count = (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 9999 ? n : 0;
  };
  return {
    value: {
      verdict,
      summary: cleanString(raw.summary || '', 3000),
      observedMetrics: cleanString(raw.observedMetrics || '', 2000),
      recommendations: cleanString(raw.recommendations || '', 2000),
      findings: {
        critical: count(findings.critical),
        high: count(findings.high),
        medium: count(findings.medium),
        low: count(findings.low),
      },
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    },
  };
}
