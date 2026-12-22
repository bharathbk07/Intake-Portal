import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  DownloadCloud,
  Fingerprint,
  Lock,
  ScanSearch,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { SyncJobRecord } from '../../types/intelligence';

const PIPELINE_STAGES = [
  { id: 'identification', label: 'Identification', match: ['identif', 'queued', 'init', 'match'], icon: Fingerprint },
  { id: 'discovery', label: 'Discovery', match: ['discov', 'scope', 'source', 'auth'], icon: ScanSearch },
  { id: 'collecting', label: 'Collecting', match: ['collect', 'fetch', 'retriev', 'pull'], icon: DownloadCloud },
  { id: 'processing', label: 'Processing', match: ['process', 'clean', 'norm', 'parse'], icon: Cpu },
  { id: 'indexing', label: 'Indexing', match: ['index', 'chunk', 'embed', 'store'], icon: Database },
  { id: 'extracting', label: 'AI Extraction', match: ['extract', 'synth', 'analy', 'llm'], icon: Sparkles },
  { id: 'validation', label: 'Validation', match: ['valid', 'verify', 'check', 'conflict'], icon: ShieldCheck },
  { id: 'published', label: 'Published', match: ['publish', 'complet', 'done'], icon: Send },
] as const;

function matchStageIndex(rawStage: string): number {
  const s = rawStage.toLowerCase();
  if (!s) return -1;
  return PIPELINE_STAGES.findIndex((st) => st.match.some((kw) => s.includes(kw)));
}

function resolveStageIndex(job: SyncJobRecord): {
  currentIdx: number;
  terminalState: 'ok' | 'partial' | 'blocked' | 'failed' | 'cancelled' | 'active' | 'queued';
} {
  const status = job.status;
  const stage = job.currentStage || '';
  const lastIdx = PIPELINE_STAGES.length - 1;

  if (status === 'completed') return { currentIdx: lastIdx, terminalState: 'ok' };
  if (status === 'partially_completed') return { currentIdx: lastIdx, terminalState: 'partial' };
  if (status === 'cancelled') {
    const idx = matchStageIndex(stage);
    return { currentIdx: Math.max(0, idx), terminalState: 'cancelled' };
  }
  if (status === 'awaiting_authorization' || status === 'awaiting_app_confirmation') {
    return { currentIdx: 1, terminalState: 'blocked' };
  }
  if (status === 'failed') {
    const idx = matchStageIndex(stage);
    return { currentIdx: Math.max(0, idx), terminalState: 'failed' };
  }
  if (status === 'queued' || status === 'retrying') {
    return { currentIdx: 0, terminalState: 'queued' };
  }

  const found = matchStageIndex(stage);
  return { currentIdx: found >= 0 ? found : 2, terminalState: 'active' };
}

