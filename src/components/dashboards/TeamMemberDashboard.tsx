import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpRight, CheckCircle2, Clock, Play, Search } from 'lucide-react';
import { getTrackMeta, resolveTracks } from '../../data/seedData';
import { IntakeRequest, PortalUser, TestCategory, TestTrack } from '../../types/portal';
import { formatShortDate } from '../../utils/storage';
import { PriorityText, StatusIndicator } from '../common/StatusIndicator';
import { VERITAS_ASSETS } from '../ui/veritasAssets';
import {
  DistributionBar,
  EmptyState,
  SectionHeader,
} from '../ui/VeritasPrimitives';
import { getTrackAccent, getTrackIcon } from '../ui/VisualHelpers';

interface TeamMemberDashboardProps {
  requests: IntakeRequest[];
  tracks?: TestTrack[];
  currentUser: PortalUser;
  onSelectRequest: (req: IntakeRequest) => void;
  onStartExecution: (requestId: string) => void;
}

function computeIntakeCompleteness(task: IntakeRequest): { done: number; total: number; pct: number } {
  const checks = [
    Object.keys(task.answers || {}).length > 0,
    Boolean(task.environment?.trim()),
    Boolean(task.dueDate?.trim() || task.targetReleaseDate?.trim()),
    Boolean(task.reviewerNotes?.trim()),
  ];
  const done = checks.filter(Boolean).length;
  return { done, total: checks.length, pct: Math.round((done / checks.length) * 100) };
}

