const DEFAULT_CATEGORY_LABELS = {
  e2e: 'End-to-End Quality Engineering',
  performance: 'Performance Engineering',
  resilience: 'Resilience & Chaos Engineering',
  security: 'Security & Penetration Audit',
  cadf: 'CADF Testing & Engineering',
  client_implementation: 'Client Implementation Testing & Engineering',
};

function buildTrackRegistry(tracks) {
  const valid = new Set();
  const labels = {};
  if (Array.isArray(tracks) && tracks.length > 0) {
    for (const t of tracks) {
      if (!t || typeof t.id !== 'string') continue;
      const id = t.id.trim().toLowerCase();
      if (!id) continue;
      valid.add(id);
      labels[id] = typeof t.label === 'string' && t.label.trim() ? t.label.trim() : id;
    }
    return { valid, labels };
  }
  for (const [id, label] of Object.entries(DEFAULT_CATEGORY_LABELS)) {
    valid.add(id);
    labels[id] = label;
  }
  return { valid, labels };
}
const VALID_PRIORITIES = new Set(['P0 - Critical', 'P1 - High', 'P2 - Standard']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;

export function cleanControlChars(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function cleanMultilineText(value, maxLen = 2000) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

export function isValidIsoDate(raw) {
  if (typeof raw !== 'string' || !DATE_RE.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  if (y < 2020 || y > 2050 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

export function isValidEmail(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  return EMAIL_RE.test(trimmed);
}

export function evaluateBranchCondition(condition, answers) {
  if (!condition || typeof condition !== 'object') return true;
  const raw = answers[condition.dependsOnQuestionId];
  const expected = typeof condition.value === 'string' ? condition.value.trim() : '';

  switch (condition.operator) {
    case 'is_true':
      return raw === true;
    case 'is_false':
      return raw === false;
    case 'equals':
      if (typeof raw === 'string') return raw === expected;
      if (Array.isArray(raw)) return raw.includes(expected);
      return false;
    case 'not_equals':
      if (raw === undefined || raw === null || raw === '') return false;
      if (typeof raw === 'string') return raw !== expected;
      if (Array.isArray(raw)) return !raw.includes(expected);
      return true;
    case 'includes':
      if (Array.isArray(raw)) return raw.includes(expected);
      if (typeof raw === 'string') return raw.toLowerCase().includes(expected.toLowerCase());
      return false;
    default:
      return true;
  }
}

export function isQuestionActiveServer(question, allQuestions, category, answers, visited = new Set()) {
  if (!question || !question.isVisible) return false;
  if (question.categoryScope !== 'all' && question.categoryScope !== category) return false;
  if (!question.condition) return true;

  if (visited.has(question.id)) return true;
  visited.add(question.id);

  const parent = allQuestions.find((q) => q.id === question.condition.dependsOnQuestionId);
  if (!parent) {
    return evaluateBranchCondition(question.condition, answers);
  }
  if (!isQuestionActiveServer(parent, allQuestions, category, answers, visited)) {
    return false;
  }
  return evaluateBranchCondition(question.condition, answers);
}

function normalizeAndValidateSingleAnswer(q, rawVal) {
  if (rawVal === undefined || rawVal === null) {
    return { empty: true, value: undefined };
  }
  if (q.type === 'boolean') {
    if (typeof rawVal !== 'boolean') {
      return { error: `"${q.label}" must be Yes or No.` };
    }
    return { empty: false, value: rawVal };
  }
  if (q.type === 'multiselect') {
    if (!Array.isArray(rawVal)) {
      return { error: `"${q.label}" must be a list of selected options.` };
    }
    const allowed = Array.isArray(q.options) && q.options.length > 0 ? new Set(q.options) : null;
    const cleaned = [];
    const seen = new Set();
    for (const entry of rawVal.slice(0, 20)) {
      if (typeof entry !== 'string') {
        return { error: `"${q.label}" contains an invalid option.` };
      }
      const val = cleanControlChars(entry, 200);
      if (!val || seen.has(val)) continue;
      if (allowed && !allowed.has(val)) {
        return { error: `"${q.label}" contains an unrecognized option.` };
      }
      seen.add(val);
      cleaned.push(val);
    }
    return { empty: cleaned.length === 0, value: cleaned };
  }
  if (q.type === 'select') {
    if (typeof rawVal !== 'string') {
      return { error: `"${q.label}" must be a single selected option.` };
    }
    const val = cleanControlChars(rawVal, 200);
    if (!val) return { empty: true, value: '' };
    if (Array.isArray(q.options) && q.options.length > 0 && !q.options.includes(val)) {
      return { error: `"${q.label}" contains an unrecognized option.` };
    }
    return { empty: false, value: val };
  }
  if (q.type === 'date') {
    if (typeof rawVal !== 'string') {
      return { error: `"${q.label}" must be a valid date.` };
    }
    const val = cleanControlChars(rawVal, 20);
    if (!val) return { empty: true, value: '' };
    if (!isValidIsoDate(val)) {
      return { error: `"${q.label}" must use YYYY-MM-DD format.` };
    }
    return { empty: false, value: val };
  }
  if (q.type === 'number') {
    const str = typeof rawVal === 'number' && Number.isFinite(rawVal)
      ? String(rawVal)
      : typeof rawVal === 'string'
        ? cleanControlChars(rawVal, 40)
        : null;
    if (str === null) {
      return { error: `"${q.label}" must be a number.` };
    }
    if (!str) return { empty: true, value: '' };
    if (!/^-?\d+(\.\d+)?$/.test(str)) {
      return { error: `"${q.label}" must be a valid number.` };
    }
    return { empty: false, value: str };
  }
  if (typeof rawVal !== 'string') {
    return { error: `"${q.label}" must be text.` };
  }
  const maxLen = q.type === 'textarea' ? 2000 : 400;
  const val = q.type === 'textarea' ? cleanMultilineText(rawVal, maxLen) : cleanControlChars(rawVal, maxLen);
  return { empty: val.length === 0, value: val };
}

export function sanitizePublicAiFollowUps(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, 10) : [];
  const items = [];
  for (const i of rawItems) {
    if (!i || typeof i !== 'object' || Array.isArray(i)) continue;
    const id = cleanControlChars(i.id || '', 64).replace(/[^a-zA-Z0-9_-]/g, '-');
    const label = cleanControlChars(i.label || '', 240);
    const reason = cleanControlChars(i.reason || '', 280);
    const answer = cleanMultilineText(i.answer || '', 1500);
    if (!id || !label || !answer) continue;
    items.push({ id, label, reason, answer });
  }
  if (items.length === 0) return undefined;
  return {
    mode: raw.mode === 'litellm' ? 'litellm' : 'mock_fallback',
    fallbackUsed: Boolean(raw.fallbackUsed),
    model: cleanControlChars(raw.model || 'unknown', 120),
    generatedAt: new Date().toISOString(),
    reviewerBrief: cleanControlChars(raw.reviewerBrief || '', 600),
    items,
  };
}

export function validatePublicIntakeSubmission(rawBody, settings, questions, tracks) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, statusCode: 400, error: 'Request payload must be a JSON object.' };
  }

  // Honeypot anti-bot field (hidden from real users)
  if (typeof rawBody.website === 'string' && rawBody.website.trim().length > 0) {
    return { ok: false, statusCode: 400, error: 'Submission rejected.' };
  }

  if (!settings?.submissionsOpen) {
    return {
      ok: false,
      statusCode: 403,
      error: settings?.pausedMessage || 'New intake submissions are currently paused.',
    };
  }

  const registry = buildTrackRegistry(tracks);
  const submitterName = cleanControlChars(rawBody.submitterName, 100);
  const submitterEmail = cleanControlChars(rawBody.submitterEmail, 160).toLowerCase();
  const title = cleanControlChars(rawBody.title, 180);
  const applicationName = cleanControlChars(rawBody.applicationName, 140);
  const businessUnit = cleanControlChars(rawBody.businessUnit, 120);
  const category = cleanControlChars(rawBody.category, 32).toLowerCase();
  const priority = cleanControlChars(rawBody.priority, 32);
  const targetReleaseDate = cleanControlChars(rawBody.targetReleaseDate, 32);
  const environment = cleanControlChars(rawBody.environment, 100);

  if (submitterName.length < 2) {
    return { ok: false, statusCode: 400, error: 'Please enter your full name (2–100 characters).' };
  }
  if (!isValidEmail(submitterEmail)) {
    return { ok: false, statusCode: 400, error: 'Please enter a valid contact email address.' };
  }
  if (title.length < 3) {
    return { ok: false, statusCode: 400, error: 'Request title must be at least 3 characters.' };
  }
  if (applicationName.length < 2) {
    return { ok: false, statusCode: 400, error: 'Application or service name is required.' };
  }
  if (businessUnit.length < 2) {
    return { ok: false, statusCode: 400, error: 'Owning team or business unit is required.' };
  }
  if (environment.length < 2) {
    return { ok: false, statusCode: 400, error: 'Target test environment is required.' };
  }
  if (!isValidIsoDate(targetReleaseDate)) {
    return { ok: false, statusCode: 400, error: 'Target release date must be a valid YYYY-MM-DD date.' };
  }
  if (!registry.valid.has(category)) {
    return { ok: false, statusCode: 400, error: 'Invalid testing track category.' };
  }
  if (!settings.enabledCategories?.[category]) {
    return {
      ok: false,
      statusCode: 403,
      error: `The "${registry.labels[category] || category}" track is currently disabled.`,
    };
  }
  if (!VALID_PRIORITIES.has(priority)) {
    return { ok: false, statusCode: 400, error: 'Invalid priority level.' };
  }

  const rawAnswers =
    rawBody.answers && typeof rawBody.answers === 'object' && !Array.isArray(rawBody.answers)
      ? rawBody.answers
      : {};

  // First pass: normalize candidate answers for visible track questions so branching evaluates on clean values
  const visibleQuestions = (Array.isArray(questions) ? questions : []).filter(
    (q) => q && q.isVisible && (q.categoryScope === 'all' || q.categoryScope === category),
  );
  const preliminaryAnswers = {};
  for (const q of visibleQuestions) {
    if (!Object.prototype.hasOwnProperty.call(rawAnswers, q.id)) continue;
    const checked = normalizeAndValidateSingleAnswer(q, rawAnswers[q.id]);
    if (!checked.error && !checked.empty) {
      preliminaryAnswers[q.id] = checked.value;
    }
  }

  // Second pass: determine active questions along chosen branch and enforce types, options, and requiredness
  const prunedAnswers = {};
  for (const q of visibleQuestions) {
    if (!isQuestionActiveServer(q, visibleQuestions, category, preliminaryAnswers)) {
      continue;
    }
    const checked = normalizeAndValidateSingleAnswer(q, rawAnswers[q.id]);
    if (checked.error) {
      return { ok: false, statusCode: 400, error: checked.error };
    }
    const isRequired =
      Boolean(q.required) || (q.id === 'q-arch-diagram' && Boolean(settings.requireArchitectureLink));
    if (isRequired && checked.empty) {
      return { ok: false, statusCode: 400, error: `Required field missing: "${q.label}".` };
    }
    if (!checked.empty) {
      prunedAnswers[q.id] = checked.value;
    }
  }

  return {
    ok: true,
    value: {
      title,
      applicationName,
      businessUnit,
      category,
      categoryLabel: registry.labels[category] || category,
      priority,
      targetReleaseDate,
      environment,
      submitterName,
      submitterEmail,
      answers: prunedAnswers,
      aiFollowUps: sanitizePublicAiFollowUps(rawBody.aiFollowUps),
    },
  };
}

export function validatePublicFollowUpsRequest(rawBody, settings, questions, tracks) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, statusCode: 400, error: 'Request payload must be a JSON object.' };
  }
  if (!settings?.submissionsOpen) {
    return {
      ok: false,
      statusCode: 403,
      error: settings?.pausedMessage || 'New intake submissions are currently paused.',
    };
  }
  const registry = buildTrackRegistry(tracks);
  const category = cleanControlChars(rawBody.category, 32).toLowerCase();
  if (!registry.valid.has(category)) {
    return { ok: false, statusCode: 400, error: 'Invalid testing track category.' };
  }
  if (!settings.enabledCategories?.[category]) {
    return { ok: false, statusCode: 403, error: 'Selected testing track is currently disabled.' };
  }

  const visibleById = new Map();
  for (const q of Array.isArray(questions) ? questions : []) {
    if (q && q.isVisible && (q.categoryScope === 'all' || q.categoryScope === category)) {
      visibleById.set(q.id, q);
    }
  }

  const rawAnswers =
    rawBody.answers && typeof rawBody.answers === 'object' && !Array.isArray(rawBody.answers)
      ? rawBody.answers
      : {};
  const safeAnswers = {};
  const safeLabels = {};
  let count = 0;
  for (const [key, val] of Object.entries(rawAnswers)) {
    if (count >= 80) break;
    const q = visibleById.get(key);
    if (!q) continue;
    const checked = normalizeAndValidateSingleAnswer(q, val);
    if (checked.error || checked.empty) continue;
    safeAnswers[q.id] = checked.value;
    safeLabels[q.id] = cleanControlChars(q.label, 140);
    count += 1;
  }

  const priority = cleanControlChars(rawBody.priority, 32);
  return {
    ok: true,
    value: {
      category,
      categoryLabel: registry.labels[category] || category,
      title: cleanControlChars(rawBody.title, 180),
      applicationName: cleanControlChars(rawBody.applicationName, 140),
      businessUnit: cleanControlChars(rawBody.businessUnit, 120),
      priority: VALID_PRIORITIES.has(priority) ? priority : 'P1 - High',
      targetReleaseDate: isValidIsoDate(rawBody.targetReleaseDate) ? rawBody.targetReleaseDate : '',
      environment: cleanControlChars(rawBody.environment, 100),
      answers: safeAnswers,
      questionLabels: safeLabels,
    },
  };
}

