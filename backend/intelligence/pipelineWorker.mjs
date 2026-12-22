// Durable Background Pipeline Worker & Daily Scheduler.
// Processes transactional outbox entries, recovers expired worker leases, runs
// staged ingestion pipelines with checkpoints, preserves fail-closed source auth,
// and isolates per-source failures without blocking public intake requests.

import { isSourceAuthorizationConfigured } from '../auth/authService.mjs';
import { buildApplicationProfile, buildRequestIntelligence } from './aiOrchestrator.mjs';
import { processRawDocument } from './documentProcessor.mjs';
import { resolveApplicationIdentity } from './identityResolver.mjs';
import { createMcpSourceConnector } from './sourceConnector.mjs';

const WORKER_ID = `worker-${process.pid}-${Math.random().toString(16).slice(2, 6)}`;
let workerTimer = null;
let workerBusy = false;

function getDatePartsInTz(date, timeZone) {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    return {
      dateKey: `${parts.year}-${parts.month}-${parts.day}`,
      hour: Number(parts.hour) % 24,
      minute: Number(parts.minute),
    };
  } catch {
    return {
      dateKey: date.toISOString().slice(0, 10),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
    };
  }
}

export async function processOutbox(callPythonDb, limit = 20) {
  const res = await callPythonDb('intel_process_outbox', { limit });
  return res.data || { processedOutbox: 0, jobs: [] };
}

export async function recoverStaleJobs(callPythonDb) {
  const res = await callPythonDb('intel_recover_stale_jobs', {});
  return res.data || { recovered: 0 };
}

/**
 * Trigger daily scheduled refresh jobs for all active applications once per calendar day
 * at or after the configured scheduleHour/scheduleMinute in scheduleTimezone.
 */
export async function runSchedulerTick(callPythonDb, { force = false, now = new Date() } = {}) {
  const settingsRes = await callPythonDb('intel_get_settings', {});
  const settings = settingsRes.data;
  if (!settings || !settings.pipelineEnabled) {
    return { triggered: false, reason: 'Pipeline is disabled.' };
  }
  if (!force && !settings.schedulerEnabled) {
    return { triggered: false, reason: 'Daily scheduler is disabled.' };
  }

  const local = getDatePartsInTz(now, settings.scheduleTimezone);
  if (!force) {
    if (settings.lastScheduledRunDate === local.dateKey) {
      return { triggered: false, reason: `Already ran for ${local.dateKey} (${settings.scheduleTimezone}).` };
    }
    const afterTime = local.hour > settings.scheduleHour
      || (local.hour === settings.scheduleHour && local.minute >= settings.scheduleMinute);
    if (!afterTime) {
      return { triggered: false, reason: `Waiting until ${String(settings.scheduleHour).padStart(2, '0')}:${String(settings.scheduleMinute).padStart(2, '0')} ${settings.scheduleTimezone}.` };
    }
  }

  const appsRes = await callPythonDb('intel_list_applications', { viewerRole: 'admin', demoMode: false });
  const apps = (appsRes.data || []).filter((a) => a.lifecycleStatus === 'active');
  const enqueued = [];
  for (const app of apps) {
    const jobRes = await callPythonDb('intel_enqueue_job', {
      applicationId: app.id,
      triggerType: force ? 'manual_refresh' : 'scheduled_daily',
      dedupeKey: `sched:${app.id}:${local.dateKey}`,
      requestedBy: force ? 'admin_manual_trigger' : 'daily_scheduler',
    });
    if (jobRes.data?.job) enqueued.push(jobRes.data.job);
  }

  await callPythonDb('intel_update_settings', {
    lastScheduledRunDate: local.dateKey,
    updatedBy: force ? 'admin_manual_trigger' : 'daily_scheduler',
  });

  await callPythonDb('intel_record_audit', {
    actorName: force ? 'admin_manual_trigger' : 'daily_scheduler',
    actorRole: 'system',
    action: 'scheduler_tick',
    resourceType: 'intelligence_scheduler',
    resourceId: local.dateKey,
    detail: `Enqueued ${enqueued.length} application refresh job(s).`,
  });

  return { triggered: true, dateKey: local.dateKey, jobsEnqueued: enqueued.length, jobs: enqueued };
}

