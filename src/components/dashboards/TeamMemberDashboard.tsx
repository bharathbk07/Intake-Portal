import React, { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Play, Search } from 'lucide-react';
import { getTrackMeta, resolveTracks } from '../../data/seedData';
import { IntakeRequest, PortalUser, TestCategory, TestTrack } from '../../types/portal';
import { formatShortDate } from '../../utils/storage';
import { PriorityText, StatusIndicator } from '../common/StatusIndicator';

interface TeamMemberDashboardProps {
  requests: IntakeRequest[];
  tracks?: TestTrack[];
  currentUser: PortalUser;
  onSelectRequest: (req: IntakeRequest) => void;
  onStartExecution: (requestId: string) => void;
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
    const source =
      scope === 'mine'
        ? myTasks
        : requests.filter((r) => Boolean(r.assigneeId));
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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          Assigned Testing Tasks
        </h1>
        <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
          Coordinate with partner teams, track blockers, carry requests forward, and deliver sign-off reports ({currentUser.name} · {currentUser.title}).
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">My Assigned Total</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {myTasks.length}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Engagements owned</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Ready to Start</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
            {readyCount}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Awaiting execution</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">In Progress</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#B45309] dark:text-[#FCD34D] tabular-nums">
            {runningCount}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Active testing runs</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Completed Reports</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#15803D] dark:text-[#86EFAC] tabular-nums">
            {completedCount}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Published verdicts</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md bg-[#E2E8F0]/60 dark:bg-[#334155]/60 p-1">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'mine'
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                  : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              My Tasks ({myTasks.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('team')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'team'
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                  : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              All Team Tasks
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-md bg-[#E2E8F0]/60 dark:bg-[#334155]/60 p-1">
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
                className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  stageFilter === st.id
                    ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={coordFilter}
            onChange={(e) =>
              setCoordFilter(
                e.target.value as 'all' | 'blocked_waiting' | 'on_track' | 'ready',
              )
            }
            aria-label="Filter tasks by coordination status"
            className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
          >
            <option value="all">All Coordination States</option>
            <option value="blocked_waiting">Waiting / Blocked</option>
            <option value="on_track">On Track</option>
            <option value="ready">Ready for Sign-Off</option>
          </select>

          <select
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value as 'all' | TestCategory)}
            aria-label="Filter tasks by track"
            className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
          >
            <option value="all">All Tracks</option>
            {orderedTracks.map((track) => (
              <option key={track.id} value={track.id}>
                {track.shortLabel}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8] dark:text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              className="w-48 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] py-1.5 pl-8 pr-2.5 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {visibleBase.length === 0 ? (
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-6 py-12 text-center">
          <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">No testing tasks match this view</p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
            Switch to All Team Tasks or adjust the stage filter to see other engagements.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visibleBase.map((task) => (
            <article
              key={task.id}
              className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5 transition-colors hover:border-[#CBD5E1] dark:hover:border-[#475569]"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                      {task.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getTrackMeta(task.category, orderedTracks).shortLabel}</span>
                    <span aria-hidden="true">·</span>
                    <PriorityText priority={task.priority} />
                  </div>
                  <StatusIndicator status={task.status} />
                </div>

                <h2
                  onClick={() => onSelectRequest(task)}
                  className="mt-2.5 cursor-pointer text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9] hover:text-[#1D4ED8] dark:hover:text-[#93C5FD]"
                >
                  {task.title}
                </h2>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  <span>{task.applicationName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#334155] dark:text-[#CBD5E1]">{task.environment}</span>
                  {task.dueDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Due {formatShortDate(task.dueDate)}
                      </span>
                    </>
                  )}
                </div>

                {(task.coordinationStatus || task.nextStep) && task.status !== 'completed' && (
                  <div className="mt-3 rounded border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] px-3 py-2 text-xs">
                    <span
                      className={
                        task.coordinationStatus === 'Environment Blocked'
                          ? 'font-semibold text-[#B91C1C] dark:text-[#FCA5A5]'
                          : task.coordinationStatus === 'Waiting on Team'
                            ? 'font-semibold text-[#B45309] dark:text-[#FCD34D]'
                            : task.coordinationStatus === 'Ready for Sign-Off'
                              ? 'font-semibold text-[#15803D] dark:text-[#86EFAC]'
                              : 'font-semibold text-[#1D4ED8] dark:text-[#60A5FA]'
                      }
                    >
                      {task.coordinationStatus || 'On Track'}
                    </span>
                    {task.nextStep && (
                      <span className="text-[#475569] dark:text-[#94A3B8]"> · {task.nextStep}</span>
                    )}
                  </div>
                )}

                {task.reviewerNotes && (
                  <p className="mt-2.5 rounded bg-[#F8FAFC] dark:bg-[#0B1120] px-3 py-2 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                    <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">Reviewer guidance:</span>{' '}
                    {task.reviewerNotes}
                  </p>
                )}

                {task.executionReport && (
                  <div className="mt-3 rounded border border-[#BBF7D0] dark:border-[#166534]/70 bg-[#F0FDF4]/60 dark:bg-[#052E16]/40 px-3 py-2 text-xs text-[#166534] dark:text-[#86EFAC]">
                    <span className="font-semibold">Verdict: {task.executionReport.verdict}</span>
                    {task.executionReport.observedMetrics && (
                      <div className="mt-0.5 font-mono text-[11px]">
                        {task.executionReport.observedMetrics}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3.5">
                <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Assignee:{' '}
                  <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    {task.assigneeName || 'Unassigned'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {task.status === 'assigned' && (
                    <button
                      type="button"
                      onClick={() => onStartExecution(task.id)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] dark:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E293B] dark:hover:bg-[#1D4ED8] whitespace-nowrap"
                    >
                      <Play className="h-3 w-3" />
                      Start Execution
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectRequest(task)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80 whitespace-nowrap"
                  >
                    {task.status === 'completed' ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D] dark:text-[#86EFAC]" />
                        <span>View / Edit Report</span>
                      </>
                    ) : (
                      <>
                        <span>Coordinate & Update</span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-[#64748B] dark:text-[#94A3B8]" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
