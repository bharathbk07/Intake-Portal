import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Gauge,
  GitBranch,
  Layers,
  MessageSquarePlus,
  Play,
  Server,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { getTrackMeta, resolveTracks } from '../../data/seedData';
import {
  CoordinationStatus,
  ExecutionFindingCounts,
  ExecutionReport,
  IntakeQuestion,
  IntakeRequest,
  PortalUser,
  TestTrack,
  UserRole,
} from '../../types/portal';
import { computeRequestBranchTrace } from '../../utils/branching';
import { formatDateTime, formatShortDate } from '../../utils/storage';
import { BranchingMap } from '../intake/BranchingMap';
import { RequestKnowledgeBasePanel } from './RequestKnowledgeBasePanel';
import { RequestIntelligencePanel } from '../intelligence/RequestIntelligencePanel';
import { PriorityText, StatusIndicator } from '../common/StatusIndicator';
import { getTrackVisual } from '../ui/veritasAssets';
import { VeritasAssetImage } from '../ui/VeritasPrimitives';
import { getTrackAccent, getTrackIcon, SeverityBreakdownBar } from '../ui/VisualHelpers';

interface RequestDetailDrawerProps {
  request: IntakeRequest;
  questions: IntakeQuestion[];
  tracks?: TestTrack[];
  users: PortalUser[];
  currentRole: UserRole;
  currentUser: PortalUser;
  onClose: () => void;
  onEditResubmit: (request: IntakeRequest) => void;
  onStartReview: (requestId: string) => void;
  onAssignRequest: (
    requestId: string,
    assigneeId: string,
    dueDate: string,
    notes: string,
  ) => void;
  onRequestChanges: (requestId: string, notes: string) => void;
  onRejectRequest: (requestId: string, notes: string) => void;
  onStartExecution: (requestId: string) => void;
  onUpdateCoordination: (
    requestId: string,
    coordinationStatus: CoordinationStatus,
    nextStep: string,
    note: string,
  ) => void;
  onSaveExecutionReport: (
    requestId: string,
    report: Omit<ExecutionReport, 'updatedAt' | 'updatedBy'>,
    complete: boolean,
  ) => void;
}