/**
 * Execute a claimed sync job across stages:
 * discover -> authorize -> collect -> process -> index -> extract -> correlate -> validate -> publish.
 * Accepts optional `connectorFactory` for isolated fixture testing without touching live services.
 */
export async function executeJob({
  job,
  callPythonDb,
  connectorFactory = null,
  llmCaller = null,
  demoMode = false,
}) {
  const corrId = job.correlationId;
  const settingsRes = await callPythonDb('intel_get_settings', {});
  const settings = settingsRes.data || {};
  const llmSettingsRes = await callPythonDb('get_litellm_settings', {});
  const llmSettings = llmSettingsRes.data || {};

  const updateStage = async (stage, status, message, extra = {}) => {
    await callPythonDb('intel_update_job', {
      id: job.id,
      status,
      currentStage: stage,
      eventMessage: message,
      stageCheckpoint: { stage, status: 'completed', data: extra.checkpointData || {} },
      ...extra,
    });
  };

  try {
    // Stage 1: DISCOVER / RESOLVE APPLICATION IDENTITY
    let app = null;
    if (job.applicationId) {
      const appRes = await callPythonDb('intel_get_application', { id: job.applicationId, viewerRole: 'admin', demoMode });
      if (appRes.ok) app = appRes.data;
    }

    let primaryRequest = null;
    if (!app && Array.isArray(job.requestIds) && job.requestIds.length > 0) {
      const reqRes = await callPythonDb('get_request_by_id', { id: job.requestIds[0], demoMode });
      if (reqRes.ok && reqRes.data) {
        primaryRequest = reqRes.data;
        const allAppsRes = await callPythonDb('intel_list_applications', { viewerRole: 'admin', demoMode });
        const resolution = resolveApplicationIdentity({
          applicationName: primaryRequest.applicationName,
          applications: allAppsRes.data || [],
        });

        if (resolution.status === 'resolved' && resolution.bestMatch) {
          app = resolution.bestMatch.app;
          await callPythonDb('intel_link_request', {
            applicationId: app.id,
            requestId: primaryRequest.id,
            matchMethod: resolution.bestMatch.method,
            matchScore: resolution.bestMatch.score,
            confirmationStatus: 'confirmed',
            confirmedBy: 'identity_resolver',
          });
          await updateStage('discover', 'running', `Resolved request '${primaryRequest.id}' to '${app.name}' (${resolution.bestMatch.method}).`, {
            applicationId: app.id,
          });
        } else {
          // Record pending candidate if ambiguous; never auto-link unconfirmed fuzzy matches
          if (resolution.bestMatch) {
            await callPythonDb('intel_link_request', {
              applicationId: resolution.bestMatch.app.id,
              requestId: primaryRequest.id,
              matchMethod: resolution.bestMatch.method,
              matchScore: resolution.bestMatch.score,
              confirmationStatus: 'pending_review',
            });
          }
          await callPythonDb('intel_update_job', {
            id: job.id,
            status: 'awaiting_app_confirmation',
            currentStage: 'discover',
            errorClassification: 'identity_unresolved',
            errorMessage: resolution.status === 'ambiguous'
              ? `Ambiguous match for '${primaryRequest.applicationName}'; reviewer confirmation required.`
              : `No registered application matched '${primaryRequest.applicationName}'; register or confirm mapping first.`,
            workerId: null,
            leaseExpiresAt: null,
            completedAt: new Date().toISOString(),
            eventLevel: 'warn',
            eventMessage: `Paused at identity resolution (${resolution.status}) for '${primaryRequest.applicationName}'.`,
          });
          return { status: 'awaiting_app_confirmation', applicationId: null };
        }
      }
    }

    if (!app) {
      await callPythonDb('intel_update_job', {
        id: job.id,
        status: 'failed',
        currentStage: 'discover',
        errorClassification: 'application_not_found',
        errorMessage: 'Target application record could not be resolved.',
        workerId: null,
        leaseExpiresAt: null,
        completedAt: new Date().toISOString(),
        eventLevel: 'error',
        eventMessage: 'Application not found; job halted.',
      });
      return { status: 'failed' };
    }

    // Reprocess existing stored documents without calling external sources
    const isReprocess = job.triggerType === 'reprocess';
    const collectedDocs = [];
    const sourceErrors = [];
    let skippedUnchanged = 0;
    let deletedCount = 0;

    if (!isReprocess) {
      // Stage 2: AUTHORIZE (Fail-closed gate for real external connectors)
      const usingRealConnectors = !connectorFactory;
      if (usingRealConnectors && !isSourceAuthorizationConfigured()) {
        await callPythonDb('intel_update_job', {
          id: job.id,
          status: 'awaiting_authorization',
          currentStage: 'authorize',
          errorClassification: 'source_auth_not_configured',
          errorMessage: 'Per-user source authorization provider is not configured. Fail-closed gate prevented remote Jira/Confluence calls.',
          workerId: null,
          leaseExpiresAt: null,
          completedAt: new Date().toISOString(),
          eventLevel: 'warn',
          eventMessage: 'Blocked remote discovery by fail-closed source authorization gate.',
        });
        return { status: 'awaiting_authorization', applicationId: app.id };
      }

      // Stage 3: COLLECT (per-source isolation so one source failing does not fail the other)
      await updateStage('collect', 'collecting', `Collecting approved Jira/Confluence sources for '${app.name}'.`);
      const sources = (app.sources || []).filter((s) => s.enabled && s.approved);
      const mcpConnsRes = usingRealConnectors ? await callPythonDb('list_mcp_connections', {}) : { data: [] };
      const mcpConns = mcpConnsRes.data || [];

      for (const system of ['jira', 'confluence']) {
        const sysSources = sources.filter((s) => s.sourceSystem === system);
        const scopeKeys = sysSources.map((s) => s.scopeKey);
        if (scopeKeys.length === 0) continue;

        try {
          const connector = connectorFactory
            ? connectorFactory({ system, application: app, scopeKeys })
            : (() => {
                const conn = mcpConns.find((c) => c.connector === system && c.enabled);
                return conn ? createMcpSourceConnector({ connection: conn }) : null;
              })();

          if (!connector) {
            sourceErrors.push({ system, error: `No enabled ${system} connector configured.` });
            continue;
          }

          const checkpointRes = await callPythonDb('intel_get_source_checkpoint', {
            applicationId: app.id,
            sourceSystem: system,
            connectionId: connector.connectionId || 'default',
            scopeKey: scopeKeys.join(','),
          });

          const delta = await connector.fetchChanges({
            scopeKeys,
            watermarkModifiedAt: checkpointRes.data?.watermarkModifiedAt || null,
            maxRecords: Math.min(Number(settings.maxDocsPerSync || 100), Number(settings.perSourceRequestBudget || 60)),
          });

          for (const deletedExtId of delta.deletedExternalIds || []) {
            const delRes = await callPythonDb('intel_mark_documents_status', {
              sourceSystem: system,
              externalDocIds: [deletedExtId],
              status: 'deleted',
            });
            deletedCount += (delRes.data?.affectedDocumentIds || []).length;
          }

          for (const ref of delta.documents || []) {
            const norm = await connector.fetchDocument(ref);
            const permInfo = await connector.fetchPermissions(ref);
            const docToProcess = {
              ...norm,
              permissions: permInfo.permissions || norm.permissions,
            };
            const processed = processRawDocument(docToProcess, {
              applicationIds: [app.id],
              maxDocBytes: Number(settings.maxDocBytes || 524288),
              tokenBudget: Number(settings.chunkTokenBudget || 450),
              overlapTokens: Number(settings.chunkOverlapTokens || 60),
            });

            const upRes = await callPythonDb('intel_upsert_source_document', {
              applicationId: app.id,
              document: processed.document,
            });
            const { documentId, changed } = upRes.data;
            if (!changed) {
              skippedUnchanged += 1;
              continue;
            }
            await callPythonDb('intel_replace_document_index', {
              documentId,
              classifications: processed.classifications,
              chunks: processed.chunks,
            });
            collectedDocs.push({ ...processed.document, id: documentId });
          }

          await callPythonDb('intel_upsert_source_checkpoint', {
            applicationId: app.id,
            sourceSystem: system,
            connectionId: connector.connectionId || 'default',
            scopeKey: scopeKeys.join(','),
            lastSuccessfulSyncAt: new Date().toISOString(),
            watermarkModifiedAt: delta.watermarkModifiedAt || new Date().toISOString(),
            lastError: null,
            consecutiveFailures: 0,
          });
        } catch (err) {
          sourceErrors.push({ system, error: String(err?.message || err) });
          await callPythonDb('intel_upsert_source_checkpoint', {
            applicationId: app.id,
            sourceSystem: system,
            connectionId: 'default',
            scopeKey: scopeKeys.join(','),
            lastError: String(err?.message || err).slice(0, 240),
            consecutiveFailures: 1,
          });
        }
      }
    }

    // Stage 4: PROCESS & LOAD ALL ACTIVE AUTHORIZED DOCUMENTS FOR THIS APPLICATION
    await updateStage('process', 'processing', `Indexed ${collectedDocs.length} changed doc(s); ${skippedUnchanged} unchanged; ${deletedCount} deleted.`, {
      checkpointData: { changedDocs: collectedDocs.length, skippedUnchanged, deletedCount, sourceErrors },
    });

    const docsRes = await callPythonDb('intel_list_source_documents', {
      applicationId: app.id,
      viewerRole: 'admin',
    });
    const docList = docsRes.data || [];
    // Fetch chunks once and group by documentId to avoid N subprocess calls
    const allChunksRes = await callPythonDb('intel_search_chunks', {
      applicationId: app.id,
      viewerRole: 'admin',
      query: '',
      limit: 100,
    });
    const chunksByDocId = new Map();
    for (const c of allChunksRes.data || []) {
      if (!chunksByDocId.has(c.documentId)) chunksByDocId.set(c.documentId, []);
      chunksByDocId.get(c.documentId).push(c.content);
    }
    const fullDocs = docList.map((d) => ({
      ...d,
      applicationIds: [app.id],
      normalizedContent: (chunksByDocId.get(d.id) || []).join('\n\n') || d.excerpt,
    }));

    // Stage 5: EXTRACT, CORRELATE & VALIDATE
    await updateStage('extract', 'extracting', `Running structured extraction and evidence validation over ${fullDocs.length} active document(s).`);
    const built = await buildApplicationProfile({
      application: app,
      documents: fullDocs,
      litellmSettings: llmSettings,
      intelSettings: settings,
      llmCaller,
    });

    // Stage 6: PUBLISH ATOMIC VERSIONED PROFILE
    await updateStage('publish', 'publishing', `Publishing validated profile (${built.facts.length} facts, ${built.conflicts.length} conflicts, ${built.gaps.length} gaps).`);
    const pubRes = await callPythonDb('intel_publish_profile', {
      applicationId: app.id,
      jobId: job.id,
      profile: built.profile,
      facts: built.facts,
      relationships: built.relationships,
      conflicts: built.conflicts,
      gaps: built.gaps,
      coverage: built.coverage,
      freshness: built.freshness,
      dataSource: built.dataSource,
      isSynthetic: built.isSynthetic,
      changeSummary: {
        changedDocs: collectedDocs.length,
        skippedUnchanged,
        deletedCount,
        rejectedClaims: built.rejectedFacts.length,
        sourceErrors,
      },
    });

    await callPythonDb('intel_record_ai_execution', {
      ...built.aiExecution,
      jobId: job.id,
      applicationId: app.id,
      correlationId: corrId,
    });

    // Stage 7: UPDATE REQUEST-SPECIFIC INTELLIGENCE FOR LINKED REQUESTS
    const appIntelRes = await callPythonDb('intel_get_app_intelligence', {
      applicationId: app.id,
      viewerRole: 'admin',
    });
    const reqIds = Array.from(new Set([
      ...(job.requestIds || []),
      ...(app.requestLinks || []).map((l) => l.requestId),
    ]));
    for (const rid of reqIds) {
      const rRes = await callPythonDb('get_request_by_id', { id: rid, demoMode });
      if (!rRes.ok || !rRes.data) continue;
      const analysis = buildRequestIntelligence({
        request: rRes.data,
        application: app,
        appIntelligence: appIntelRes.data,
      });
      await callPythonDb('intel_save_request_intelligence', {
        requestId: rid,
        applicationId: app.id,
        profileVersion: pubRes.data?.version || 1,
        analysis,
        dataSource: built.dataSource,
        isSynthetic: built.isSynthetic,
        synthesisMode: built.profile.summaryOrigin,
        synthesisModel: built.profile.synthesisModel,
      });
    }

    const finalStatus = sourceErrors.length > 0 ? 'partially_completed' : 'completed';
    await callPythonDb('intel_update_job', {
      id: job.id,
      status: finalStatus,
      currentStage: finalStatus,
      progress: {
        changedDocs: collectedDocs.length,
        skippedUnchanged,
        deletedCount,
        totalActiveDocs: fullDocs.length,
        factsPublished: built.facts.length,
        rejectedClaims: built.rejectedFacts.length,
        conflictsDetected: built.conflicts.length,
        gapsDetected: built.gaps.length,
        profileVersion: pubRes.data?.version,
        sourceErrors,
      },
      errorMessage: sourceErrors.length > 0 ? `Partial failure: ${sourceErrors.map((e) => `${e.system}: ${e.error}`).join('; ')}` : null,
      workerId: null,
      leaseExpiresAt: null,
      completedAt: new Date().toISOString(),
      eventLevel: sourceErrors.length > 0 ? 'warn' : 'info',
      eventMessage: `Profile v${pubRes.data?.version} published with status '${finalStatus}'.`,
    });

    await callPythonDb('intel_record_metric', {
      name: 'pipeline_job_completed',
      value: 1,
      labels: { status: finalStatus, applicationId: app.id },
      correlationId: corrId,
    });

    return {
      status: finalStatus,
      applicationId: app.id,
      profileVersion: pubRes.data?.version,
      changedDocs: collectedDocs.length,
      skippedUnchanged,
      deletedCount,
      sourceErrors,
      rejectedClaims: built.rejectedFacts.length,
    };
  } catch (err) {
    const attempt = Number(job.attemptCount || 1);
    const maxAttempts = Number(job.maxAttempts || 3);
    const retryable = attempt < maxAttempts;
    const nextStatus = retryable ? 'retrying' : 'failed';
    const backoffMs = Math.min(60000, Number(settings.retryBackoffBaseMs || 5000) * (2 ** Math.max(0, attempt - 1)));
    await callPythonDb('intel_update_job', {
      id: job.id,
      status: nextStatus,
      currentStage: nextStatus,
      errorClassification: 'pipeline_error',
      errorMessage: String(err?.message || err).slice(0, 480),
      nextRunAt: retryable ? new Date(Date.now() + backoffMs).toISOString() : null,
      workerId: null,
      leaseExpiresAt: null,
      completedAt: retryable ? null : new Date().toISOString(),
      eventLevel: 'error',
      eventMessage: `Job failed (${nextStatus}): ${String(err?.message || err).slice(0, 300)}`,
    });
    return { status: nextStatus, error: String(err?.message || err) };
  }
}

