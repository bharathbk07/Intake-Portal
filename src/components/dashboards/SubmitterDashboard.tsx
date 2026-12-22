import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Lock,
  Plus,
  Search,
} from 'lucide-react';
import { getTrackMeta, resolveTracks } from '../../data/seedData';
import {
  IntakeRequest,
  PortalSettings,
  PortalUser,
  TestCategory,
  TestTrack,
} from '../../types/portal';
import { formatShortDate } from '../../utils/storage';
import { PriorityText, StatusIndicator } from '../common/StatusIndicator';

interface SubmitterDashboardProps {
  requests: IntakeRequest[];
  tracks?: TestTrack[];
  settings: PortalSettings;
  currentUser: PortalUser;
  onStartNewRequest: (initialCategory?: TestCategory) => void;
  onSelectRequest: (req: IntakeRequest) => void;
  onEditResubmit: (req: IntakeRequest) => void;
}

export function SubmitterDashboard({
  requests,
  tracks,
  settings,
  currentUser,
  onStartNewRequest,
  onSelectRequest,
  onEditResubmit,
}: SubmitterDashboardProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const [viewScope, setViewScope] = useState<'mine' | 'all'>('mine');
  const [search, setSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState<'all' | TestCategory>('all');

  const scopedRequests = useMemo(() => {
    const base =
      viewScope === 'mine'
        ? requests.filter((r) => r.submitterId === currentUser.id)
        : requests;

    const q = search.trim().toLowerCase();
    return base.filter((req) => {
      if (trackFilter !== 'all' && req.category !== trackFilter) return false;
      if (!q) return true;
      const hay = `${req.id} ${req.title} ${req.applicationName} ${req.environment}`.toLowerCase();
      return hay.includes(q);
    });
  }, [requests, viewScope, currentUser.id, search, trackFilter]);

  const activeRequests = useMemo(
    () =>
      scopedRequests.filter((r) =>
        ['submitted', 'under_review', 'changes_requested', 'assigned', 'in_progress'].includes(
          r.status,
        ),
      ),
    [scopedRequests],
  );

  const pastRequests = useMemo(
    () =>
      scopedRequests.filter((r) => ['completed', 'rejected'].includes(r.status)),
    [scopedRequests],
  );

  const myChangesNeeded = useMemo(
    () =>
      requests.filter(
        (r) => r.submitterId === currentUser.id && r.status === 'changes_requested',
      ),
    [requests, currentUser.id],
  );

  const enabledTracks = orderedTracks.filter(
    (track) => track.enabled && settings.enabledCategories[track.id] !== false,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            My Intake Requests
          </h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            Submit End-to-End and non-functional testing requests and track reviewer triage and team progress for{' '}
            <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{currentUser.name}</span>.
          </p>
        </div>

        <button
          type="button"
          disabled={!settings.submissionsOpen || enabledTracks.length === 0}
          onClick={() => onStartNewRequest()}
          className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-[#94A3B8] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          New Intake Request
        </button>
      </div>

      {!settings.submissionsOpen && (
        <div className="rounded-lg border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 p-4 text-sm text-[#92400E] dark:text-[#FDE68A]">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] dark:text-[#FCD34D]" />
            <div>
              <div className="font-semibold text-[#78350F] dark:text-[#FDE68A]">Submissions Temporarily Paused</div>
              <p className="mt-0.5 text-xs leading-relaxed">{settings.pausedMessage}</p>
            </div>
          </div>
        </div>
      )}

      {myChangesNeeded.length > 0 && (
        <div className="rounded-lg border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] dark:text-[#FCD34D]" />
              <div>
                <div className="text-sm font-semibold text-[#78350F] dark:text-[#FDE68A]">
                  {myChangesNeeded.length}{' '}
                  {myChangesNeeded.length === 1 ? 'request requires' : 'requests require'}{' '}
                  your clarification
                </div>
                <p className="mt-0.5 text-xs text-[#92400E] dark:text-[#FDE68A]">
                  {myChangesNeeded[0].id} · {myChangesNeeded[0].title} —{' '}
                  {myChangesNeeded[0].reviewerNotes}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onEditResubmit(myChangesNeeded[0])}
              className="rounded-md bg-[#B45309] dark:bg-[#D97706] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#92400E] dark:hover:bg-[#B45309] whitespace-nowrap"
            >
              Update & Resubmit
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Active Requests</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {activeRequests.length}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">In review or execution</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Action Needed</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#B45309] dark:text-[#FCD34D] tabular-nums">
            {myChangesNeeded.length}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Changes requested</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Past / Closed</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#15803D] dark:text-[#86EFAC] tabular-nums">
            {pastRequests.length}
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Completed audit reports</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Standard Triage SLA</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {settings.triageSlaHours}h
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
            Lead time: {settings.standardLeadTimeDays} business days
          </div>
        </div>
      </div>

      <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Launch a Non-Functional Audit Track
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Select a testing discipline to open the admin-configured intake questionnaire.
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {orderedTracks.map((track) => {
            const cat = track.id;
            const isEnabled = track.enabled && settings.enabledCategories[cat] !== false;
            const enabled = isEnabled && settings.submissionsOpen;
            return (
              <button
                key={cat}
                type="button"
                disabled={!enabled}
                onClick={() => onStartNewRequest(cat)}
                className="flex flex-col justify-between rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-4 text-left transition-colors hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:bg-white dark:hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{track.shortLabel}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#64748B] dark:text-[#94A3B8]" />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                    {track.description}
                  </p>
                </div>
                <div className="mt-3 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                  {isEnabled
                    ? settings.submissionsOpen
                      ? 'Start Request'
                      : 'Paused'
                    : 'Disabled by Admin'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-md bg-[#E2E8F0]/60 dark:bg-[#334155]/60 p-1">
          <button
            type="button"
            onClick={() => setViewScope('mine')}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewScope === 'mine'
                ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
            }`}
          >
            My Submissions
          </button>
          <button
            type="button"
            onClick={() => setViewScope('all')}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewScope === 'all'
                ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
            }`}
          >
            All Organization Requests
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value as 'all' | TestCategory)}
            aria-label="Filter by track"
            className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
          >
            <option value="all">All Tracks</option>
            {orderedTracks.map((track) => (
              <option key={track.id} value={track.id}>
                {track.label}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8] dark:text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter requests..."
              className="w-52 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] py-1.5 pl-8 pr-3 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
            />
          </div>
        </div>
      </div>

      <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Active Requests ({activeRequests.length})
          </h2>
          <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">Submitted, Under Review, Assigned & In Progress</span>
        </div>
        {activeRequests.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No active requests match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2.5 pl-5 pr-3">ID</th>
                  <th className="px-3 py-2.5">Engagement & Environment</th>
                  <th className="px-3 py-2.5">Track</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Assigned Specialist</th>
                  <th className="px-3 py-2.5 text-right">Target Release</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] text-sm">
                {activeRequests.map((req) => (
                  <tr
                    key={req.id}
                    onClick={() => onSelectRequest(req)}
                    className="cursor-pointer transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                  >
                    <td className="py-3 pl-5 pr-3 font-mono text-xs font-medium text-[#334155] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                      {req.id}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{req.title}</div>
                      <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {req.applicationName} · <span className="font-mono">{req.environment}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">
                      {getTrackMeta(req.category, orderedTracks).shortLabel}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <PriorityText priority={req.priority} />
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <StatusIndicator status={req.status} />
                    </td>
                    <td className="px-3 py-3 text-xs text-[#475569] dark:text-[#94A3B8]">
                      <div>{req.assigneeName || 'Pending Reviewer Assignment'}</div>
                      {req.coordinationStatus && (
                        <div
                          className={`mt-0.5 text-[11px] font-medium ${
                            req.coordinationStatus === 'Environment Blocked'
                              ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                              : req.coordinationStatus === 'Waiting on Team'
                                ? 'text-[#B45309] dark:text-[#FCD34D]'
                                : req.coordinationStatus === 'Ready for Sign-Off'
                                  ? 'text-[#15803D] dark:text-[#86EFAC]'
                                  : 'text-[#1D4ED8] dark:text-[#60A5FA]'
                          }`}
                        >
                          {req.coordinationStatus}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                      {formatShortDate(req.targetReleaseDate)}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      {req.status === 'changes_requested' && req.submitterId === currentUser.id ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditResubmit(req);
                          }}
                          className="rounded border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 px-2.5 py-1 text-xs font-medium text-[#B45309] dark:text-[#FCD34D] hover:bg-[#FEF3C7] dark:hover:bg-[#78350F]/60"
                        >
                          Edit & Resubmit
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRequest(req);
                          }}
                          className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                        >
                          Inspect
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Past & Completed Audits ({pastRequests.length})
          </h2>
          <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">Signed-off reports and closed requests</span>
        </div>
        {pastRequests.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No completed or closed requests yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2.5 pl-5 pr-3">ID</th>
                  <th className="px-3 py-2.5">Engagement & Service</th>
                  <th className="px-3 py-2.5">Track</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Audit Verdict</th>
                  <th className="px-3 py-2.5 text-right">Completed</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] text-sm">
                {pastRequests.map((req) => (
                  <tr
                    key={req.id}
                    onClick={() => onSelectRequest(req)}
                    className="cursor-pointer transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                  >
                    <td className="py-3 pl-5 pr-3 font-mono text-xs font-medium text-[#334155] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                      {req.id}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{req.title}</div>
                      <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">{req.applicationName}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">
                      {getTrackMeta(req.category, orderedTracks).shortLabel}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <StatusIndicator status={req.status} />
                    </td>
                    <td className="px-3 py-3 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                      {req.executionReport?.verdict || '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                      {formatShortDate(req.updatedAt)}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectRequest(req);
                        }}
                        className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                      >
                        View Report
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
