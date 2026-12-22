// Hybrid search & retrieval layer with Reciprocal Rank Fusion (RRF),
// source diversity caps, and an EmbeddingProvider adapter boundary
// (never generates fake embeddings when unconfigured).

export function getEmbeddingProviderStatus(settings = {}) {
  const provider = String(settings.embeddingProvider || 'none').trim();
  const model = String(settings.embeddingModel || '').trim();
  const configured = provider !== 'none' && provider !== '' && Boolean(model);
  return {
    provider: provider || 'none',
    model: model || null,
    dimensions: Number(settings.embeddingDimensions || 0),
    configured,
    status: configured ? 'adapter_ready_requires_endpoint' : 'unconfigured',
    fallbackActive: true,
    note: configured
      ? 'Vector embedding adapter is configured in settings; semantic indexing activates once a provider endpoint/credential is approved.'
      : 'No embedding provider configured. Using deterministic keyword & exact-identifier retrieval fallback (no fake embeddings generated).',
  };
}

/**
 * Reciprocal Rank Fusion (RRF) combining ranked result lists from keyword,
 * exact-identifier, and (when configured) semantic vector indexes.
 */
export function reciprocalRankFusion(rankedLists, { k = 60, maxPerDocument = 3, limit = 20 } = {}) {
  const scoreMap = new Map();
  const itemMap = new Map();

  for (const list of rankedLists) {
    if (!Array.isArray(list)) continue;
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      const id = item.chunkId || `${item.externalDocId}:${item.sectionHeading}`;
      const rrfScore = 1 / (k + i + 1);
      scoreMap.set(id, (scoreMap.get(id) || 0) + rrfScore);
      if (!itemMap.has(id)) itemMap.set(id, item);
    }
  }

  const combined = Array.from(scoreMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id, rrfScore]) => ({
      ...itemMap.get(id),
      rrfScore: Number(rrfScore.toFixed(5)),
    }));

  // Preserve source diversity so one document does not crowd out others
  const docCounts = new Map();
  const diverse = [];
  for (const item of combined) {
    const dKey = item.documentId || item.externalDocId;
    const cnt = docCounts.get(dKey) || 0;
    if (cnt >= maxPerDocument) continue;
    docCounts.set(dKey, cnt + 1);
    diverse.push(item);
    if (diverse.length >= limit) break;
  }
  return diverse;
}

export function rerankChunksForFocus(chunks, focusKeywords = []) {
  if (!Array.isArray(focusKeywords) || focusKeywords.length === 0) return chunks;
  const kwLower = focusKeywords.map((k) => String(k || '').toLowerCase()).filter(Boolean);
  return [...chunks]
    .map((ch) => {
      const hay = `${ch.docTitle || ''} ${ch.sectionHeading || ''} ${ch.content || ''}`.toLowerCase();
      let boost = 0;
      for (const kw of kwLower) {
        if (hay.includes(kw)) boost += 0.01;
      }
      return {
        ...ch,
        rrfScore: Number(((ch.rrfScore || ch.score || 0) + boost).toFixed(5)),
      };
    })
    .sort((a, b) => b.rrfScore - a.rrfScore);
}
