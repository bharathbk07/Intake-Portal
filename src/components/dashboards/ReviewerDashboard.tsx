import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  GitBranch,
  Kanban,
  LayoutList,
  Search,
  ShieldCheck,
  Table2,
  UserCheck,
} from 'lucide-react';
import { getTrackMeta, resolveTracks, STATUS_META } from '../../data/seedData';
import {
  IntakeQuestion,
  IntakeRequest,
  PortalUser,
  RequestStatus,
  TestCategory,
  TestTrack,
} from '../../types/portal';
import { formatShortDate } from '../../utils/storage';
import { BranchingMap } from '../intake/BranchingMap';
import { PriorityText, StatusIndicator } from '../common/StatusIndicator';
import { VERITAS_ASSETS } from '../ui/veritasAssets';
import {
  CapacityBar,
  DistributionBar,
  EmptyState,
  SectionHeader,
} from '../ui/VeritasPrimitives';
import { getTrackAccent, getTrackIcon } from '../ui/VisualHelpers';

export type ReviewerTab = 'queue' | 'branching';
type QueueViewMode = 'list' | 'board' | 'table';

const KANBAN_COLUMNS: Array<{ id: RequestStatus; label: string; color: string }> = [
  { id: 'submitted', label: 'Submitted', color: '#64748B' },
  { id: 'under_review', label: 'Under Review', color: '#2563EB' },
  { id: 'changes_requested', label: 'Changes Req.', color: '#D97706' },
  { id: 'assigned', label: 'Assigned', color: '#0D9488' },
  { id: 'in_progress', label: 'In Progress', color: '#7C3AED' },
  { id: 'completed', label: 'Completed', color: '#16A34A' },
];

interface ReviewerDashboardProps {
  requests: IntakeRequest[];
  questions: IntakeQuestion[];
  tracks?: TestTrack[];
  users: PortalUser[];
  currentUser: PortalUser;
  activeTab?: ReviewerTab;
  onChangeTab?: (tab: ReviewerTab) => void;
  onSelectRequest: (req: IntakeRequest) => void;
  onQuickAssign: (
    requestId: string,
    assigneeId: string,
    dueDate: string,
    notes: string,
  ) => void;
}