export function PipelineWorkflow({ job }: { job: SyncJobRecord }) {
  const { currentIdx, terminalState } = resolveStageIndex(job);

  const badgeTone =
    terminalState === 'ok'
      ? 'text-[#15803D] dark:text-[#86EFAC]'
      : terminalState === 'partial' || terminalState === 'blocked'
        ? 'text-[#B45309] dark:text-[#FCD34D]'
        : terminalState === 'failed'
          ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
          : terminalState === 'cancelled'
            ? 'text-[var(--v-text-muted)]'
            : 'text-[#2563EB] dark:text-[#60A5FA]';

  const completedRatio =
    terminalState === 'ok'
      ? 100
      : Math.round(((currentIdx + (terminalState === 'active' ? 0.5 : 0)) / PIPELINE_STAGES.length) * 100);

  return (
    <div className="rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-muted)]/40 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-[var(--v-text)]">{job.id}</span>
          <span className="text-[var(--v-text-muted)]">· {job.triggerType}</span>
          <span className="text-[var(--v-text-muted)]">
            · Attempt <span className="font-mono tabular-nums">{job.attemptCount}/{job.maxAttempts}</span>
          </span>
          {job.currentStage && (
            <span className="text-[var(--v-text-secondary)]">
              · Stage: <span className="font-mono text-[11px]">{job.currentStage}</span>
            </span>
          )}
        </div>
        <span className={`font-mono text-[11px] font-semibold uppercase ${badgeTone}`}>
          {job.status.replace(/_/g, ' ')}
        </span>
      </div>

      <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--v-surface)]">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${
            terminalState === 'ok'
              ? 'bg-[#16A34A]'
              : terminalState === 'failed'
                ? 'bg-[#DC2626]'
                : terminalState === 'blocked' || terminalState === 'partial'
                  ? 'bg-[#D97706]'
                  : terminalState === 'cancelled'
                    ? 'bg-[#64748B]'
                    : 'bg-[#2563EB] motion-safe:animate-pulse'
          }`}
          style={{ width: `${Math.max(8, completedRatio)}%` }}
          aria-hidden="true"
        />
      </div>

      <ol
        className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8"
        aria-label={`Pipeline stages for job ${job.id}`}
      >
        {PIPELINE_STAGES.map((stage, idx) => {
          const StageIcon = stage.icon;
          const isCompleted =
            terminalState === 'ok' ||
            idx < currentIdx ||
            (terminalState === 'partial' && idx < PIPELINE_STAGES.length - 1);
          const isCurrent = idx === currentIdx && terminalState !== 'ok';

          let icon = <StageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--v-text-muted)]/60" aria-hidden="true" />;
          let lineTone = 'text-[var(--v-text-muted)]';
          let cardTone = 'border-transparent bg-[var(--v-surface)]/55';

          if (isCompleted) {
            icon = <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A] dark:text-[#86EFAC]" aria-hidden="true" />;
            lineTone = 'text-[var(--v-text)]';
            cardTone = 'border-[#BBF7D0]/60 bg-[var(--v-surface)] dark:border-[#166534]/50';
          } else if (isCurrent && terminalState === 'blocked') {
            icon = <Lock className="h-3.5 w-3.5 shrink-0 text-[#D97706] dark:text-[#FCD34D]" aria-hidden="true" />;
            lineTone = 'text-[#B45309] dark:text-[#FCD34D] font-semibold';
            cardTone = 'border-[#FDE68A] bg-[#FFFBEB] dark:border-[#92400E]/70 dark:bg-[#451A03]/45';
          } else if (isCurrent && terminalState === 'partial') {
            icon = <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D97706] dark:text-[#FCD34D]" aria-hidden="true" />;
            lineTone = 'text-[#B45309] dark:text-[#FCD34D] font-semibold';
            cardTone = 'border-[#FDE68A] bg-[#FFFBEB] dark:border-[#92400E]/70 dark:bg-[#451A03]/45';
          } else if (isCurrent && terminalState === 'failed') {
            icon = <XCircle className="h-3.5 w-3.5 shrink-0 text-[#DC2626] dark:text-[#FCA5A5]" aria-hidden="true" />;
            lineTone = 'text-[#B91C1C] dark:text-[#FCA5A5] font-semibold';
            cardTone = 'border-[#FECACA] bg-[#FEF2F2] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/45';
          } else if (isCurrent && (terminalState === 'active' || terminalState === 'queued')) {
            icon = (
              <StageIcon
                className={`h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA] ${
                  terminalState === 'active' ? 'motion-safe:animate-pulse' : ''
                }`}
                aria-hidden="true"
              />
            );
            lineTone = 'text-[#2563EB] dark:text-[#60A5FA] font-semibold';
            cardTone = 'border-[#BFDBFE] bg-[var(--v-primary-soft)] dark:border-[#1E40AF]/70';
          }

          return (
            <li
              key={stage.id}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] ${cardTone}`}
            >
              {icon}
              <span className={`truncate ${lineTone}`}>{stage.label}</span>
            </li>
          );
        })}
      </ol>

      {job.errorMessage && (
        <p className="mt-3 text-xs text-[#B45309] dark:text-[#FCD34D]">{job.errorMessage}</p>
      )}
    </div>
  );
}
