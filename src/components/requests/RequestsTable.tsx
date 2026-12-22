import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Plus, Search } from 'lucide-react';
import { getTrackMeta, resolveTracks } from '../../data/seedData';
import {
  IntakeRequest,
  PortalUser,
  RequestStatus,
  TestCategory,
  TestTrack,
  UserRole,
} from '../../types/portal';
import { formatShortDate } from '../../utils/storage';
import { PriorityText, StatusIndicator } from '../common/StatusIndicator';

interface RequestsTableProps {
  requests: IntakeRequest[];
  tracks?: TestTrack[];
  currentRole: UserRole;
  currentUser: PortalUser;
  onSelectRequest: (req: IntakeRequest) => void;
  onCreateNew?: () => void;
}

type FilterTab = 'all' | 'action_needed' | 'active' | 'completed';

export function RequestsTable({
  requests,
  tracks,
  currentRole,
  currentUser,
  onSelectRequest,
  onCreateNew,
}: RequestsTableProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TestCategory>('all');
  const [tab, setTab] = useState<FilterTab>(
    currentRole === 'reviewer' || currentRole === 'team_member' ? 'action_needed' : 'all',
  );
  const [onlyMine, setOnlyMine] = useState<boolean>(
    currentRole === 'submitter' || currentRole === 'team_member',
  );

  const roleScopedBase = useMemo(() => {
    if (!onlyMine) return requests;
    if (currentRole === 'submitter') {
      return requests.filter((r) => r.submitterId === currentUser.id);
    }
    if (currentRole === 'team_member') {
      return requests.filter((r) => r.assigneeId === currentUser.id);
    }
    return requests;
  }, [requests, onlyMine, currentRole, currentUser.id]);

  const kpis = useMemo(() => {
    const total = roleScopedBase.length;
    const pendingTriage = roleScopedBase.filter(
      (r) => r.status === 'submitted' || r.status === 'under_review',
    ).length;
    const inExecution = roleScopedBase.filter(
      (r) => r.status === 'assigned' || r.status === 'in_progress',
    ).length;
    const completed = roleScopedBase.filter((r) => r.status === 'completed').length;
    const changesRequested = roleScopedBase.filter(
      (r) => r.status === 'changes_requested',
    ).length;

    if (currentRole === 'submitter') {
      return [
        { label: 'Total Requests', value: total, detail: 'Submitted engagements' },
        { label: 'Awaiting Triage', value: pendingTriage, detail: 'In review queue' },
        { label: 'Action Required', value: changesRequested, detail: 'Needs clarification' },
        { label: 'Completed Audits', value: completed, detail: 'Reports published' },
      ];
    }
    if (currentRole === 'reviewer') {
      return [
        { label: 'Triage Queue', value: pendingTriage, detail: 'Submitted or under review' },
        { label: 'Changes Pending', value: changesRequested, detail: 'Awaiting submitter update' },
        { label: 'Assigned & Active', value: inExecution, detail: 'With engineering team' },
        { label: 'Completed', value: completed, detail: 'Signed off' },
      ];
    }
    if (currentRole === 'team_member') {
      return [
        { label: 'Assigned Queue', value: total, detail: onlyMine ? 'My engagements' : 'All team work' },
        { label: 'Ready to Start', value: roleScopedBase.filter((r) => r.status === 'assigned').length, detail: 'Newly assigned' },
        { label: 'In Progress', value: roleScopedBase.filter((r) => r.status === 'in_progress').length, detail: 'Active testing' },
        { label: 'Completed', value: completed, detail: 'Reports delivered' },
      ];
    }
    return [
      { label: 'Total Intake', value: total, detail: 'All testing tracks' },
      { label: 'Triage Queue', value: pendingTriage, detail: 'Pending review' },
      { label: 'Active Audits', value: inExecution, detail: 'Assigned or running' },
      { label: 'Completed', value: completed, detail: 'Final reports issued' },
    ];
  }, [roleScopedBase, currentRole, onlyMine]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roleScopedBase.filter((req) => {
      if (categoryFilter !== 'all' && req.category !== categoryFilter) {
        return false;
      }

      if (tab === 'action_needed') {
        if (currentRole === 'reviewer') {
          if (!['submitted', 'under_review'].includes(req.status)) return false;
        } else if (currentRole === 'team_member') {
          if (!['assigned', 'in_progress'].includes(req.status)) return false;
        } else if (currentRole === 'submitter') {
          if (req.status !== 'changes_requested') return false;
        } else {
          if (!['submitted', 'under_review', 'changes_requested'].includes(req.status)) return false;
        }
      } else if (tab === 'active') {
        if (!['submitted', 'under_review', 'assigned', 'in_progress'].includes(req.status)) {
          return false;
        }
      } else if (tab === 'completed') {
        if (!['completed', 'rejected'].includes(req.status)) return false;
      }

      if (q) {
        const hay = `${req.id} ${req.title} ${req.applicationName} ${req.businessUnit} ${req.submitterName} ${req.assigneeName || ''} ${req.environment}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roleScopedBase, categoryFilter, tab, search, currentRole]);

  const actionTabLabel =
    currentRole === 'reviewer'
      ? 'Needs Review'
      : currentRole === 'team_member'
        ? 'Active Queue'
        : currentRole === 'submitter'
          ? 'Changes Requested'
          : 'Needs Triage';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4"
          >
            <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">{kpi.label}</div>
            <div className="mt-1.5 font-display text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
              {kpi.value}
            </div>
            <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">{kpi.detail}</div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-[#1E293B] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-md bg-[#F1F5F9] dark:bg-[#1E293B] p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'action_needed', label: actionTabLabel },
                  { id: 'active', label: 'In Flight' },
                  { id: 'completed', label: 'Closed' },
                ] as { id: FilterTab; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    tab === item.id
                      ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {(currentRole === 'submitter' || currentRole === 'team_member') && (
              <div className="flex items-center gap-1 rounded-md bg-[#F1F5F9] dark:bg-[#1E293B] p-1">
                <button
                  type="button"
                  onClick={() => setOnlyMine(true)}
                  className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    onlyMine
                      ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {currentRole === 'submitter' ? 'My Requests' : 'Assigned to Me'}
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyMine(false)}
                  className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    !onlyMine
                      ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  All Portal
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | TestCategory)}
              aria-label="Filter by testing track"
              className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
            >
              <option value="all">All Testing Tracks</option>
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
                placeholder="Search ID, service, assignee..."
                className="w-56 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] py-1.5 pl-8 pr-3 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              No matching non-functional testing requests
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Adjust your status filter, testing track, or search query to view engagements.
            </p>
            {onCreateNew && (
              <button
                type="button"
                onClick={onCreateNew}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8]"
              >
                <Plus className="h-3.5 w-3.5" />
                Submit New Intake Request
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2.5 pl-5 pr-3">Request ID</th>
                  <th className="px-3 py-2.5">Engagement & Service</th>
                  <th className="px-3 py-2.5">Testing Track</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Submitter / Assignee</th>
                  <th className="px-3 py-2.5 text-right">Target Release</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] text-sm">
                {filteredRequests.map((req) => {
                  const actionHint = getRowActionLabel(req.status, currentRole);
                  return (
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
                          <span>{req.applicationName}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{req.businessUnit}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono">{req.environment}</span>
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
                        <div className="text-[#0F172A] dark:text-[#F1F5F9]">{req.submitterName}</div>
                        <div className="mt-0.5 text-[#64748B] dark:text-[#94A3B8]">
                          {req.assigneeName ? `Assigned: ${req.assigneeName}` : 'Unassigned'}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                        {formatShortDate(req.targetReleaseDate)}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRequest(req);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:border-[#94A3B8] dark:hover:border-[#64748B] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                        >
                          <span>{actionHint}</span>
                          <ArrowUpRight className="h-3 w-3 text-[#64748B] dark:text-[#94A3B8]" />
                        </button>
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
  );
}

function getRowActionLabel(status: RequestStatus, role: UserRole): string {
  if (role === 'reviewer' && (status === 'submitted' || status === 'under_review')) {
    return 'Review & Assign';
  }
  if (role === 'team_member' && (status === 'assigned' || status === 'in_progress')) {
    return 'Log Execution';
  }
  if (role === 'submitter' && status === 'changes_requested') {
    return 'Update & Resubmit';
  }
  return 'Inspect';
}
