import React, { useMemo, useState } from 'react';
import { ArrowUpRight, GitBranch, Search, ShieldCheck, UserCheck } from 'lucide-react';
import { getTrackMeta, resolveTracks } from '../../data/seedData';
import { IntakeQuestion, IntakeRequest, PortalUser, TestCategory, TestTrack } from '../../types/portal';
import { formatShortDate } from '../../utils/storage';
import { BranchingMap } from '../intake/BranchingMap';
import { PriorityText, StatusIndicator } from '../common/StatusIndicator';

export type ReviewerTab = 'queue' | 'branching';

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

  const triageCount = requests.filter((r) =>
    ['submitted', 'under_review'].includes(r.status),
  ).length;
  const changesCount = requests.filter((r) => r.status === 'changes_requested').length;
  const inFlightCount = requests.filter((r) =>
    ['assigned', 'in_progress'].includes(r.status),
  ).length;
  const completedCount = requests.filter((r) => r.status === 'completed').length;

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((req) => {
      if (queueTab === 'triage') {
        if (!['submitted', 'under_review', 'changes_requested'].includes(req.status)) {
          return false;
        }
      } else if (queueTab === 'assigned') {
        if (!['assigned', 'in_progress'].includes(req.status)) return false;
      }

      if (trackFilter !== 'all' && req.category !== trackFilter) return false;
      if (!q) return true;
      const hay = `${req.id} ${req.title} ${req.applicationName} ${req.submitterName} ${req.assigneeName || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [requests, queueTab, trackFilter, search]);

  const openQuickAssign = (req: IntakeRequest) => {
    const matched =
      specialists.find((s) => s.specialties.includes(req.category)) || specialists[0];
    setQuickAssignId(req.id);
    setQuickAssignee(req.assigneeId || matched?.id || '');
    setQuickDueDate(req.dueDate || req.targetReleaseDate || '2026-12-28');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            {currentTab === 'branching'
              ? 'Intake Question Branching Map'
              : 'Internal Testing Reviewer Queue'}
          </h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            {currentTab === 'branching'
              ? 'Inspect conditional rules and simulate how answers unlock follow-up questions for submitters.'
              : `Verify E2E and non-functional readiness, request missing details, and assign requests to team members (${currentUser.name}).`}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#1E293B] p-1">
          <button
            type="button"
            onClick={() => setCurrentTab('queue')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              currentTab === 'queue'
                ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Triage Queue
          </button>
          <button
            type="button"
            onClick={() => setCurrentTab('branching')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              currentTab === 'branching'
                ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Question Branching
          </button>
        </div>
      </div>

      {currentTab === 'branching' ? (
        <BranchingMap questions={questions} tracks={orderedTracks} />
      ) : (
        <>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Awaiting Review</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
            {triageCount}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Submitted or under review</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Clarifications Open</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#B45309] dark:text-[#FCD34D] tabular-nums">
            {changesCount}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Returned to submitter</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Assigned & Active</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {inFlightCount}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">In specialist execution</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Completed Audits</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#15803D] dark:text-[#86EFAC] tabular-nums">
            {completedCount}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Signed off & closed</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#1E293B] px-5 py-3.5">
            <div className="flex items-center gap-1 rounded-md bg-[#F1F5F9] dark:bg-[#1E293B] p-1">
              {(
                [
                  { id: 'triage', label: `Triage Queue (${triageCount + changesCount})` },
                  { id: 'assigned', label: `Assigned (${inFlightCount})` },
                  { id: 'all', label: `All (${requests.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQueueTab(tab.id)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    queueTab === tab.id
                      ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value as 'all' | TestCategory)}
                aria-label="Filter queue by track"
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
                  placeholder="Search queue..."
                  className="w-44 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] py-1.5 pl-8 pr-2.5 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
              No tickets in this queue match your filters.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {filteredRequests.map((req) => {
                const isQuickOpen = quickAssignId === req.id;
                const canQuickAssign = ['submitted', 'under_review', 'assigned'].includes(
                  req.status,
                );
                return (
                  <div key={req.id} className="px-5 py-4 transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div
                        className="min-w-0 flex-1 cursor-pointer"
                        onClick={() => onSelectRequest(req)}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                          <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                            {req.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{getTrackMeta(req.category, orderedTracks).shortLabel}</span>
                          <span aria-hidden="true">·</span>
                          <PriorityText priority={req.priority} />
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{req.environment}</span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          {req.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#64748B] dark:text-[#94A3B8]">
                          <StatusIndicator status={req.status} />
                          <span>
                            Submitter: <strong className="font-medium text-[#334155] dark:text-[#CBD5E1]">{req.submitterName}</strong>
                          </span>
                          <span className="font-mono tabular-nums">
                            Release: {formatShortDate(req.targetReleaseDate)}
                          </span>
                          {req.assigneeName && (
                            <span>
                              Assignee: <strong className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{req.assigneeName}</strong>
                            </span>
                          )}
                        </div>
                        {(req.coordinationStatus || req.nextStep) && req.status !== 'completed' && (
                          <div className="mt-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                            <span
                              className={
                                req.coordinationStatus === 'Environment Blocked'
                                  ? 'font-medium text-[#B91C1C] dark:text-[#FCA5A5]'
                                  : req.coordinationStatus === 'Waiting on Team'
                                    ? 'font-medium text-[#B45309] dark:text-[#FCD34D]'
                                    : req.coordinationStatus === 'Ready for Sign-Off'
                                      ? 'font-medium text-[#15803D] dark:text-[#86EFAC]'
                                      : 'font-medium text-[#1D4ED8] dark:text-[#60A5FA]'
                              }
                            >
                              {req.coordinationStatus || 'On Track'}
                            </span>
                            {req.nextStep && <span> · {req.nextStep}</span>}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canQuickAssign && (
                          <button
                            type="button"
                            onClick={() =>
                              isQuickOpen ? setQuickAssignId(null) : openQuickAssign(req)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-[#EFF6FF] dark:bg-[#172554]/55 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:bg-[#DBEAFE] dark:hover:bg-[#1E3A8A]/70 whitespace-nowrap"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            {req.assigneeId ? 'Reassign' : 'Quick Assign'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectRequest(req)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80 whitespace-nowrap"
                        >
                          <span>Review Details</span>
                          <ArrowUpRight className="h-3.5 w-3.5 text-[#64748B] dark:text-[#94A3B8]" />
                        </button>
                      </div>
                    </div>

                    {isQuickOpen && (
                      <div className="mt-3 flex flex-wrap items-end gap-3 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-3">
                        <div className="min-w-[220px] flex-1">
                          <label className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                            Assign Specialist
                          </label>
                          <select
                            value={quickAssignee}
                            onChange={(e) => setQuickAssignee(e.target.value)}
                            className="mt-1 w-full rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                          >
                            {specialists.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.name} ({sp.specialties.map((s) => getTrackMeta(s, orderedTracks).shortLabel).join(', ')})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                            Due Date
                          </label>
                          <input
                            type="date"
                            value={quickDueDate}
                            onChange={(e) => setQuickDueDate(e.target.value)}
                            className="mt-1 rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9]"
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
                            className="rounded bg-[#1D4ED8] dark:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8]"
                          >
                            Confirm Assign
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickAssignId(null)}
                            className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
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

        <aside className="xl:col-span-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] self-start">
          <div className="border-b border-[#E2E8F0] dark:border-[#1E293B] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Specialist Capacity & Specialties
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Active workload per testing team member
            </p>
          </div>
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {specialistLoad.map(({ user, activeCount, completedCount: done }) => (
              <div key={user.id} className="px-5 py-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="font-medium text-sm text-[#0F172A] dark:text-[#F1F5F9]">{user.name}</div>
                  <div className="font-mono text-xs text-[#334155] dark:text-[#CBD5E1] tabular-nums">
                    {activeCount} active · {done} done
                  </div>
                </div>
                <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">{user.title}</div>
                <div className="mt-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                  Tracks:{' '}
                  {user.specialties.length > 0
                    ? user.specialties.map((s) => getTrackMeta(s, orderedTracks).shortLabel).join(' · ')
                    : 'General'}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
        </>
      )}
    </div>
  );
}
