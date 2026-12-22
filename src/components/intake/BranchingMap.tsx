import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CornerDownRight,
  GitBranch,
  RotateCcw,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { getTrackMeta, resolveTracks, SECTION_LABELS } from '../../data/seedData';
import { AnswerValue, IntakeQuestion, TestCategory, TestTrack } from '../../types/portal';
import {
  BranchNode,
  buildBranchForest,
  evaluateCondition,
  getShortConditionEdge,
} from '../../utils/branching';

interface BranchingMapProps {
  questions: IntakeQuestion[];
  tracks?: TestTrack[];
  initialTrack?: 'all' | TestCategory;
  /** When viewing a concrete submitted request, pass its category and answers */
  lockedCategory?: TestCategory;
  lockedAnswers?: Record<string, AnswerValue>;
  compact?: boolean;
  onEditQuestion?: (q: IntakeQuestion) => void;
}

export function BranchingMap({
  questions,
  tracks,
  initialTrack,
  lockedCategory,
  lockedAnswers,
  compact = false,
  onEditQuestion,
}: BranchingMapProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const fallbackInitialTrack: 'all' | TestCategory =
    initialTrack || orderedTracks[0]?.id || 'all';
  const isLockedMode = Boolean(lockedCategory && lockedAnswers);
  const [selectedTrack, setSelectedTrack] = useState<'all' | TestCategory>(
    lockedCategory || fallbackInitialTrack,
  );
  const [simulateMode, setSimulateMode] = useState<boolean>(!isLockedMode);
  const [simAnswers, setSimAnswers] = useState<Record<string, AnswerValue>>({});

  const effectiveTrack = lockedCategory || selectedTrack;
  const effectiveAnswers = isLockedMode ? lockedAnswers! : simAnswers;
  const evaluatePaths = isLockedMode || simulateMode;

  const forest = useMemo(
    () => buildBranchForest(questions, effectiveTrack),
    [questions, effectiveTrack],
  );

  const stats = useMemo(() => {
    const scoped = questions.filter(
      (q) => effectiveTrack === 'all' || q.categoryScope === 'all' || q.categoryScope === effectiveTrack,
    );
    const total = scoped.length;
    const branching = scoped.filter((q) => Boolean(q.condition)).length;
    const parents = new Set(
      scoped.map((q) => q.condition?.dependsOnQuestionId).filter(Boolean),
    ).size;
    return { total, branching, parents };
  }, [questions, effectiveTrack]);

  const setSimValue = (qId: string, val: AnswerValue) => {
    setSimAnswers((prev) => ({ ...prev, [qId]: val }));
  };

  const toggleSimMulti = (qId: string, opt: string) => {
    const current = Array.isArray(simAnswers[qId]) ? (simAnswers[qId] as string[]) : [];
    const next = current.includes(opt)
      ? current.filter((item) => item !== opt)
      : [...current, opt];
    setSimValue(qId, next);
  };

  const renderNode = (
    node: BranchNode,
    parentMatched: boolean,
    depth: number,
  ): React.ReactNode => {
    const q = node.question;
    const edgeLabel = q.condition ? getShortConditionEdge(q.condition) : null;
    const ownMatched = q.condition
      ? evaluateCondition(q.condition, effectiveAnswers)
      : true;
    const isActive = q.isVisible && parentMatched && ownMatched;
    const hasChildren = node.children.length > 0;

    return (
      <div key={q.id} className={depth > 0 ? 'relative mt-2.5 pl-6' : 'mt-3 first:mt-0'}>
        {depth > 0 && (
          <>
            <span
              aria-hidden="true"
              className={`absolute left-2 top-0 h-full w-px ${
                evaluatePaths && isActive ? 'bg-[#1D4ED8]/50 dark:bg-[#60A5FA]/50' : 'bg-[#CBD5E1] dark:bg-[#475569]'
              }`}
            />
            <span
              aria-hidden="true"
              className={`absolute left-2 top-6 h-px w-4 ${
                evaluatePaths && isActive ? 'bg-[#1D4ED8]/50 dark:bg-[#60A5FA]/50' : 'bg-[#CBD5E1] dark:bg-[#475569]'
              }`}
            />
          </>
        )}

        {edgeLabel && (
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium">
            <CornerDownRight
              className={`h-3.5 w-3.5 shrink-0 ${
                evaluatePaths
                  ? isActive
                    ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                    : 'text-[#94A3B8] dark:text-[#64748B]'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              }`}
            />
            <span
              className={
                evaluatePaths
                  ? isActive
                    ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                    : 'text-[#94A3B8] dark:text-[#64748B]'
                  : 'text-[#475569] dark:text-[#94A3B8]'
              }
            >
              Show if previous answer <strong className="font-semibold">{edgeLabel}</strong>
            </span>
          </div>
        )}

        <div
          className={`rounded-lg border px-4 py-3 transition-colors ${
            !q.isVisible
              ? 'border-dashed border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] opacity-60'
              : evaluatePaths
                ? isActive
                  ? depth > 0
                    ? 'border-[#93C5FD] dark:border-[#2563EB]/70 bg-[#EFF6FF]/60 dark:bg-[#172554]/35'
                    : 'border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A]'
                  : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] opacity-60'
                : 'border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                <span className="font-medium text-[#334155] dark:text-[#CBD5E1]">
                  {q.categoryScope === 'all'
                    ? 'All Tracks'
                    : getTrackMeta(q.categoryScope, orderedTracks).shortLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span>{SECTION_LABELS[q.section]}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{q.type}</span>
                <span aria-hidden="true">·</span>
                <span>{q.required ? 'Required' : 'Optional'}</span>
                {!q.isVisible && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">Hidden by Admin</span>
                  </>
                )}
              </div>

              <div className="mt-1 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{q.label}</div>

              {isLockedMode && (
                <div className="mt-1.5 text-xs">
                  {isActive ? (
                    <span className="inline-flex items-center gap-1 font-medium text-[#15803D] dark:text-[#86EFAC]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Shown — Answer:{' '}
                      <span className="font-normal text-[#0F172A] dark:text-[#F1F5F9]">
                        {formatAnswer(effectiveAnswers[q.id])}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#64748B] dark:text-[#94A3B8]">
                      <XCircle className="h-3.5 w-3.5" />
                      {!q.isVisible ? 'Hidden by Admin' : 'Skipped by branching rule'}
                    </span>
                  )}
                </div>
              )}

              {/* Interactive simulator controls directly on branching parent nodes */}
              {!isLockedMode && simulateMode && hasChildren && q.isVisible && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#E2E8F0]/80 dark:border-[#1E293B]/80 pt-2.5">
                  <span className="mr-1 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Simulate:
                  </span>
                  {q.type === 'boolean' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSimValue(q.id, true)}
                        className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                          simAnswers[q.id] === true
                            ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                            : 'border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                        }`}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimValue(q.id, false)}
                        className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                          simAnswers[q.id] === false
                            ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                            : 'border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                        }`}
                      >
                        No
                      </button>
                    </>
                  )}
                  {q.type === 'select' &&
                    (q.options || []).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setSimValue(q.id, simAnswers[q.id] === opt ? '' : opt)
                        }
                        className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                          simAnswers[q.id] === opt
                            ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                            : 'border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  {q.type === 'multiselect' &&
                    (q.options || []).map((opt) => {
                      const active =
                        Array.isArray(simAnswers[q.id]) &&
                        (simAnswers[q.id] as string[]).includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleSimMulti(q.id, opt)}
                          className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                              : 'border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hasChildren && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] whitespace-nowrap">
                  <GitBranch className="h-3.5 w-3.5" />
                  {node.children.length}{' '}
                  {node.children.length === 1 ? 'branch' : 'branches'}
                </span>
              )}
              {onEditQuestion && (
                <button
                  type="button"
                  onClick={() => onEditQuestion(q)}
                  className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                >
                  Edit
                </button>
              )}
            </div>
          </div>
        </div>

        {hasChildren && (
          <div className="mt-1">
            {node.children.map((child) => renderNode(child, isActive, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {!isLockedMode && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-md bg-[#F1F5F9] dark:bg-[#1E293B] p-1">
              {[
                ...orderedTracks.map((t) => ({ id: t.id, label: t.shortLabel })),
                { id: 'all' as const, label: 'All Tracks' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedTrack(tab.id)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedTrack === tab.id
                      ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              <span>{stats.total} questions</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{stats.parents} branching triggers</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{stats.branching} conditional follow-ups</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {simulateMode && Object.keys(simAnswers).length > 0 && (
              <button
                type="button"
                onClick={() => setSimAnswers({})}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Path
              </button>
            )}
            <button
              type="button"
              onClick={() => setSimulateMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                simulateMode
                  ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 text-[#1D4ED8] dark:text-[#60A5FA]'
                  : 'border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {simulateMode ? 'Interactive Simulator On' : 'Interactive Simulator Off'}
            </button>
          </div>
        </div>
      )}

      {!isLockedMode && simulateMode && (
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          Click any answer button on a triggering question below to preview which follow-up questions unlock or stay hidden for Request Submitters.
        </p>
      )}

      <div className="space-y-3">
        {forest.length === 0 ? (
          <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No questions configured for this track.
          </div>
        ) : (
          forest.map((root) => renderNode(root, true, 0))
        )}
      </div>
    </div>
  );
}

function formatAnswer(val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  return String(val);
}