/**
 * Bounded in-memory sliding-window rate limiter to protect public endpoints
 * without external dependencies or unbounded memory growth.
 */
export function createRateLimiter({
  windowMs,
  maxPerKey,
  maxGlobal,
  maxTrackedKeys = 5000,
}) {
  const buckets = new Map();
  let globalHits = [];

  function pruneOld(list, cutoff) {
    let idx = 0;
    while (idx < list.length && list[idx] <= cutoff) idx += 1;
    if (idx > 0) list.splice(0, idx);
    return list;
  }

  return function check(keyRaw) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = cleanControlChars(String(keyRaw || 'unknown'), 80) || 'unknown';

    pruneOld(globalHits, cutoff);
    if (maxGlobal && globalHits.length >= maxGlobal) {
      const retryAfterSec = Math.max(1, Math.ceil((globalHits[0] + windowMs - now) / 1000));
      return { ok: false, retryAfterSec };
    }

    if (buckets.size >= maxTrackedKeys && !buckets.has(key)) {
      // Opportunistically evict expired keys, then oldest key if still full
      for (const [k, arr] of buckets.entries()) {
        pruneOld(arr, cutoff);
        if (arr.length === 0) buckets.delete(k);
      }
      if (buckets.size >= maxTrackedKeys) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
    }

    const hits = pruneOld(buckets.get(key) || [], cutoff);
    if (hits.length >= maxPerKey) {
      const retryAfterSec = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
      buckets.set(key, hits);
      return { ok: false, retryAfterSec };
    }

    hits.push(now);
    buckets.set(key, hits);
    globalHits.push(now);
    return { ok: true, remaining: maxPerKey - hits.length };
  };
}
