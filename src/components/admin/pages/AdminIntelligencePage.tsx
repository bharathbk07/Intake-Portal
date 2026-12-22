import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Cpu, Play, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import {
  AuditEventRecord,
  EvaluationRunRecord,
  IntelligenceDashboardMetrics,
  IntelligenceSettings,
  StorageAdapterStatus,
  SyncJobRecord,
} from '../../../types/intelligence';
import { intelligenceApi } from '../../../utils/intelligenceApi';
import { PipelineWorkflow } from '../../ui/PipelineWorkflow';
import { VERITAS_ASSETS } from '../../ui/veritasAssets';
import { DistributionBar, EmptyState, SkeletonBlock } from '../../ui/VeritasPrimitives';

export function AdminIntelligencePage() {
  const [settings, setSettings] = useState<IntelligenceSettings | null>(null);
  const [metrics, setMetrics] = useState<IntelligenceDashboardMetrics | null>(null);
  const [jobs, setJobs] = useState<SyncJobRecord[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [adapters, setAdapters] = useState<StorageAdapterStatus[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRunRecord[]>([]);
  const [audit, setAudit] = useState<AuditEventRecord[]>([]);
  const [embeddingStatus, setEmbeddingStatus] = useState<Record<string, any> | null>(null);
  const [schedulerMode, setSchedulerMode] = useState('in_process_polling');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningEval, setRunningEval] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sRes, mRes, jRes, aRes, eRes, auRes] = await Promise.all([
        intelligenceApi.getAdminSettings(),
        intelligenceApi.getAdminMetrics(),
        intelligenceApi.listAdminJobs(),
        intelligenceApi.getAdaptersStatus(),
        intelligenceApi.listEvaluations(),
        intelligenceApi.listAuditEvents(),
      ]);
      setSettings(sRes.settings);
      setEmbeddingStatus(sRes.embeddingStatus);
      setMetrics(mRes.metrics);
      setSchedulerMode(mRes.schedulerMode);
      const nextJobs = jRes.jobs || [];
      setJobs(nextJobs);
      if (nextJobs.length > 0 && !selectedJobId) {
        setSelectedJobId(nextJobs[0].id);
      }
      setAdapters(aRes.adapters || []);
      setEvaluations(eRes.evaluations || []);
      setAudit(auRes.events || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Intelligence Engine controls.');
    } finally {
      setLoading(false);
    }
  }, [selectedJobId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await intelligenceApi.updateAdminSettings({
        pipelineEnabled: settings.pipelineEnabled,
        schedulerEnabled: settings.schedulerEnabled,
        scheduleHour: settings.scheduleHour,
        scheduleMinute: settings.scheduleMinute,
        scheduleTimezone: settings.scheduleTimezone,
        maxConcurrentJobs: settings.maxConcurrentJobs,
        maxRetries: settings.maxRetries,
        maxDocsPerSync: settings.maxDocsPerSync,
        chunkTokenBudget: settings.chunkTokenBudget,
        chunkOverlapTokens: settings.chunkOverlapTokens,
        tokenBudgetPerJob: settings.tokenBudgetPerJob,
        aiCostLimitUsdPerDay: settings.aiCostLimitUsdPerDay,
        embeddingProvider: settings.embeddingProvider,
        embeddingModel: settings.embeddingModel,
        approvedAiDataPolicy: settings.approvedAiDataPolicy,
      });
      setSettings(res.settings);
      setEmbeddingStatus(res.embeddingStatus);
      setMessage('Intelligence engine settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunScheduler = async () => {
    setMessage(null);
    setError(null);
    try {
      const res = await intelligenceApi.runScheduler();
      setMessage(
        res.triggered
          ? `Scheduler enqueued ${res.jobsEnqueued || 0} job(s).`
          : res.reason || 'Scheduler did not enqueue jobs.',
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to trigger scheduler.');
    }
  };

  const handleRunEvaluation = async () => {
    setRunningEval(true);
    setMessage(null);
    setError(null);
    try {
      const res = await intelligenceApi.runEvaluation();
      setMessage(
        `Evaluation complete: ${res.evaluation.passedCases}/${res.evaluation.totalCases} synthetic cases passed.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run evaluation suite.');
    } finally {
      setRunningEval(false);
    }
  };

  const handleJobAction = async (jobId: string, kind: 'retry' | 'cancel') => {
    try {
      if (kind === 'retry') await intelligenceApi.retryJob(jobId);
      else await intelligenceApi.cancelJob(jobId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to ${kind} job.`);
    }
  };

  if (loading || !settings) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-24 w-full" />
        <SkeletonBlock className="h-64 w-full" />
      </div>
    );
  }

  const activeJob = jobs.find((j) => j.id === selectedJobId) || jobs[0] || null;

  return (
    <div className="v-animate-in space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs font-medium text-[var(--v-text)] hover:bg-[var(--v-surface-muted)]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
        </button>
        <button
          type="button"
          onClick={() => void handleRunScheduler()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[var(--v-primary-soft)] px-3 py-1.5 text-xs font-medium text-[#2563EB] dark:border-[#1E40AF]/60 dark:text-[#60A5FA]"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" /> Trigger Daily Refresh
        </button>
        <button
          type="button"
          onClick={() => void handleRunEvaluation()}
          disabled={runningEval}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50"
        >
          {runningEval ? 'Running…' : 'Run AI Evaluation Suite'}
        </button>
      </div>

      {message && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[var(--v-primary-soft)] px-4 py-2.5 text-xs text-[#1E3A8A] dark:border-[#1E40AF]/60 dark:text-[#BFDBFE]">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      {metrics && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            { label: 'Active / Queued Jobs', value: `${metrics.activeJobs} / ${metrics.queuedJobs}` },
            { label: 'Completed / Partial', value: `${metrics.completedJobs} / ${metrics.partialJobs}` },
            { label: 'Auth-Blocked / Failed', value: `${metrics.authBlockedJobs} / ${metrics.failedJobs}` },
            { label: 'Docs / Chunks / Facts', value: `${metrics.activeDocuments} / ${metrics.indexedChunks} / ${metrics.activeFacts}` },
            { label: 'Outbox Pending', value: String(metrics.outboxPending) },
          ].map((m) => (
            <div key={m.label} className="v-card p-3.5">
              <div className="text-[11px] text-[var(--v-text-muted)]">{m.label}</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[var(--v-text)] tabular-nums">
                {m.value}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="v-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--v-border)] bg-[#F4F7FC] px-5 py-3.5 dark:bg-[#111C33]">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-sm font-semibold text-[var(--v-text)]">
                Durable Sync Job Pipeline ({jobs.length})
              </h2>
              {activeJob && (
                <p className="text-[11px] text-[var(--v-text-muted)]">
                  Showing real pipeline stage for <code className="font-mono">{activeJob.id}</code>
                </p>
              )}
            </div>
          </div>
          <img
            src={VERITAS_ASSETS.svg.pipelineStrip}
            alt="Ingestion pipeline workflow diagram"
            className="hidden h-9 w-auto sm:block"
          />
        </div>

        <div className="space-y-4 p-5">
          {metrics && (
            <DistributionBar
              label="Sync job status breakdown"
              total={
                metrics.activeJobs +
                metrics.queuedJobs +
                metrics.completedJobs +
                metrics.partialJobs +
                metrics.authBlockedJobs +
                metrics.failedJobs
              }
              segments={[
                { key: 'completed', label: 'Completed', count: metrics.completedJobs, color: '#16A34A' },
                { key: 'active', label: 'Active', count: metrics.activeJobs, color: '#2563EB' },
                { key: 'queued', label: 'Queued', count: metrics.queuedJobs, color: '#64748B' },
                { key: 'partial', label: 'Partial', count: metrics.partialJobs, color: '#D97706' },
                { key: 'blocked', label: 'Auth Blocked', count: metrics.authBlockedJobs, color: '#EA580C' },
                { key: 'failed', label: 'Failed', count: metrics.failedJobs, color: '#DC2626' },
              ]}
            />
          )}

          {activeJob && <PipelineWorkflow job={activeJob} />}

        {jobs.length === 0 ? (
          <EmptyState
            imageSrc={VERITAS_ASSETS.emptySyncJobs}
            imageAlt="No synchronization jobs queued"
            title="No synchronization jobs yet"
            description="Jobs appear here when triggered from an application profile, outbox event, or scheduled refresh."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b border-[var(--v-border)] text-[10px] uppercase tracking-wide text-[var(--v-text-muted)]">
                <tr>
                  <th className="py-2">Job ID</th>
                  <th className="py-2">Trigger</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Attempts</th>
                  <th className="py-2">Note / Error</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--v-border)]">
                {jobs.map((j) => {
                  const isSel = activeJob?.id === j.id;
                  return (
                    <tr
                      key={j.id}
                      onClick={() => setSelectedJobId(j.id)}
                      className={`cursor-pointer transition-colors ${
                        isSel ? 'bg-[var(--v-primary-soft)]/50' : 'hover:bg-[var(--v-surface-muted)]/45'
                      }`}
                    >
                      <td className="py-2.5 font-mono font-medium">{j.id}</td>
                      <td className="py-2.5">{j.triggerType}</td>
                      <td className="py-2.5 font-mono text-[10px] font-semibold uppercase">
                        {j.status.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 font-mono tabular-nums">
                        {j.attemptCount}/{j.maxAttempts}
                      </td>
                      <td className="max-w-[260px] truncate py-2.5 text-[11px] text-[var(--v-text-muted)]">
                        {j.errorMessage || j.currentStage}
                      </td>
                      <td className="space-x-2 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        {['failed', 'partially_completed', 'cancelled', 'awaiting_authorization', 'awaiting_app_confirmation'].includes(j.status) && (
                          <button
                            type="button"
                            onClick={() => void handleJobAction(j.id, 'retry')}
                            className="text-[11px] font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                          >
                            Retry
                          </button>
                        )}
                        {!['completed', 'cancelled'].includes(j.status) && (
                          <button
                            type="button"
                            onClick={() => void handleJobAction(j.id, 'cancel')}
                            className="text-[11px] font-medium text-[#B91C1C] hover:underline dark:text-[#FCA5A5]"
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </div>

      <form onSubmit={handleSaveSettings} className="v-card v-card-pad space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--v-border)] pb-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[var(--v-text)]">
              <Cpu className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>Pipeline &amp; Scheduler Configuration</span>
            </h2>
            <p className="text-[11px] text-[var(--v-text-muted)]">
              Scheduler runtime: <code className="font-mono">{schedulerMode}</code> · In-process polling requires an always-on host for guaranteed daily execution.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E3A8A] dark:bg-[#2563EB]"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" /> {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex items-center gap-2 text-[var(--v-text)]">
            <input
              type="checkbox"
              checked={settings.pipelineEnabled}
              onChange={(e) => setSettings({ ...settings, pipelineEnabled: e.target.checked })}
            />
            Pipeline Enabled
          </label>
          <label className="flex items-center gap-2 text-[var(--v-text)]">
            <input
              type="checkbox"
              checked={settings.schedulerEnabled}
              onChange={(e) => setSettings({ ...settings, schedulerEnabled: e.target.checked })}
            />
            Daily Scheduler Enabled
          </label>
          <div>
            <label className="block text-[11px] text-[var(--v-text-muted)]">Schedule Hour (0–23)</label>
            <input
              type="number"
              min={0}
              max={23}
              value={settings.scheduleHour}
              onChange={(e) => setSettings({ ...settings, scheduleHour: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 font-mono dark:bg-[var(--v-canvas)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--v-text-muted)]">Timezone</label>
            <input
              value={settings.scheduleTimezone}
              onChange={(e) => setSettings({ ...settings, scheduleTimezone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 font-mono dark:bg-[var(--v-canvas)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--v-text-muted)]">Max Docs / Sync</label>
            <input
              type="number"
              min={1}
              max={2000}
              value={settings.maxDocsPerSync}
              onChange={(e) => setSettings({ ...settings, maxDocsPerSync: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 font-mono dark:bg-[var(--v-canvas)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--v-text-muted)]">Chunk Token Budget</label>
            <input
              type="number"
              min={100}
              max={2000}
              value={settings.chunkTokenBudget}
              onChange={(e) => setSettings({ ...settings, chunkTokenBudget: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 font-mono dark:bg-[var(--v-canvas)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--v-text-muted)]">Token Budget / Job</label>
            <input
              type="number"
              min={1000}
              max={500000}
              value={settings.tokenBudgetPerJob}
              onChange={(e) => setSettings({ ...settings, tokenBudgetPerJob: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 font-mono dark:bg-[var(--v-canvas)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--v-text-muted)]">AI Data Policy</label>
            <select
              value={settings.approvedAiDataPolicy}
              onChange={(e) => setSettings({ ...settings, approvedAiDataPolicy: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 dark:bg-[var(--v-canvas)]"
            >
              <option value="fail_closed_unconfigured">Fail-Closed (Deterministic Only)</option>
              <option value="approved_internal_gateway">Approved Internal LiteLLM Gateway</option>
            </select>
          </div>
        </div>
        {embeddingStatus && (
          <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 p-3 text-[11px] text-[var(--v-text-secondary)]">
            <strong>Embedding / Vector Status:</strong> {embeddingStatus.note}
          </div>
        )}
      </form>

      {evaluations.length > 0 && (
        <div className="v-card v-card-pad space-y-3">
          <h2 className="font-display text-sm font-semibold text-[var(--v-text)]">
            Latest Synthetic AI Evaluation ({evaluations[0].passedCases}/{evaluations[0].totalCases})
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {evaluations[0].cases.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)]/35 p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2 font-medium text-[var(--v-text)]">
                  <span>{c.label}</span>
                  <span
                    className={
                      c.passed
                        ? 'font-mono text-[#15803D] dark:text-[#86EFAC]'
                        : 'font-mono text-[#B91C1C] dark:text-[#FCA5A5]'
                    }
                  >
                    {c.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-[var(--v-text-muted)]">
                  {c.detail}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="v-card v-card-pad space-y-3">
        <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[var(--v-text)]">
          <ShieldCheck className="h-4 w-4 text-[#0D9488]" aria-hidden="true" />
          <span>Production Adapter Readiness</span>
        </h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {adapters.map((a) => {
            const st = a.status.toLowerCase();
            const tone =
              st.includes('active') || st.includes('ready')
                ? 'text-[#15803D] dark:text-[#86EFAC]'
                : st.includes('stub') || st.includes('unconfigured') || st.includes('pending')
                  ? 'text-[#B45309] dark:text-[#FCD34D]'
                  : 'text-[var(--v-text-muted)]';
            return (
              <div key={a.id} className="rounded-lg border border-[var(--v-border)] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--v-text)]">{a.name}</span>
                  <span className={`font-mono text-[10px] font-semibold uppercase ${tone}`}>
                    {a.status}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[var(--v-text-muted)]">{a.notes}</p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="v-card v-card-pad space-y-3">
        <h2 className="font-display text-sm font-semibold text-[var(--v-text)]">
          Recent Audit Events ({audit.length})
        </h2>
        {audit.length === 0 ? (
          <p className="text-xs text-[var(--v-text-muted)]">No intelligence audit events recorded yet.</p>
        ) : (
          <div className="space-y-1.5 text-[11px]">
            {audit.slice(0, 15).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--v-border)] pb-1.5 last:border-b-0"
              >
                <span className="text-[var(--v-text-secondary)]">
                  <strong className="text-[var(--v-text)]">{ev.action}</strong> ·{' '}
                  {ev.actorName || 'system'} ({ev.actorRole || 'system'})
                  {ev.detail ? ` — ${ev.detail}` : ''}
                </span>
                <span className="font-mono text-[10px] text-[var(--v-text-muted)] tabular-nums">
                  {ev.createdAt}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