export function ReviewerDashboard({
  requests,
  questions,
  tracks,
  users,
  currentUser,
  activeTab,
  onChangeTab,
  onSelectRequest,
  onQuickAssign,
}: ReviewerDashboardProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const [internalTab, setInternalTab] = useState<ReviewerTab>('queue');
  const currentTab = activeTab ?? internalTab;
  const setCurrentTab = (tab: ReviewerTab) => {
    if (onChangeTab) onChangeTab(tab);
    else setInternalTab(tab);
  };

  const [queueTab, setQueueTab] = useState<'triage' | 'assigned' | 'all'>('triage');
  const [viewMode, setViewMode] = useState<QueueViewMode>('list');
  const [trackFilter, setTrackFilter] = useState<'all' | TestCategory>('all');
  const [search, setSearch] = useState('');
  const [quickAssignId, setQuickAssignId] = useState<string | null>(null);
  const [quickAssignee, setQuickAssignee] = useState<string>('');
  const [quickDueDate, setQuickDueDate] = useState<string>('2026-12-28');

  const specialists = useMemo(
    () => users.filter((u) => u.role === 'team_member' && u.active),
    [users],
  );

  const specialistLoad = useMemo(() => {
    return specialists.map((sp) => {
      const activeCount = requests.filter(
        (r) =>
          r.assigneeId === sp.id &&
          (r.status === 'assigned' || r.status === 'in_progress'),
      ).length;
      const completedCount = requests.filter(
        (r) => r.assigneeId === sp.id && r.status === 'completed',
      ).length;
      return { user: sp, activeCount, completedCount };
    });
  }, [specialists, requests]);

  const maxSpecialistLoad = useMemo(
    () => Math.max(4, ...specialistLoad.map((s) => s.activeCount)),
    [specialistLoad],
  );

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of requests) {
      map[r.status] = (map[r.status] || 0) + 1;
    }
    return map;
  }, [requests]);

  const triageCount = (statusCounts.submitted || 0) + (statusCounts.under_review || 0);
  const changesCount = statusCounts.changes_requested || 0;
  const inFlightCount = (statusCounts.assigned || 0) + (statusCounts.in_progress || 0);
  const completedCount = statusCounts.completed || 0;

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((req) => {
      if (viewMode !== 'board') {
        if (queueTab === 'triage') {
          if (!['submitted', 'under_review', 'changes_requested'].includes(req.status)) {
            return false;
          }
        } else if (queueTab === 'assigned') {
          if (!['assigned', 'in_progress'].includes(req.status)) return false;
        }
      }
      if (trackFilter !== 'all' && req.category !== trackFilter) return false;
      if (!q) return true;
      const hay = `${req.id} ${req.title} ${req.applicationName} ${req.submitterName} ${req.assigneeName || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [requests, queueTab, trackFilter, search, viewMode]);

  const openQuickAssign = (req: IntakeRequest) => {
    const matched =
      specialists.find((s) => s.specialties.includes(req.category)) || specialists[0];
    setQuickAssignId(req.id);
    setQuickAssignee(req.assigneeId || matched?.id || '');
    setQuickDueDate(req.dueDate || req.targetReleaseDate || '2026-12-28');
  };

  return (
    <div className="v-animate-in space-y-6">
      <SectionHeader
        title={
          currentTab === 'branching'
            ? 'Intake Question Branching Map'
            : 'Reviewer Triage Workspace'
        }
        subtitle={
          currentTab === 'branching'
            ? 'Inspect conditional rules and simulate how answers unlock follow-up questions for submitters.'
            : `Verify E2E and non-functional readiness, request missing details, and balance specialist assignments (${currentUser.name}).`
        }
        actions={
          <div className="flex items-center gap-1 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)] p-1">
            <button
              type="button"
              onClick={() => setCurrentTab('queue')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                currentTab === 'queue'
                  ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-xs'
                  : 'text-[var(--v-text-secondary)] hover:text-[var(--v-text)]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Triage Queue
            </button>
            <button
              type="button"
              onClick={() => setCurrentTab('branching')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                currentTab === 'branching'
                  ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-xs'
                  : 'text-[var(--v-text-secondary)] hover:text-[var(--v-text)]'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              Branching Map
            </button>
          </div>
        }
      />

      {currentTab === 'branching' ? (
        <BranchingMap questions={questions} tracks={orderedTracks} />
      ) : (
        <>
          <div className="v-card v-card-pad space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-[var(--v-text)]">
                  Pipeline Distribution
                </h2>
                <p className="text-xs text-[var(--v-text-muted)]">
                  Live request breakdown across review and execution stages
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-5 text-xs">
                <div>
                  <span className="text-[var(--v-text-muted)]">Awaiting review </span>
                  <span className="font-mono text-sm font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums">
                    {triageCount}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--v-text-muted)]">Changes open </span>
                  <span className="font-mono text-sm font-semibold text-[#B45309] dark:text-[#FCD34D] tabular-nums">
                    {changesCount}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--v-text-muted)]">Active </span>
                  <span className="font-mono text-sm font-semibold text-[var(--v-text)] tabular-nums">
                    {inFlightCount}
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
              label="Request status distribution"
              total={requests.length}
              segments={KANBAN_COLUMNS.map((c) => ({
                key: c.id,
                label: c.label,
                count: statusCounts[c.id] || 0,
                color: c.color,
              }))}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {viewMode !== 'board' && (
                <div className="flex items-center gap-1 rounded-lg bg-[var(--v-surface-muted)] p-1">
                  {(
                    [
                      { id: 'triage', label: `Triage (${triageCount + changesCount})` },
                      { id: 'assigned', label: `Active (${inFlightCount})` },
                      { id: 'all', label: `All (${requests.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setQueueTab(tab.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        queueTab === tab.id
                          ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-xs'
                          : 'text-[var(--v-text-secondary)] hover:text-[var(--v-text)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              <div
                className="flex items-center gap-1 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] p-1"
                role="group"
                aria-label="Queue layout"
              >
                {(
                  [
                    { id: 'list', label: 'List', icon: LayoutList },
                    { id: 'board', label: 'Board', icon: Kanban },
                    { id: 'table', label: 'Table', icon: Table2 },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={viewMode === id}
                    onClick={() => setViewMode(id)}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      viewMode === id
                        ? 'bg-[var(--v-primary-soft)] text-[#2563EB] dark:text-[#60A5FA]'
                        : 'text-[var(--v-text-secondary)] hover:text-[var(--v-text)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value as 'all' | TestCategory)}
                aria-label="Filter queue by track"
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
                  placeholder="Filter queue…"
                  className="w-48 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--v-text)] placeholder:text-[var(--v-text-muted)] focus:border-[#2563EB] focus:outline-none dark:bg-[var(--v-canvas)]"
                />
              </div>
            </div>
          </div>

          {viewMode === 'board' ? (
            <div className="overflow-x-auto pb-2">
              <div className="grid min-w-[1140px] grid-cols-6 gap-3">
                {KANBAN_COLUMNS.map((col) => {
                  const colItems = filteredRequests.filter((r) => r.status === col.id);
                  return (
                    <section
                      key={col.id}
                      aria-label={`${col.label} requests`}
                      className="flex flex-col rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-muted)]/55 p-2.5"
                    >
                      <div className="mb-2.5 flex items-center justify-between px-1">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--v-text)]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: col.color }}
                            aria-hidden="true"
                          />
                          <span>{col.label}</span>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--v-text-muted)] tabular-nums">
                          {colItems.length}
                        </span>
                      </div>

                      <div className="flex flex-col gap-2">
                        {colItems.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-[var(--v-border-strong)] px-3 py-6 text-center text-[11px] text-[var(--v-text-muted)]">
                            Empty
                          </div>
                        ) : (
                          colItems.map((req) => (
                            <button
                              key={req.id}
                              type="button"
                              onClick={() => onSelectRequest(req)}
                              className="w-full rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left transition-colors hover:border-[#2563EB]/60 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--v-text-muted)]">
                                <span className="font-mono font-semibold text-[var(--v-text)]">
                                  {req.id}
                                </span>
                                <PriorityText priority={req.priority} />
                              </div>
                              <div className="mt-1 line-clamp-2 text-xs font-semibold text-[var(--v-text)]">
                                {req.title}
                              </div>
                              <div className="mt-1.5 flex items-center gap-1.5 truncate text-[11px] text-[var(--v-text-muted)]">
                                {(() => {
                                  const meta = getTrackMeta(req.category, orderedTracks);
                                  const TrackIcon = getTrackIcon(req.category, meta.label);
                                  return (
                                    <TrackIcon
                                      className="h-3 w-3 shrink-0"
                                      style={{ color: getTrackAccent(req.category, meta.label) }}
                                      aria-hidden="true"
                                    />
                                  );
                                })()}
                                <span className="truncate">
                                  {getTrackMeta(req.category, orderedTracks).shortLabel} · {req.environment}
                                </span>
                              </div>
                              {req.assigneeName && (
                                <div className="mt-1 truncate text-[11px] text-[var(--v-text-secondary)]">
                                  {req.assigneeName}
                                </div>
                              )}
                            </button>
                          ))
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="xl:col-span-8">
                {filteredRequests.length === 0 ? (
                  <EmptyState
                    imageSrc={VERITAS_ASSETS.svg.noRequests}
                    imageAlt="No matching intake requests"
                    title="No requests match your filters"
                    description="Try clearing the search query, switching tracks, or viewing all requests."
                  />
                ) : viewMode === 'table' ? (
                  <div className="v-card overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-xs">
                      <thead className="border-b border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-muted)]">
                        <tr>
                          <th className="px-4 py-2.5">ID</th>
                          <th className="px-4 py-2.5">Request</th>
                          <th className="px-4 py-2.5">Track</th>
                          <th className="px-4 py-2.5">Priority</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Assignee</th>
                          <th className="px-4 py-2.5 text-right">Release</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--v-border)]">
                        {filteredRequests.map((req) => (
                          <tr
                            key={req.id}
                            onClick={() => onSelectRequest(req)}
                            className="cursor-pointer transition-colors hover:bg-[var(--v-surface-muted)]/50"
                          >
                            <td className="v-row-py px-4 font-mono font-semibold text-[var(--v-text)] tabular-nums">
                              {req.id}
                            </td>
                            <td className="v-row-py px-4">
                              <div className="font-medium text-[var(--v-text)]">{req.title}</div>
                              <div className="text-[11px] text-[var(--v-text-muted)]">
                                {req.applicationName} · {req.submitterName}
                              </div>
                            </td>
                            <td className="v-row-py px-4 text-[var(--v-text-secondary)]">
                              {(() => {
                                const meta = getTrackMeta(req.category, orderedTracks);
                                const TrackIcon = getTrackIcon(req.category, meta.label);
                                return (
                                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                    <TrackIcon
                                      className="h-3.5 w-3.5 shrink-0"
                                      style={{ color: getTrackAccent(req.category, meta.label) }}
                                      aria-hidden="true"
                                    />
                                    <span>{meta.shortLabel}</span>
                                  </span>
                                );
                              })()}
                            </td>
                            <td className="v-row-py px-4">
                              <PriorityText priority={req.priority} />
                            </td>
                            <td className="v-row-py px-4">
                              <StatusIndicator status={req.status} compact />
                            </td>
                            <td className="v-row-py px-4 text-[var(--v-text-secondary)]">
                              {req.assigneeName || '—'}
                            </td>
                            <td className="v-row-py px-4 text-right font-mono text-[11px] text-[var(--v-text-muted)] tabular-nums">
                              {formatShortDate(req.targetReleaseDate)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="v-card divide-y divide-[var(--v-border)] overflow-hidden">
                    {filteredRequests.map((req) => {
                      const isQuickOpen = quickAssignId === req.id;
                      const canQuickAssign = ['submitted', 'under_review', 'assigned'].includes(
                        req.status,
                      );
                      return (
                        <div
                          key={req.id}
                          className="v-row-py px-5 transition-colors hover:bg-[var(--v-surface-muted)]/45"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div
                              className="min-w-0 flex-1 cursor-pointer"
                              onClick={() => onSelectRequest(req)}
                            >
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--v-text-muted)]">
                                {(() => {
                                  const meta = getTrackMeta(req.category, orderedTracks);
                                  const TrackIcon = getTrackIcon(req.category, meta.label);
                                  return (
                                    <span
                                      className="inline-flex h-5 w-5 items-center justify-center rounded bg-[var(--v-surface-muted)]"
                                      title={meta.label}
                                    >
                                      <TrackIcon
                                        className="h-3.5 w-3.5"
                                        style={{ color: getTrackAccent(req.category, meta.label) }}
                                        aria-hidden="true"
                                      />
                                    </span>
                                  );
                                })()}
                                <span className="font-mono font-semibold text-[var(--v-text)] tabular-nums">
                                  {req.id}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{getTrackMeta(req.category, orderedTracks).shortLabel}</span>
                                <span aria-hidden="true">·</span>
                                <PriorityText priority={req.priority} />
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{req.environment}</span>
                              </div>
                              <div className="mt-1 text-sm font-semibold text-[var(--v-text)]">
                                {req.title}
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--v-text-muted)]">
                                <StatusIndicator status={req.status} compact />
                                <span>
                                  {req.submitterName}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  Release {formatShortDate(req.targetReleaseDate)}
                                </span>
                                {req.assigneeName && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[var(--v-text-secondary)]">
                                      Assigned to {req.assigneeName}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {canQuickAssign && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    isQuickOpen ? setQuickAssignId(null) : openQuickAssign(req)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[var(--v-primary-soft)] px-3 py-1.5 text-xs font-medium text-[#2563EB] hover:opacity-90 whitespace-nowrap dark:border-[#1E40AF]/60 dark:text-[#60A5FA]"
                                >
                                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  {req.assigneeId ? 'Reassign' : 'Assign'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectRequest(req)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs font-medium text-[var(--v-text)] hover:bg-[var(--v-surface-muted)] whitespace-nowrap"
                              >
                                <span>Review</span>
                                <ArrowUpRight className="h-3.5 w-3.5 text-[var(--v-text-muted)]" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {isQuickOpen && (
                            <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 p-3">
                              <div className="min-w-[200px] flex-1">
                                <label className="block text-[11px] font-medium text-[var(--v-text-secondary)]">
                                  Assign Specialist
                                </label>
                                <select
                                  value={quickAssignee}
                                  onChange={(e) => setQuickAssignee(e.target.value)}
                                  className="mt-1 w-full rounded-md border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs text-[var(--v-text)] dark:bg-[var(--v-canvas)]"
                                >
                                  {specialists.map((sp) => (
                                    <option key={sp.id} value={sp.id}>
                                      {sp.name} ({sp.specialties.map((s) => getTrackMeta(s, orderedTracks).shortLabel).join(', ')})
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-[var(--v-text-secondary)]">
                                  Due Date
                                </label>
                                <input
                                  type="date"
                                  value={quickDueDate}
                                  onChange={(e) => setQuickDueDate(e.target.value)}
                                  className="mt-1 rounded-md border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--v-text)] dark:bg-[var(--v-canvas)]"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!quickAssignee) return;
                                    onQuickAssign(
                                      req.id,
                                      quickAssignee,
                                      quickDueDate,
                                      req.reviewerNotes || 'Approved during reviewer queue triage.',
                                    );
                                    setQuickAssignId(null);
                                  }}
                                  className="rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setQuickAssignId(null)}
                                  className="rounded-md border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <aside className="v-card v-card-pad self-start space-y-4 xl:col-span-4">
                <div className="border-b border-[var(--v-border)] pb-3">
                  <h2 className="font-display text-sm font-semibold text-[var(--v-text)]">
                    Specialist Capacity
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--v-text-muted)]">
                    Current workload derived from active assignments
                  </p>
                </div>

                {specialistLoad.length === 0 ? (
                  <p className="text-xs text-[var(--v-text-muted)]">
                    No active team members found.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {specialistLoad.map(({ user, activeCount, completedCount: done }) => (
                      <div key={user.id} className="space-y-1">
                        <CapacityBar
                          name={user.name}
                          role={user.title}
                          activeCount={activeCount}
                          completedCount={done}
                          maxActive={maxSpecialistLoad}
                        />
                        <div className="text-[11px] text-[var(--v-text-muted)]">
                          {user.specialties.length > 0
                            ? user.specialties
                                .map((s) => getTrackMeta(s, orderedTracks).shortLabel)
                                .join(' · ')
                            : 'General'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          )}

          {Object.keys(STATUS_META).length === 0 && null}
        </>
      )}
    </div>
  );
}
