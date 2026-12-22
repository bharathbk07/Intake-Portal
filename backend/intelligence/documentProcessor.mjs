import crypto from 'node:crypto';

// Deterministic document normalization, classification, quality inspection,
// prompt-injection signal detection, and structure-aware chunking.

export const DOCUMENT_CATEGORIES = Object.freeze([
  'business_overview',
  'architecture',
  'functional_requirements',
  'non_functional_requirements',
  'api_documentation',
  'integration_documentation',
  'infrastructure',
  'deployment',
  'performance_testing',
  'security_testing',
  'resilience_testing',
  'accessibility_testing',
  'observability',
  'historical_incidents',
  'defects',
  'release_information',
  'operational_procedures',
  'technical_debt',
  'unknown',
]);

const CLASSIFICATION_RULES = [
  { category: 'business_overview', patterns: [/\bbusiness capability\b/i, /\buser journey\b/i, /\bpurpose\b/i, /\bstakeholder/i, /\bcritical transaction\b/i] },
  { category: 'architecture', patterns: [/\barchitecture\b/i, /\bmicroservice/i, /\bhigh[- ]level design\b/i, /\bhld\b/i, /\blld\b/i, /\bdata flow\b/i, /\bdiagram\b/i, /\bupstream\b/i, /\bdownstream\b/i] },
  { category: 'functional_requirements', patterns: [/\bacceptance criteria\b/i, /\bfunctional requirement/i, /\buser story\b/i, /\bshall\b/i] },
  { category: 'non_functional_requirements', patterns: [/\bnfr\b/i, /\bnon[- ]functional\b/i, /\bp95\b/i, /\bp99\b/i, /\btps\b/i, /\brps\b/i, /\bavailability\b/i, /\brto\b/i, /\brpo\b/i, /\bsla\b/i, /\bslo\b/i, /\bthroughput\b/i] },
  { category: 'api_documentation', patterns: [/\bendpoint\b/i, /\bopenapi\b/i, /\brest api\b/i, /\bgraphql\b/i, /\bgrpc\b/i, /\bhttp\s+(200|4\d\d|5\d\d)\b/i, /\/api\//i] },
  { category: 'integration_documentation', patterns: [/\bwebhook\b/i, /\bkafka\b/i, /\bmessage queue\b/i, /\bintegration\b/i, /\bswift\b/i, /\bpayment gateway\b/i] },
  { category: 'infrastructure', patterns: [/\bkubernetes\b/i, /\bopenshift\b/i, /\bpostgres/i, /\bredis\b/i, /\bmulti-az\b/i, /\bhikaricp\b/i, /\bcpu\b/i, /\bmemory\b/i] },
  { category: 'deployment', patterns: [/\bdeployment\b/i, /\bci\/cd\b/i, /\bhelm\b/i, /\brollout\b/i, /\bblue[- ]green\b/i, /\bcanary\b/i] },
  { category: 'performance_testing', patterns: [/\bload test/i, /\bsoak test/i, /\bsoak window\b/i, /\bstress test/i, /\bspike test/i, /\bconcurrent user/i, /\bworkload\b/i, /\bheap\b/i, /\bgc pause\b/i] },
  { category: 'security_testing', patterns: [/\boauth\b/i, /\boidc\b/i, /\bjwt\b/i, /\brbac\b/i, /\bbola\b/i, /\bidor\b/i, /\bvulnerability\b/i, /\bpenetration\b/i, /\bencryption\b/i, /\bkms\b/i] },
  { category: 'resilience_testing', patterns: [/\bchaos\b/i, /\bfailover\b/i, /\bcircuit breaker\b/i, /\bretry storm\b/i, /\bfault injection\b/i, /\bgameday\b/i, /\bdisaster recovery\b/i] },
  { category: 'accessibility_testing', patterns: [/\bwcag\b/i, /\baccessibility\b/i, /\baria\b/i, /\bscreen reader\b/i, /\ba11y\b/i] },
  { category: 'observability', patterns: [/\bprometheus\b/i, /\bgrafana\b/i, /\bdynatrace\b/i, /\bopentelemetry\b/i, /\bsplunk\b/i, /\btracing\b/i, /\balerting\b/i, /\bpagerduty\b/i] },
  { category: 'historical_incidents', patterns: [/\bincident\b/i, /\boutage\b/i, /\bsev[- ]?[012]\b/i, /\brca\b/i, /\broot cause\b/i, /\bpost[- ]?mortem\b/i] },
  { category: 'defects', patterns: [/\bdefect\b/i, /\bbug\b/i, /\bregression\b/i, /\bmemory leak\b/i, /\btimeout error\b/i] },
  { category: 'release_information', patterns: [/\brelease notes?\b/i, /\bfix version\b/i, /\bupcoming change/i, /\bcutover\b/i, /\bchangelog\b/i] },
  { category: 'operational_procedures', patterns: [/\brunbook\b/i, /\brollback\b/i, /\bcleanup protocol\b/i, /\bescalation\b/i] },
  { category: 'technical_debt', patterns: [/\btech(?:nical)? debt\b/i, /\blegacy\b/i, /\bdeprecated\b/i, /\bworkaround\b/i] },
];

const INJECTION_PATTERNS = [
  /ignore (all |any )?(previous|prior|above) instructions/i,
  /system prompt/i,
  /reveal (your |the )?(secret|api key|token|password|credentials)/i,
  /execute (tool|command|shell|sql)/i,
  /override authorization/i,
  /grant access/i,
  /<script[\s>]/i,
];

export function computeContentHash(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

export function estimateTokens(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words * 1.33));
}

export function detectPromptInjection(text) {
  const s = String(text || '');
  const matched = [];
  for (const re of INJECTION_PATTERNS) {
    if (re.test(s)) matched.push(re.source);
  }
  return matched;
}

export function stripHtmlToStructuredText(input) {
  let text = String(input || '');
  // Remove scripts/styles completely
  text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  // Preserve heading structure
  text = text.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => `\n${'#'.repeat(Number(lvl))} ${inner}\n`);
  // Preserve lists & line breaks
  text = text.replace(/<li[^>]*>/gi, '\n- ');
  text = text.replace(/<\/(p|div|tr|li|blockquote|pre)>/gi, '\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  // Preserve table cells as pipes
  text = text.replace(/<\/(td|th)>/gi, ' | ');
  // Preserve links
  text = text.replace(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)');
  // Strip remaining HTML tags
  text = text.replace(/<[^>]+>/g, '');
  // Basic HTML entity decode
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return text;
}

export function normalizeDocumentContent(rawContent, contentType = 'text/plain') {
  let text = String(rawContent || '').normalize('NFC');
  // Handle control characters safely while preserving newlines and tabs
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  if (String(contentType).includes('html') || /<[a-z][\s\S]*>/i.test(text)) {
    text = stripHtmlToStructuredText(text);
  }

  // Collapse excessive blank lines & trailing spaces
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

export function classifyDocument(title, normalizedContent, metadata = {}) {
  const hay = `${title || ''}\n${normalizedContent || ''}\n${(metadata.labels || []).join(' ')}`;
  const matched = [];
  for (const rule of CLASSIFICATION_RULES) {
    const signals = [];
    for (const pat of rule.patterns) {
      if (pat.test(hay)) signals.push(pat.source);
    }
    if (signals.length > 0) {
      matched.push({ category: rule.category, signals });
    }
  }
  if (matched.length === 0) {
    matched.push({ category: 'unknown', signals: [] });
  }
  return matched;
}

export function chunkDocumentStructureAware({
  title,
  normalizedContent,
  externalDocId,
  sourceSystem,
  sourceVersion = '1',
  sourceUrl = null,
  applicationIds = [],
  classifications = [],
  tokenBudget = 450,
  overlapTokens = 60,
}) {
  const lines = String(normalizedContent || '').split('\n');
  const sections = [];
  let headingStack = [];
  let currentHeading = title || externalDocId;
  let buffer = [];
  let offset = 0;
  let sectionStart = 0;

  const flush = () => {
    const body = buffer.join('\n').trim();
    if (!body) return;
    sections.push({
      heading: currentHeading,
      headingPath: headingStack.length > 0 ? headingStack.join(' > ') : currentHeading,
      body,
      startOffset: sectionStart,
      endOffset: offset,
    });
    buffer = [];
  };

  for (const line of lines) {
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      flush();
      const level = hMatch[1].length;
      const headingText = hMatch[2].trim();
      headingStack = headingStack.slice(0, level - 1);
      headingStack[level - 1] = headingText;
      currentHeading = headingText;
      sectionStart = offset;
    } else {
      buffer.push(line);
    }
    offset += line.length + 1;
  }
  flush();

  const chunks = [];
  let chunkIndex = 0;
  const maxChars = Math.max(400, tokenBudget * 3.5);
  const overlapChars = Math.max(0, overlapTokens * 3);

  for (const sec of sections) {
    const paragraphs = sec.body.split(/\n{2,}/).filter((p) => p.trim());
    let cur = '';
    let curStart = sec.startOffset;

    const pushChunk = (text, sOff, eOff) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      const inj = detectPromptInjection(cleaned);
      const normTokens = cleaned
        .toLowerCase()
        .replace(/[^a-z0-9\s_-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2)
        .join(' ');
      chunks.push({
        chunkIndex,
        sectionHeading: sec.heading,
        headingPath: sec.headingPath,
        content: cleaned,
        normalizedTokens: normTokens,
        contentHash: computeContentHash(cleaned),
        sourceVersion,
        startOffset: sOff,
        endOffset: eOff,
        tokenEstimate: estimateTokens(cleaned),
        applicationIds,
        classifications,
        sourceSystem,
        externalDocId,
        sourceUrl,
        docTitle: title,
        hasPromptInjectionSignal: inj.length > 0,
      });
      chunkIndex += 1;
    };

    for (const para of paragraphs) {
      if ((cur + '\n\n' + para).length <= maxChars) {
        cur = cur ? `${cur}\n\n${para}` : para;
      } else {
        if (cur) {
          pushChunk(cur, curStart, curStart + cur.length);
          const tail = overlapChars > 0 ? cur.slice(-overlapChars) : '';
          curStart = Math.max(sec.startOffset, curStart + cur.length - tail.length);
          cur = tail ? `${tail}\n\n${para}` : para;
        } else {
          // Single oversized paragraph: slice safely on word boundary
          let pos = 0;
          while (pos < para.length) {
            const slice = para.slice(pos, pos + maxChars);
            pushChunk(slice, sec.startOffset + pos, sec.startOffset + pos + slice.length);
            pos += Math.max(100, maxChars - overlapChars);
          }
          cur = '';
        }
      }
    }
    if (cur) {
      pushChunk(cur, curStart, curStart + cur.length);
    }
  }

  return chunks;
}

export function processRawDocument(doc, { applicationIds = [], maxDocBytes = 524288, tokenBudget = 450, overlapTokens = 60 } = {}) {
  const qualityFlags = [];
  const rawStr = String(doc.rawContent || '');
  if (Buffer.byteLength(rawStr, 'utf8') > maxDocBytes) {
    qualityFlags.push('oversized_truncated');
  }
  const boundedRaw = Buffer.byteLength(rawStr, 'utf8') > maxDocBytes
    ? rawStr.slice(0, maxDocBytes)
    : rawStr;

  const normalizedContent = normalizeDocumentContent(boundedRaw, doc.contentType);
  if (!normalizedContent) {
    qualityFlags.push('empty_document');
  }

  const injectionSignals = detectPromptInjection(`${doc.title || ''}\n${normalizedContent}`);
  if (injectionSignals.length > 0) {
    qualityFlags.push('prompt_injection_signal');
  }

  // Flag outdated documents (>180 days old)
  if (doc.sourceModifiedAt) {
    const modMs = Date.parse(doc.sourceModifiedAt);
    if (!Number.isNaN(modMs) && Date.now() - modMs > 180 * 24 * 60 * 60 * 1000) {
      qualityFlags.push('outdated_content');
    }
  }

  // Check simple sensitive token patterns (redact note only — never log raw value)
  if (/(AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/.test(normalizedContent)) {
    qualityFlags.push('sensitive_secret_pattern_detected');
  }

  const contentHash = computeContentHash(`${doc.title || ''}\n${normalizedContent}`);
  const classifications = classifyDocument(doc.title, normalizedContent, doc.metadata);
  const classNames = classifications.map((c) => c.category);

  const chunks = chunkDocumentStructureAware({
    title: doc.title,
    normalizedContent,
    externalDocId: doc.externalDocId,
    sourceSystem: doc.sourceSystem,
    sourceVersion: doc.sourceVersion || '1',
    sourceUrl: doc.sourceUrl || null,
    applicationIds,
    classifications: classNames,
    tokenBudget,
    overlapTokens,
  });

  return {
    document: {
      ...doc,
      rawContent: boundedRaw,
      normalizedContent,
      contentHash,
      qualityFlags,
    },
    classifications,
    chunks,
  };
}