export async function runNextJob(callPythonDb, options = {}) {
  await recoverStaleJobs(callPythonDb);
  await processOutbox(callPythonDb, 20);
  const settingsRes = await callPythonDb('intel_get_settings', {});
  const settings = settingsRes.data || {};
  if (!settings.pipelineEnabled) return null;

  const claimRes = await callPythonDb('intel_claim_next_job', {
    workerId: WORKER_ID,
    leaseDurationMs: Number(settings.leaseDurationMs || 60000),
  });
  const job = claimRes.data;
  if (!job) return null;
  return executeJob({ job, callPythonDb, ...options });
}

export function startBackgroundWorker(callPythonDb, { intervalMs = 15000 } = {}) {
  if (process.env.VERITAS_DISABLE_BG_WORKER === 'true') {
    return () => {};
  }
  if (workerTimer) return () => clearInterval(workerTimer);

  workerTimer = setInterval(async () => {
    if (workerBusy) return;
    workerBusy = true;
    try {
      await runSchedulerTick(callPythonDb, { force: false });
      await runNextJob(callPythonDb);
    } catch (err) {
      console.error('[intelligence-worker] tick error:', err?.message || err);
    } finally {
      workerBusy = false;
    }
  }, intervalMs);

  // Do not prevent process exit in CLI/tests
  if (typeof workerTimer.unref === 'function') workerTimer.unref();
  return () => {
    if (workerTimer) {
      clearInterval(workerTimer);
      workerTimer = null;
    }
  };
}
