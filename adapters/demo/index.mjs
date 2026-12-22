/**
 * Veritas Experience Lab — Local Deterministic Mock Adapters.
 * Zero outbound network calls, zero paid tokens, zero emails sent.
 * All AI outputs are explicitly labeled "Demo AI — simulated responses".
 */

export function generateDemoAiFollowUps({ applicationName, category, priority, environment }) {
  const now = new Date().toISOString();
  return {
    mode: 'mock_fallback',
    fallbackUsed: true,
    fallbackReason: 'Demo AI — simulated responses (no live LiteLLM endpoint required).',
    model: 'veritas-demo-ai-deterministic-v1',
    generatedAt: now,
    reviewerBrief: `Demo AI — simulated responses: Scoped follow-ups for ${applicationName || 'this application'} (${category}, ${priority || 'P1'}, ${environment || 'PERF'}).`,
    questions: [
      {
        id: 'demo_fu_1',
        label: `What is the expected peak burst rate and duration for ${applicationName || 'this workload'}?`,
        reason: 'Calibrates traffic ramp, soak duration, and autoscaling warm-up.',
      },
      {
        id: 'demo_fu_2',
        label: 'Which upstream/downstream dependencies must be mocked or isolated during execution?',
        reason: 'Prevents unintended load or side effects on shared environments.',
      },
      {
        id: 'demo_fu_3',
        label: `What rollback or circuit-breaker threshold protects ${environment || 'production'} if p95 latency breaches target?`,
        reason: 'Validates resilience guardrails and operational readiness.',
      },
    ],
  };
}

export function runSimulatedPipelineSync(sandboxData, appId, { actorName = 'Demo Pipeline', simulateFailure = false } = {}) {
  const app = sandboxData.applications.find((a) => a.id === appId);
  if (!app) return null;
  const nowMs = Date.now() + (sandboxData.virtualClockOffsetDays || 0) * 86400000;
  const nowIso = new Date(nowMs).toISOString();
  const docs = sandboxData.sourceDocumentsByApp[appId] || [];
  const intel = sandboxData.intelligenceByApp[appId];
  const jobId = `job_demo_${appId}_${Date.now()}`;

  // Update freshness & bump version atomically inside the sandbox
  if (intel) {
    intel.latestVersion += 1;
    intel.freshness = {
      status: 'fresh',
      lastSyncedAt: nowIso,
      ageHours: 0,
      thresholdHours: 36,
    };
    intel.profile.freshnessStatus = 'fresh';
    intel.profile.publishedAt = nowIso;
    intel.versions.push({
      version: intel.latestVersion,
      publishedAt: nowIso,
      dataSource: 'synthetic_demo',
      isSynthetic: true,
      changeSummary: {
        changedDocs: simulateFailure ? Math.ceil(docs.length / 2) : docs.length,
        rejectedClaims: 0,
      },
    });
    app.profileSummary = {
      ...app.profileSummary,
      latestVersion: intel.latestVersion,
      freshnessStatus: 'fresh',
      lastSyncedAt: nowIso,
    };
    app.updatedAt = nowIso;
  }

  const job = {
    id: jobId,
    applicationId: appId,
    applicationName: app.name,
    triggerType: 'manual_refresh',
    status: simulateFailure ? 'partially_completed' : 'completed',
    currentStage: 'publish',
    attemptCount: 1,
    maxAttempts: 3,
    progress: {
      changedDocs: docs.length,
      skippedUnchanged: 0,
      deletedCount: 0,
      totalActiveDocs: docs.length,
      factsPublished: intel?.facts?.length || 0,
      conflictsDetected: intel?.conflicts?.length || 0,
      gapsDetected: intel?.gaps?.length || 0,
      profileVersion: intel?.latestVersion || 1,
      sourceErrors: simulateFailure
        ? [{ system: 'jira', error: 'Simulated Jira timeout (HTTP 504); Confluence succeeded.' }]
        : [],
    },
    errorMessage: simulateFailure
      ? 'Jira connector timed out (simulated); Confluence indexed cleanly.'
      : null,
    correlationId: `demo-corr-${jobId}`,
    requestedBy: actorName,
    createdAt: nowIso,
    startedAt: nowIso,
    completedAt: nowIso,
    updatedAt: nowIso,
    events: [
      { stage: 'discover', level: 'info', message: `Resolved '${app.name}' in sandbox registry.`, createdAt: nowIso },
      { stage: 'authorize', level: 'info', message: 'Validated synthetic demo policy (no external credentials used).', createdAt: nowIso },
      { stage: 'collect', level: simulateFailure ? 'warn' : 'info', message: simulateFailure ? 'Mock Jira timed out; Mock Confluence collected cleanly.' : `Collected ${docs.length} mock Jira/Confluence document(s).`, createdAt: nowIso },
      { stage: 'process', level: 'info', message: 'Normalized, deduplicated, and chunked synthetic documents.', createdAt: nowIso },
      { stage: 'extract', level: 'info', message: 'Demo AI — simulated responses: extracted structured NFRs, risks, and citations.', createdAt: nowIso },
      { stage: 'publish', level: 'info', message: `Published version v${intel?.latestVersion || 1} inside visitor sandbox.`, createdAt: nowIso },
    ],
  };

  sandboxData.syncJobs.unshift(job);
  sandboxData.auditEvents.unshift({
    id: `aud_demo_${Date.now()}`,
    actorName,
    actorRole: 'system',
    action: 'demo_pipeline_sync',
    resourceType: 'application',
    resourceId: appId,
    outcome: simulateFailure ? 'partial' : 'ok',
    detail: `Simulated intelligence sync completed for ${app.name} (v${intel?.latestVersion || 1}).`,
    createdAt: nowIso,
  });

  return job;
}