export function RequestDetailDrawer({
  request,
  questions,
  tracks,
  users,
  currentRole,
  currentUser,
  onClose,
  onEditResubmit,
  onStartReview,
  onAssignRequest,
  onRequestChanges,
  onRejectRequest,
  onStartExecution,
  onUpdateCoordination,
  onSaveExecutionReport,
}: RequestDetailDrawerProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const teamMembers = useMemo(
    () => users.filter((u) => u.role === 'team_member' && u.active),
    [users],
  );

  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>(
    request.assigneeId ||
      teamMembers.find((m) => m.specialties.includes(request.category))?.id ||
      teamMembers[0]?.id ||
      '',
  );
  const [dueDate, setDueDate] = useState<string>(
    request.dueDate || request.targetReleaseDate || '2026-12-28',
  );
  const [reviewNotes, setReviewNotes] = useState<string>(request.reviewerNotes || '');
  const [reviewError, setReviewError] = useState<string>('');

  const [coordStatus, setCoordStatus] = useState<CoordinationStatus>(
    request.coordinationStatus ?? 'On Track',
  );
  const [nextStepText, setNextStepText] = useState<string>(request.nextStep ?? '');
  const [coordNote, setCoordNote] = useState<string>('');
  const [coordSaved, setCoordSaved] = useState<boolean>(false);

  const [verdict, setVerdict] = useState<ExecutionReport['verdict']>(
    request.executionReport?.verdict ?? 'Pass',
  );
  const [observedMetrics, setObservedMetrics] = useState<string>(
    request.executionReport?.observedMetrics ?? '',
  );
  const [summary, setSummary] = useState<string>(request.executionReport?.summary ?? '');
  const [recommendations, setRecommendations] = useState<string>(
    request.executionReport?.recommendations ?? '',
  );
  const [findings, setFindings] = useState<ExecutionFindingCounts>(
    request.executionReport?.findings ?? { critical: 0, high: 0, medium: 0, low: 0 },
  );
  const [executionError, setExecutionError] = useState<string>('');
  const [responseView, setResponseView] = useState<'responses' | 'branching'>('responses');

  const canInspectBranching = currentRole === 'reviewer' || currentRole === 'admin';
  const canCoordinate =
    (currentRole === 'team_member' || currentRole === 'reviewer' || currentRole === 'admin') &&
    ['assigned', 'in_progress'].includes(request.status);

  React.useEffect(() => {
    setCoordStatus(request.coordinationStatus ?? 'On Track');
    setNextStepText(request.nextStep ?? '');
    setCoordNote('');
    setCoordSaved(false);
  }, [request.id, request.coordinationStatus, request.nextStep]);

  const handleSaveCoordination = () => {
    onUpdateCoordination(request.id, coordStatus, nextStepText.trim(), coordNote.trim());
    setCoordNote('');
    setCoordSaved(true);
    window.setTimeout(() => setCoordSaved(false), 2500);
  };

  const branchTrace = useMemo(
    () => computeRequestBranchTrace(request, questions),
    [request, questions],
  );

  const traceSummary = useMemo(() => {
    let shown = 0;
    let skipped = 0;
    let hidden = 0;
    for (const item of branchTrace) {
      if (item.status === 'shown') shown += 1;
      else if (item.status === 'skipped') skipped += 1;
      else hidden += 1;
    }
    return { shown, skipped, hidden };
  }, [branchTrace]);

  const answeredEntries = useMemo(() => {
    const mapById = new Map<string, IntakeQuestion>();
    for (const q of questions) {
      mapById.set(q.id, q);
    }

    const orderedIds = [
      ...questions
        .filter((q) => q.id in request.answers)
        .sort((a, b) => a.order - b.order)
        .map((q) => q.id),
      ...Object.keys(request.answers).filter((id) => !mapById.has(id)),
    ];

    return orderedIds.map((id) => {
      const q = mapById.get(id);
      const val = request.answers[id];
      return {
        id,
        label: q?.label ?? id,
        value: val,
        category: q?.categoryScope ?? 'all',
        section: q?.section ?? '',
      };
    });
  }, [questions, request.answers]);

  const groupedResponseSections = useMemo(() => {
    const context: typeof answeredEntries = [];
    const trackSpecific: typeof answeredEntries = [];
    const envReadiness: typeof answeredEntries = [];
    for (const entry of answeredEntries) {
      const hay = `${entry.id} ${entry.label} ${entry.section}`.toLowerCase();
      if (
        hay.includes('env') ||
        hay.includes('readiness') ||
        hay.includes('data') ||
        hay.includes('monitor') ||
        hay.includes('observab') ||
        hay.includes('telemetry') ||
        hay.includes('access') ||
        hay.includes('credential') ||
        hay.includes('sign-off') ||
        hay.includes('signoff')
      ) {
        envReadiness.push(entry);
      } else if (entry.category !== 'all') {
        trackSpecific.push(entry);
      } else {
        context.push(entry);
      }
    }
    return [
      { id: 'context', title: 'System Context & Scope', icon: Layers, items: context },
      {
        id: 'track',
        title: `${getTrackMeta(request.category, orderedTracks).shortLabel} Requirements`,
        icon: Gauge,
        items: trackSpecific,
      },
      { id: 'env', title: 'Environment, Data & Readiness', icon: Server, items: envReadiness },
    ].filter((group) => group.items.length > 0);
  }, [answeredEntries, orderedTracks, request.category]);

  const extractedHighlights = useMemo(() => {
    const metricMatcher =
      /(tps|rps|concurrent|peak\s+user|p95|p99|latency|response\s+time|rto|rpo|throughput|availability|sla|slo|target\s+date)/i;
    return answeredEntries
      .filter((entry) => {
        if (typeof entry.value === 'boolean') return false;
        const formatted = Array.isArray(entry.value)
          ? entry.value.join(', ')
          : String(entry.value ?? '').trim();
        return Boolean(formatted) && formatted.length <= 48 && metricMatcher.test(entry.label);
      })
      .slice(0, 4)
      .map((entry) => ({
        id: entry.id,
        label: entry.label.length > 36 ? `${entry.label.slice(0, 35)}…` : entry.label,
        value: Array.isArray(entry.value) ? entry.value.join(' · ') : String(entry.value),
      }));
  }, [answeredEntries]);

  const trackMeta = useMemo(
    () => getTrackMeta(request.category, orderedTracks),
    [request.category, orderedTracks],
  );
  const TrackIcon = getTrackIcon(request.category, trackMeta.label);
  const trackAccent = getTrackAccent(request.category, trackMeta.label);

  const canReview =
    (currentRole === 'reviewer' || currentRole === 'admin') &&
    ['submitted', 'under_review', 'changes_requested', 'assigned'].includes(request.status);

  const canExecute =
    (currentRole === 'team_member' || currentRole === 'admin') &&
    ['assigned', 'in_progress', 'completed'].includes(request.status);

  const handleAssign = () => {
    if (!selectedAssigneeId) {
      setReviewError('Select a team member to assign.');
      return;
    }
    if (!dueDate) {
      setReviewError('Specify a target execution due date.');
      return;
    }
    setReviewError('');
    onAssignRequest(request.id, selectedAssigneeId, dueDate, reviewNotes.trim());
  };

  const handleChanges = () => {
    if (!reviewNotes.trim()) {
      setReviewError('Provide clear review feedback explaining required changes.');
      return;
    }
    setReviewError('');
    onRequestChanges(request.id, reviewNotes.trim());
  };

  const handleReject = () => {
    if (!reviewNotes.trim()) {
      setReviewError('Provide a rejection rationale in Review Notes.');
      return;
    }
    setReviewError('');
    onRejectRequest(request.id, reviewNotes.trim());
  };

  const handleExecutionSubmit = (complete: boolean) => {
    if (complete && (!summary.trim() || !observedMetrics.trim())) {
      setExecutionError(
        'Observed telemetry metrics and an executive audit summary are required to complete.',
      );
      return;
    }
    setExecutionError('');
    onSaveExecutionReport(
      request.id,
      {
        verdict,
        observedMetrics: observedMetrics.trim(),
        summary: summary.trim(),
        recommendations: recommendations.trim(),
        findings,
      },
      complete,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/40 dark:bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label={`Request ${request.id} details`}
    >
      <div className="flex h-full w-full max-w-3xl flex-col border-l border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-6 py-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="hidden h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F4F7FC] sm:block dark:border-[#1E293B] dark:bg-[#111C33]">
              <VeritasAssetImage
                src={getTrackVisual(request.category, trackMeta.label)}
                alt={trackMeta.label}
                className="h-full w-full object-cover dark:opacity-90"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                  {request.id}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <TrackIcon className="h-3.5 w-3.5 shrink-0" style={{ color: trackAccent }} aria-hidden="true" />
                  <span>{trackMeta.label}</span>
                </span>
                <span aria-hidden="true">·</span>
                <PriorityText priority={request.priority} />
              </div>
              <h2 className="mt-1 text-lg font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{request.title}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                <StatusIndicator status={request.status} />
                <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Submitted by <strong className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{request.submitterName}</strong>
                  {request.assigneeName && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      Assigned to <strong className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{request.assigneeName}</strong>
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail drawer"
            className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-1.5 text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* 4-Stage End-to-End Request Lifecycle */}
          <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-4 py-3.5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(() => {
                const s = request.status;
                const stageIndex =
                  s === 'completed'
                    ? 3
                    : s === 'assigned' || s === 'in_progress'
                      ? 2
                      : s === 'under_review' || s === 'changes_requested'
                        ? 1
                        : 0;
                const stages = [
                  { label: 'Submitted', sub: request.submitterName },
                  {
                    label: s === 'changes_requested' ? 'Changes Needed' : 'Reviewer Triage',
                    sub: request.reviewerName || 'Pending review',
                  },
                  {
                    label: 'Team Coordinating',
                    sub: request.assigneeName
                      ? request.coordinationStatus
                        ? `${request.assigneeName} · ${request.coordinationStatus}`
                        : request.assigneeName
                      : 'Unassigned',
                  },
                  {
                    label: s === 'rejected' ? 'Rejected' : 'Completed',
                    sub: request.executionReport?.verdict || (s === 'rejected' ? 'Closed' : 'Sign-off pending'),
                  },
                ];
                return stages.map((st, idx) => {
                  const done = s === 'completed' || idx < stageIndex;
                  const active = s !== 'completed' && idx === stageIndex;
                  return (
                    <div key={st.label} className="min-w-0">
                      <div
                        className={`h-1 rounded-full ${
                          done
                            ? 'bg-[#15803D] dark:bg-[#16A34A]'
                            : active
                              ? s === 'rejected'
                                ? 'bg-[#B91C1C] dark:bg-[#DC2626]'
                                : s === 'changes_requested'
                                  ? 'bg-[#B45309] dark:bg-[#D97706]'
                                  : 'bg-[#1D4ED8] dark:bg-[#2563EB]'
                              : 'bg-[#E2E8F0] dark:bg-[#334155]'
                        }`}
                      />
                      <div className="mt-2 truncate text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                        {st.label}
                      </div>
                      <div className="truncate text-[11px] text-[#64748B] dark:text-[#94A3B8]">{st.sub}</div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {currentRole === 'submitter' && request.status === 'changes_requested' && (
            <div className="rounded-lg border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] dark:text-[#FCD34D]" />
                  <div>
                    <div className="text-sm font-semibold text-[#78350F] dark:text-[#FDE68A]">
                      Clarifications Requested by {request.reviewerName || 'Reviewer'}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#92400E] dark:text-[#FDE68A]">
                      {request.reviewerNotes}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onEditResubmit(request)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#B45309] dark:bg-[#D97706] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#92400E] dark:hover:bg-[#B45309] whitespace-nowrap"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit & Resubmit
                </button>
              </div>
            </div>
          )}

          {!canCoordinate && (request.coordinationStatus || request.nextStep) && (
            <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Current Coordination:</span>
                <span
                  className={
                    request.coordinationStatus === 'Environment Blocked'
                      ? 'font-medium text-[#B91C1C] dark:text-[#FCA5A5]'
                      : request.coordinationStatus === 'Waiting on Team'
                        ? 'font-medium text-[#B45309] dark:text-[#FCD34D]'
                        : request.coordinationStatus === 'Ready for Sign-Off'
                          ? 'font-medium text-[#15803D] dark:text-[#86EFAC]'
                          : 'font-medium text-[#1D4ED8] dark:text-[#60A5FA]'
                  }
                >
                  {request.coordinationStatus || 'On Track'}
                </span>
              </div>
              {request.nextStep && (
                <p className="mt-1 text-[#475569] dark:text-[#94A3B8]">{request.nextStep}</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-4 sm:grid-cols-4">
            <div>
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">Application</div>
              <div className="mt-0.5 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">{request.applicationName}</div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">Business Unit</div>
              <div className="mt-0.5 text-sm text-[#0F172A] dark:text-[#F1F5F9]">{request.businessUnit}</div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">Environment</div>
              <div className="mt-0.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9]">{request.environment}</div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">Target Release</div>
              <div className="mt-0.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                {formatShortDate(request.targetReleaseDate)}
              </div>
            </div>
          </div>

          {extractedHighlights.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {extractedHighlights.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 dark:border-[#1E293B] dark:bg-[#0F172A]"
                >
                  <div className="truncate text-[10px] font-medium uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                    {item.label}
                  </div>
                  <div className="mt-1 truncate font-mono text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {canCoordinate && (
            <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
                <div className="flex items-center gap-2">
                  <MessageSquarePlus className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Team Coordination & Next Step
                  </h3>
                </div>
                {coordSaved && (
                  <span className="text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
                    Coordination update saved
                  </span>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Coordination State
                  </label>
                  <select
                    value={coordStatus}
                    onChange={(e) => setCoordStatus(e.target.value as CoordinationStatus)}
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  >
                    <option value="On Track">On Track</option>
                    <option value="Waiting on Team">Waiting on Team</option>
                    <option value="Environment Blocked">Environment Blocked</option>
                    <option value="Ready for Sign-Off">Ready for Sign-Off</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Next Action / Blocker Summary
                  </label>
                  <input
                    type="text"
                    value={nextStepText}
                    onChange={(e) => setNextStepText(e.target.value)}
                    placeholder="e.g. Confirming mock endpoint with Core Payments"
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Log Coordination Note (Optional — added to audit trail)
                  </label>
                  <textarea
                    rows={2}
                    value={coordNote}
                    onChange={(e) => setCoordNote(e.target.value)}
                    placeholder="Share handoff notes, team sync outcomes, or environment ETA updates..."
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveCoordination}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 px-4 py-1.5 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:bg-[#DBEAFE] dark:hover:bg-[#1E3A8A]/70 whitespace-nowrap"
                >
                  Save Coordination Update
                </button>
              </div>
            </section>
          )}

          {canReview && (
            <section className="rounded-lg border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-white dark:bg-[#0F172A] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Reviewer Triage & Assignment
                  </h3>
                </div>
                {request.status === 'submitted' && (
                  <button
                    type="button"
                    onClick={() => onStartReview(request.id)}
                    className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] px-2.5 py-1 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
                  >
                    Mark Under Review
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Assign Specialist Team Member
                  </label>
                  <select
                    value={selectedAssigneeId}
                    onChange={(e) => setSelectedAssigneeId(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  >
                    {teamMembers.map((member) => {
                      const matchesTrack = member.specialties.includes(request.category);
                      return (
                        <option key={member.id} value={member.id}>
                          {member.name} — {member.title}
                          {matchesTrack ? ' (Track Match)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Execution Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Reviewer Notes / Assignment Guidance
                  </label>
                  <textarea
                    rows={2}
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Document readiness checks, test scope caveats, or clarification requests..."
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
              </div>

              {reviewError && <p className="mt-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{reviewError}</p>}

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleReject}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3 py-1.5 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#FEE2E2] dark:hover:bg-[#7F1D1D]/60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
                <button
                  type="button"
                  onClick={handleChanges}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 px-3 py-1.5 text-xs font-medium text-[#B45309] dark:text-[#FCD34D] hover:bg-[#FEF3C7] dark:hover:bg-[#78350F]/60"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Request Changes
                </button>
                <button
                  type="button"
                  onClick={handleAssign}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8]"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  {request.assigneeId ? 'Update Assignment' : 'Approve & Assign'}
                </button>
              </div>
            </section>
          )}

          {(currentRole === 'reviewer' ||
            currentRole === 'admin' ||
            (currentRole === 'team_member' && request.assigneeId === currentUser.id)) && (
            <>
              <RequestIntelligencePanel request={request} />
              <RequestKnowledgeBasePanel request={request} />
            </>
          )}

          {canExecute && (
            <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#0F172A] dark:text-[#F1F5F9]" />
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Audit Execution & Findings Report
                  </h3>
                </div>
                {request.status === 'assigned' && (
                  <button
                    type="button"
                    onClick={() => onStartExecution(request.id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] dark:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E293B] dark:hover:bg-[#1D4ED8]"
                  >
                    <Play className="h-3 w-3" />
                    Start Execution
                  </button>
                )}
              </div>

              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                      Audit Verdict
                    </label>
                    <select
                      value={verdict}
                      onChange={(e) => setVerdict(e.target.value as ExecutionReport['verdict'])}
                      className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                    >
                      <option value="Pass">Pass — Meets All Non-Functional SLOs</option>
                      <option value="Conditional Pass">Conditional Pass — Minor Remediations</option>
                      <option value="Fail">Fail — Release Blocker Identified</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                      Findings Count (Critical / High / Medium / Low)
                    </label>
                    <div className="mt-1.5 grid grid-cols-4 gap-2">
                      {(['critical', 'high', 'medium', 'low'] as const).map((sev) => (
                        <div key={sev}>
                          <input
                            type="number"
                            min={0}
                            aria-label={`${sev} findings`}
                            value={findings[sev]}
                            onChange={(e) =>
                              setFindings((prev) => ({
                                ...prev,
                                [sev]: Math.max(0, Number.parseInt(e.target.value || '0', 10)),
                              }))
                            }
                            className="w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2 py-1.5 text-center font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] tabular-nums focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                          />
                          <div className="mt-0.5 text-center text-[10px] capitalize text-[#64748B] dark:text-[#94A3B8]">
                            {sev}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {(findings.critical > 0 || findings.high > 0 || findings.medium > 0 || findings.low > 0) && (
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-[#1E293B] dark:bg-[#0B1120]">
                    <SeverityBreakdownBar findings={findings} />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Observed Metrics & Telemetry Evidence
                  </label>
                  <input
                    type="text"
                    value={observedMetrics}
                    onChange={(e) => setObservedMetrics(e.target.value)}
                    placeholder="e.g. Peak 6,400 RPS · p95: 112ms · p99: 245ms · 0 critical CVEs · RTO: 94s"
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:font-sans placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Executive Audit Summary
                  </label>
                  <textarea
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Summarize test coverage, bottlenecks, vulnerability findings, or failover behavior..."
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Remediation Recommendations
                  </label>
                  <textarea
                    rows={2}
                    value={recommendations}
                    onChange={(e) => setRecommendations(e.target.value)}
                    placeholder="List required fixes or tuning actions prior to production cutover..."
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
              </div>

              {executionError && <p className="mt-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{executionError}</p>}

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => handleExecutionSubmit(false)}
                  className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3.5 py-1.5 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                >
                  Save Draft Findings
                </button>
                <button
                  type="button"
                  onClick={() => handleExecutionSubmit(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] dark:bg-[#16A34A] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#166534] dark:hover:bg-[#15803D]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Complete & Publish Report
                </button>
              </div>
            </section>
          )}

          {request.executionReport && !canExecute && (
            <section className="rounded-lg border border-[#BBF7D0] dark:border-[#166534]/70 bg-white dark:bg-[#0F172A] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Published Audit Findings Report
                </h3>
                <span className="text-xs font-semibold text-[#15803D] dark:text-[#86EFAC]">
                  Verdict: {request.executionReport.verdict}
                </span>
              </div>
              <div className="mt-3 space-y-3 text-xs">
                <div>
                  <div className="font-medium text-[#64748B] dark:text-[#94A3B8]">Observed Telemetry</div>
                  <div className="mt-1 font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                    {request.executionReport.observedMetrics}
                  </div>
                </div>
                <div>
                  <div className="font-medium text-[#64748B] dark:text-[#94A3B8]">Executive Summary</div>
                  <p className="mt-1 leading-relaxed text-[#0F172A] dark:text-[#F1F5F9]">
                    {request.executionReport.summary}
                  </p>
                </div>
                {request.executionReport.recommendations && (
                  <div>
                    <div className="font-medium text-[#64748B] dark:text-[#94A3B8]">Recommendations</div>
                    <p className="mt-1 leading-relaxed text-[#0F172A] dark:text-[#F1F5F9]">
                      {request.executionReport.recommendations}
                    </p>
                  </div>
                )}
                <div className="border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3">
                  <SeverityBreakdownBar findings={request.executionReport.findings} />
                </div>
              </div>
            </section>
          )}

          {request.reviewerNotes && !canReview && (
            <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-4">
              <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Reviewer Notes {request.reviewerName ? `(${request.reviewerName})` : ''}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                {request.reviewerNotes}
              </p>
            </section>
          )}

          {(request.aiFollowUps || currentRole === 'reviewer' || currentRole === 'admin') && (
            <section className="rounded-lg border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-white dark:bg-[#0F172A] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    AI Follow-Up Details & Reviewer Brief
                  </h3>
                </div>
                {request.aiFollowUps && (
                  <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    {request.aiFollowUps.fallbackUsed
                      ? 'Sample fallback'
                      : request.aiFollowUps.model}
                  </span>
                )}
              </div>

              {request.aiFollowUps ? (
                <div className="mt-3 space-y-3 text-xs">
                  {request.aiFollowUps.reviewerBrief && (
                    <div className="rounded-md bg-[#F8FAFC] dark:bg-[#0B1120] px-3.5 py-2.5 text-[#334155] dark:text-[#CBD5E1]">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Reviewer Brief:</span>{' '}
                      {request.aiFollowUps.reviewerBrief}
                    </div>
                  )}
                  {request.aiFollowUps.items.length > 0 ? (
                    <dl className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]/70">
                      {request.aiFollowUps.items.map((item) => (
                        <div key={item.id} className="py-2.5 first:pt-1 last:pb-1">
                          <dt className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{item.label}</dt>
                          {item.reason && (
                            <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{item.reason}</p>
                          )}
                          <dd className="mt-1 whitespace-pre-line text-sm text-[#0F172A] dark:text-[#F1F5F9]">
                            {item.answer || '—'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-[#64748B] dark:text-[#94A3B8]">
                      Follow-up questions were generated, with no supplemental answers entered.
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  No AI follow-up Q&amp;A was captured for this request. New submissions can generate extra track-specific clarifications via the backend LiteLLM connection.
                </p>
              )}
            </section>
          )}

          <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Intake Questionnaire Responses
                </h3>
                {canInspectBranching && (
                  <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                    {traceSummary.shown} shown
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    {traceSummary.skipped} skipped by rules
                    {traceSummary.hidden > 0 && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {traceSummary.hidden} hidden by admin
                      </>
                    )}
                  </p>
                )}
              </div>

              {canInspectBranching && (
                <div className="flex items-center gap-1 rounded-md bg-[#F1F5F9] dark:bg-[#1E293B] p-1">
                  <button
                    type="button"
                    onClick={() => setResponseView('responses')}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      responseView === 'responses'
                        ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                        : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    Responses
                  </button>
                  <button
                    type="button"
                    onClick={() => setResponseView('branching')}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      responseView === 'branching'
                        ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                        : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    Branching Path
                  </button>
                </div>
              )}
            </div>

            {canInspectBranching && responseView === 'branching' ? (
              <div className="mt-4">
                <BranchingMap
                  questions={questions}
                  tracks={orderedTracks}
                  lockedCategory={request.category}
                  lockedAnswers={request.answers}
                  compact
                />
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {groupedResponseSections.map((group) => {
                  const GroupIcon = group.icon;
                  return (
                    <div
                      key={group.id}
                      className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/60 dark:border-[#1E293B] dark:bg-[#0B1120]/60"
                    >
                      <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-white/80 px-3.5 py-2 dark:border-[#1E293B] dark:bg-[#0F172A]/80">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          <GroupIcon className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
                          {group.title}
                        </span>
                        <span className="font-mono text-[10px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                          {group.items.length} answer{group.items.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      <dl className="divide-y divide-[#E2E8F0]/70 px-3.5 dark:divide-[#1E293B]/70">
                        {group.items.map((entry) => (
                          <div key={entry.id} className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-12 sm:gap-3">
                            <dt className="text-xs font-medium text-[#64748B] sm:col-span-5 dark:text-[#94A3B8]">
                              {entry.label}
                            </dt>
                            <dd className="text-xs text-[#0F172A] sm:col-span-7 sm:text-sm dark:text-[#F1F5F9]">
                              {Array.isArray(entry.value)
                                ? entry.value.length > 0
                                  ? entry.value.join(' · ')
                                  : '—'
                                : typeof entry.value === 'boolean'
                                  ? entry.value
                                    ? 'Confirmed (Yes)'
                                    : 'Not confirmed (No)'
                                  : entry.value || '—'}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
            <h3 className="flex items-center gap-2 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              <Activity className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>Activity &amp; Audit Trail</span>
            </h3>
            <ol className="relative mt-4 space-y-4 border-l border-[#E2E8F0] pl-5 dark:border-[#1E293B]">
              {[...request.activityLog].reverse().map((event, idx) => (
                <li key={event.id} className="relative text-xs">
                  <span
                    className={`absolute -left-[25px] top-1 flex h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-[#0F172A] ${
                      idx === 0 ? 'bg-[#2563EB]' : 'bg-[#94A3B8] dark:bg-[#475569]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{event.action}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatDateTime(event.timestamp)}
                      </span>
                    </div>
                    <div className="mt-0.5 capitalize text-[#64748B] dark:text-[#94A3B8]">
                      {event.actorName} · {event.actorRole.replace('_', ' ')}
                    </div>
                    {event.comment && (
                      <p className="mt-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#334155] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#CBD5E1]">
                        {event.comment}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