export function TeamMemberDashboard({
  requests,
  tracks,
  currentUser,
  onSelectRequest,
  onStartExecution,
}: TeamMemberDashboardProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const [scope, setScope] = useState<'mine' | 'team'>('mine');
  const [stageFilter, setStageFilter] = useState<'active' | 'completed' | 'all'>('active');
  const [coordFilter, setCoordFilter] = useState<'all' | 'blocked_waiting' | 'on_track' | 'ready'>('all');
  const [trackFilter, setTrackFilter] = useState<'all' | TestCategory>('all');
  const [search, setSearch] = useState('');

  const myTasks = useMemo(
    () => requests.filter((r) => r.assigneeId === currentUser.id),
    [requests, currentUser.id],
  );

  const visibleBase = useMemo(() => {
    const source = scope === 'mine' ? myTasks : requests.filter((r) => Boolean(r.assigneeId));
    const q = search.trim().toLowerCase();
    return source.filter((req) => {
      if (stageFilter === 'active') {
        if (!['assigned', 'in_progress'].includes(req.status)) return false;
      } else if (stageFilter === 'completed') {
        if (req.status !== 'completed') return false;
      }
      if (coordFilter === 'blocked_waiting') {
        if (
          req.coordinationStatus !== 'Waiting on Team' &&
          req.coordinationStatus !== 'Environment Blocked'
        ) {
          return false;
        }
      } else if (coordFilter === 'on_track') {
        if (req.coordinationStatus && req.coordinationStatus !== 'On Track') return false;
      } else if (coordFilter === 'ready') {
        if (req.coordinationStatus !== 'Ready for Sign-Off') return false;
      }
      if (trackFilter !== 'all' && req.category !== trackFilter) return false;
      if (!q) return true;
      const hay = `${req.id} ${req.title} ${req.applicationName} ${req.environment} ${req.nextStep || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [myTasks, requests, scope, stageFilter, coordFilter, trackFilter, search]);

  const readyCount = myTasks.filter((r) => r.status === 'assigned').length;
  const runningCount = myTasks.filter((r) => r.status === 'in_progress').length;
  const completedCount = myTasks.filter((r) => r.status === 'completed').length;

  return (
    <div className="v-animate-in space-y-6">
      <SectionHeader
        title="Assigned Testing Tasks"
        subtitle={`Coordinate with partner teams, track blockers, and deliver sign-off verdicts (${currentUser.name} · ${currentUser.title}).`}
      />

      <div className="v-card v-card-pad space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-[var(--v-text)]">
              My Execution Progress
            </h2>
            <p className="text-xs text-[var(--v-text-muted)]">
              {myTasks.length} total assigned engagements
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs">
            <div>
              <span className="text-[var(--v-text-muted)]">Ready </span>
              <span className="font-mono text-sm font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums">
                {readyCount}
              </span>
            </div>
            <div>
              <span className="text-[var(--v-text-muted)]">In progress </span>
              <span className="font-mono text-sm font-semibold text-[#7C3AED] dark:text-[#A78BFA] tabular-nums">
                {runningCount}
              </span>
            </div>
            <div>
              <span className="text-[var(--v-text-muted)]">Completed </span>
              <span className="font-mono text-sm font-semibold text-[#15803D] dark:text-[#86EFAC] tabular-nums">
                {completedCount}
              </span>
            </div>
          </div>
        </div>

        <DistributionBar
          label="My task distribution"
          total={myTasks.length}
          segments={[
            { key: 'assigned', label: 'Ready to Start', count: readyCount, color: '#2563EB' },
            { key: 'in_progress', label: 'In Progress', count: runningCount, color: '#7C3AED' },
            { key: 'completed', label: 'Completed', count: completedCount, color: '#16A34A' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[var(--v-surface-muted)] p-1">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'mine'
                  ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-xs'
                  : 'text-[var(--v-text-secondary)] hover:text-[var(--v-text)]'
              }`}
            >
              My Tasks ({myTasks.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('team')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'team'
                  ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-xs'
                  : 'text-[var(--v-text-secondary)] hover:text-[var(--v-text)]'
              }`}
            >
              All Team Tasks
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[var(--v-surface-muted)] p-1">
            {(
              [
                { id: 'active', label: 'Active' },
                { id: 'completed', label: 'Completed' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStageFilter(st.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  stageFilter === st.id
                    ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-xs'
                    : 'text-[var(--v-text-secondary)] hover:text-[var(--v-text)]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={coordFilter}
            onChange={(e) =>
              setCoordFilter(
                e.target.value as 'all' | 'blocked_waiting' | 'on_track' | 'ready',
              )
            }
            aria-label="Filter tasks by coordination status"
            className="rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text)] focus:border-[#2563EB] focus:outline-none dark:bg-[var(--v-canvas)]"
          >
            <option value="all">All Coordination</option>
            <option value="blocked_waiting">Waiting / Blocked</option>
            <option value="on_track">On Track</option>
            <option value="ready">Ready for Sign-Off</option>
          </select>

          <select
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value as 'all' | TestCategory)}
            aria-label="Filter tasks by track"
            className="rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text)] focus:border-[#2563EB] focus:outline-none dark:bg-[var(--v-canvas)]"
          >
            <option value="all">All Tracks</option>
            {orderedTracks.map((track) => (
              <option key={track.id} value={track.id}>
                {track.shortLabel}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--v-text-muted)]" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks…"
              className="w-44 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--v-text)] placeholder:text-[var(--v-text-muted)] focus:border-[#2563EB] focus:outline-none dark:bg-[var(--v-canvas)]"
            />
          </div>
        </div>
      </div>

      {visibleBase.length === 0 ? (
        <EmptyState
          imageSrc={VERITAS_ASSETS.svg.emptyTeamTasks}
          imageAlt="No testing tasks match this view"
          title="No testing tasks match this view"
          description="Switch to All Team Tasks or adjust the stage and coordination filters to view other engagements."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visibleBase.map((task) => {
            const completeness = computeIntakeCompleteness(task);
            return (
              <article
                key={task.id}
                className="v-card v-card-pad flex flex-col justify-between transition-colors hover:border-[var(--v-border-strong)]"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-[var(--v-text-muted)]">
                      {(() => {
                        const meta = getTrackMeta(task.category, orderedTracks);
                        const TrackIcon = getTrackIcon(task.category, meta.label);
                        return (
                          <span
                            className="inline-flex h-5 w-5 items-center justify-center rounded bg-[var(--v-surface-muted)]"
                            title={meta.label}
                          >
                            <TrackIcon
                              className="h-3.5 w-3.5"
                              style={{ color: getTrackAccent(task.category, meta.label) }}
                              aria-hidden="true"
                            />
                          </span>
                        );
                      })()}
                      <span className="font-mono font-semibold text-[var(--v-text)] tabular-nums">
                        {task.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{getTrackMeta(task.category, orderedTracks).shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <PriorityText priority={task.priority} />
                    </div>
                    <StatusIndicator status={task.status} compact />
                  </div>

                  <h2
                    onClick={() => onSelectRequest(task)}
                    className="mt-2.5 cursor-pointer font-display text-base font-semibold text-[var(--v-text)] hover:text-[#2563EB] dark:hover:text-[#93C5FD]"
                  >
                    {task.title}
                  </h2>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--v-text-muted)]">
                    <span>{task.applicationName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[var(--v-text-secondary)]">
                      {task.environment}
                    </span>
                    {task.dueDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Due {formatShortDate(task.dueDate)}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[var(--v-text-muted)]">
                      <span>Intake context completeness</span>
                      <span className="font-mono tabular-nums">
                        {completeness.done}/{completeness.total} fields
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--v-surface-muted)]">
                      <div
                        style={{
                          width: `${completeness.pct}%`,
                          backgroundColor:
                            completeness.pct === 100
                              ? '#16A34A'
                              : completeness.pct >= 75
                                ? '#0D9488'
                                : '#D97706',
                        }}
                        className="h-full rounded-full transition-[width] duration-300"
                      />
                    </div>
                  </div>

                  {(task.coordinationStatus || task.nextStep) && task.status !== 'completed' && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 px-3 py-2 text-xs">
                      {task.coordinationStatus === 'Environment Blocked' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B91C1C] dark:text-[#FCA5A5]" aria-hidden="true" />
                      ) : task.coordinationStatus === 'Waiting on Team' ? (
                        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309] dark:text-[#FCD34D]" aria-hidden="true" />
                      ) : (
                        <CheckCircle2
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            task.coordinationStatus === 'Ready for Sign-Off'
                              ? 'text-[#15803D] dark:text-[#86EFAC]'
                              : 'text-[#2563EB] dark:text-[#60A5FA]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <span
                          className={
                            task.coordinationStatus === 'Environment Blocked'
                              ? 'font-semibold text-[#B91C1C] dark:text-[#FCA5A5]'
                              : task.coordinationStatus === 'Waiting on Team'
                                ? 'font-semibold text-[#B45309] dark:text-[#FCD34D]'
                                : task.coordinationStatus === 'Ready for Sign-Off'
                                  ? 'font-semibold text-[#15803D] dark:text-[#86EFAC]'
                                  : 'font-semibold text-[#2563EB] dark:text-[#60A5FA]'
                          }
                        >
                          {task.coordinationStatus || 'On Track'}
                        </span>
                        {task.nextStep && (
                          <span className="text-[var(--v-text-secondary)]"> · {task.nextStep}</span>
                        )}
                      </div>
                    </div>
                  )}

                  {task.reviewerNotes && (
                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--v-text-secondary)]">
                      <span className="font-medium text-[var(--v-text)]">Reviewer guidance:</span>{' '}
                      {task.reviewerNotes}
                    </p>
                  )}

                  {task.executionReport && (
                    <div className="mt-3 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4]/60 px-3 py-2 text-xs text-[#166534] dark:border-[#166534]/70 dark:bg-[#052E16]/40 dark:text-[#86EFAC]">
                      <span className="font-semibold">Verdict: {task.executionReport.verdict}</span>
                      {task.executionReport.observedMetrics && (
                        <div className="mt-0.5 font-mono text-[11px]">
                          {task.executionReport.observedMetrics}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--v-border)] pt-3.5">
                  <div className="text-xs text-[var(--v-text-muted)]">
                    Owner:{' '}
                    <span className="font-medium text-[var(--v-text)]">
                      {task.assigneeName || 'Unassigned'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {task.status === 'assigned' && (
                      <button
                        type="button"
                        onClick={() => onStartExecution(task.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3A8A] whitespace-nowrap dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        Start
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectRequest(task)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs font-medium text-[var(--v-text)] hover:bg-[var(--v-surface-muted)] whitespace-nowrap"
                    >
                      {task.status === 'completed' ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#86EFAC]" aria-hidden="true" />
                          <span>View Report</span>
                        </>
                      ) : (
                        <>
                          <span>Open Task</span>
                          <ArrowUpRight className="h-3.5 w-3.5 text-[var(--v-text-muted)]" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
