import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Copy,
  CornerDownRight,
  Edit2,
  Eye,
  EyeOff,
  GitBranch,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { getTrackMeta, resolveTracks, SECTION_LABELS } from '../../data/seedData';
import {
  BranchCondition,
  BranchOperator,
  IntakeQuestion,
  QuestionFieldType,
  QuestionSection,
  TestCategory,
  TestTrack,
} from '../../types/portal';
import {
  describeCondition,
  getEligibleParentQuestions,
} from '../../utils/branching';
import { BranchingMap } from '../intake/BranchingMap';
import { getTrackVisual } from '../ui/veritasAssets';
import { VeritasAssetImage } from '../ui/VeritasPrimitives';
import {
  getQuestionTypeIcon,
  getTrackAccent,
  getTrackIcon,
} from '../ui/VisualHelpers';

interface AdminFormBuilderProps {
  questions: IntakeQuestion[];
  tracks?: TestTrack[];
  onCreateQuestion: (q: Omit<IntakeQuestion, 'id'>) => Promise<void> | void;
  onUpdateQuestion: (q: IntakeQuestion) => Promise<void> | void;
  onDeleteQuestion: (id: string) => Promise<void> | void;
  onReorderQuestions: (orderedIds: string[]) => Promise<void> | void;
  onPreviewForm: (track?: TestCategory) => void;
}

const FIELD_TYPES: { value: QuestionFieldType; label: string }[] = [
  { value: 'text', label: 'Short Text' },
  { value: 'textarea', label: 'Long Text (Paragraph)' },
  { value: 'number', label: 'Numeric Input' },
  { value: 'select', label: 'Single Select Dropdown' },
  { value: 'multiselect', label: 'Multi-Select Checkboxes' },
  { value: 'boolean', label: 'Confirmation Toggle (Yes/No)' },
  { value: 'date', label: 'Date Picker' },
];

export function AdminFormBuilder({
  questions,
  tracks,
  onCreateQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onReorderQuestions,
  onPreviewForm,
}: AdminFormBuilderProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const [builderView, setBuilderView] = useState<'list' | 'branching'>('list');
  const [scopeFilter, setScopeFilter] = useState<'all_view' | 'all' | TestCategory>('all_view');
  const [editingQuestion, setEditingQuestion] = useState<IntakeQuestion | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [label, setLabel] = useState('');
  const [helperText, setHelperText] = useState('');
  const [placeholder, setPlaceholder] = useState('');
  const [type, setType] = useState<QuestionFieldType>('text');
  const [section, setSection] = useState<QuestionSection>('nfr_targets');
  const [categoryScope, setCategoryScope] = useState<'all' | TestCategory>('all');
  const [optionsText, setOptionsText] = useState('');
  const [required, setRequired] = useState(true);
  const [isVisible, setIsVisible] = useState(true);
  const [hasCondition, setHasCondition] = useState(false);
  const [condParentId, setCondParentId] = useState('');
  const [condOperator, setCondOperator] = useState<BranchOperator>('equals');
  const [condValue, setCondValue] = useState('');
  const [formError, setFormError] = useState('');

  const sortedQuestions = useMemo(
    () => [...questions].sort((a, b) => a.order - b.order),
    [questions],
  );

  const displayedQuestions = useMemo(() => {
    if (scopeFilter === 'all_view') return sortedQuestions;
    return sortedQuestions.filter((q) => q.categoryScope === scopeFilter);
  }, [sortedQuestions, scopeFilter]);

  const eligibleParents = useMemo(
    () =>
      getEligibleParentQuestions(
        editingQuestion?.id ?? null,
        categoryScope,
        sortedQuestions,
      ),
    [editingQuestion, categoryScope, sortedQuestions],
  );

  const selectedParent = useMemo(
    () => eligibleParents.find((p) => p.id === condParentId) || null,
    [eligibleParents, condParentId],
  );

  const childCountById = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of sortedQuestions) {
      const pid = q.condition?.dependsOnQuestionId;
      if (pid) map.set(pid, (map.get(pid) || 0) + 1);
    }
    return map;
  }, [sortedQuestions]);

  const applyDefaultConditionForParent = (parent: IntakeQuestion | undefined) => {
    if (!parent) {
      setCondParentId('');
      setCondOperator('equals');
      setCondValue('');
      return;
    }
    setCondParentId(parent.id);
    if (parent.type === 'boolean') {
      setCondOperator('is_true');
      setCondValue('');
    } else if (parent.type === 'multiselect') {
      setCondOperator('includes');
      setCondValue(parent.options?.[0] || '');
    } else if (parent.type === 'select') {
      setCondOperator('equals');
      setCondValue(parent.options?.[0] || '');
    } else {
      setCondOperator('equals');
      setCondValue('');
    }
  };

  const openAddDrawer = () => {
    const defaultScope: 'all' | TestCategory =
      scopeFilter !== 'all_view' && scopeFilter !== 'all' ? scopeFilter : 'all';
    setEditingQuestion(null);
    setLabel('');
    setHelperText('');
    setPlaceholder('');
    setType('text');
    setSection('nfr_targets');
    setCategoryScope(defaultScope);
    setOptionsText('');
    setRequired(true);
    setIsVisible(true);
    setHasCondition(false);
    setCondParentId('');
    setCondOperator('equals');
    setCondValue('');
    setFormError('');
    setIsAdding(true);
  };

  const openEditDrawer = (q: IntakeQuestion) => {
    setIsAdding(false);
    setEditingQuestion(q);
    setLabel(q.label);
    setHelperText(q.helperText || '');
    setPlaceholder(q.placeholder || '');
    setType(q.type);
    setSection(q.section);
    setCategoryScope(q.categoryScope);
    setOptionsText((q.options || []).join('\n'));
    setRequired(q.required);
    setIsVisible(q.isVisible);
    if (q.condition) {
      setHasCondition(true);
      setCondParentId(q.condition.dependsOnQuestionId);
      setCondOperator(q.condition.operator);
      setCondValue(q.condition.value || '');
    } else {
      setHasCondition(false);
      setCondParentId('');
      setCondOperator('equals');
      setCondValue('');
    }
    setFormError('');
    setBuilderView('list');
  };

  const openDuplicateDrawer = (q: IntakeQuestion) => {
    setEditingQuestion(null);
    setLabel(`${q.label} (Copy)`);
    setHelperText(q.helperText || '');
    setPlaceholder(q.placeholder || '');
    setType(q.type);
    setSection(q.section);
    setCategoryScope(q.categoryScope);
    setOptionsText((q.options || []).join('\n'));
    setRequired(q.required);
    setIsVisible(q.isVisible);
    if (q.condition) {
      setHasCondition(true);
      setCondParentId(q.condition.dependsOnQuestionId);
      setCondOperator(q.condition.operator);
      setCondValue(q.condition.value || '');
    } else {
      setHasCondition(false);
      setCondParentId('');
      setCondOperator('equals');
      setCondValue('');
    }
    setFormError('');
    setIsAdding(true);
    setBuilderView('list');
  };

  const closeEditor = () => {
    setIsAdding(false);
    setEditingQuestion(null);
    setFormError('');
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      setFormError('Question label is required.');
      return;
    }

    const needsOptions = type === 'select' || type === 'multiselect';
    const parsedOptions = optionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (needsOptions && parsedOptions.length < 2) {
      setFormError('Provide at least 2 options (one per line) for select/multi-select fields.');
      return;
    }

    let condition: BranchCondition | undefined;
    if (hasCondition) {
      if (!condParentId) {
        setFormError('Select a parent question for the branching rule.');
        return;
      }
      const needsVal = condOperator !== 'is_true' && condOperator !== 'is_false';
      if (needsVal && !condValue.trim()) {
        setFormError('Select or enter the trigger answer value for this branch.');
        return;
      }
      condition = needsVal
        ? {
            dependsOnQuestionId: condParentId,
            operator: condOperator,
            value: condValue.trim(),
          }
        : {
            dependsOnQuestionId: condParentId,
            operator: condOperator,
          };
    }

    if (editingQuestion) {
      await onUpdateQuestion({
        ...editingQuestion,
        label: label.trim(),
        helperText: helperText.trim() || undefined,
        placeholder: placeholder.trim() || undefined,
        type,
        section,
        categoryScope,
        options: needsOptions ? parsedOptions : undefined,
        required,
        isVisible,
        condition,
      });
    } else {
      const maxOrder = sortedQuestions.reduce((m, item) => Math.max(m, item.order), 0);
      await onCreateQuestion({
        label: label.trim(),
        helperText: helperText.trim() || undefined,
        placeholder: placeholder.trim() || undefined,
        type,
        section,
        categoryScope,
        options: needsOptions ? parsedOptions : undefined,
        required,
        isVisible,
        order: maxOrder + 1,
        isCore: false,
        condition,
      });
    }
    closeEditor();
  };

  const handleMove = async (questionId: string, direction: -1 | 1) => {
    if (scopeFilter === 'all_view') {
      const idx = sortedQuestions.findIndex((q) => q.id === questionId);
      if (idx < 0) return;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= sortedQuestions.length) return;

      const reordered = [...sortedQuestions];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, moved);
      await onReorderQuestions(reordered.map((q) => q.id));
      return;
    }

    const displayedIdx = displayedQuestions.findIndex((q) => q.id === questionId);
    if (displayedIdx < 0) return;
    const neighbor = displayedQuestions[displayedIdx + direction];
    if (!neighbor) return;

    const idxA = sortedQuestions.findIndex((q) => q.id === questionId);
    const idxB = sortedQuestions.findIndex((q) => q.id === neighbor.id);
    if (idxA < 0 || idxB < 0) return;

    const reordered = [...sortedQuestions];
    const tmp = reordered[idxA];
    reordered[idxA] = reordered[idxB];
    reordered[idxB] = tmp;
    await onReorderQuestions(reordered.map((q) => q.id));
  };

  const visibleCount = sortedQuestions.filter((q) => q.isVisible).length;

  const trackSummary = useMemo(() => {
    const scopes: Array<{ id: 'all' | TestCategory; label: string }> = [
      ...orderedTracks.map((t) => ({ id: t.id, label: t.shortLabel })),
      { id: 'all', label: 'Global (All Tracks)' },
    ];
    return scopes.map((scope) => {
      const items = sortedQuestions.filter((q) => q.categoryScope === scope.id);
      return {
        ...scope,
        total: items.length,
        active: items.filter((q) => q.isVisible).length,
        required: items.filter((q) => q.isVisible && q.required).length,
        branches: items.filter((q) => Boolean(q.condition)).length,
      };
    });
  }, [sortedQuestions, orderedTracks]);

  const activePreviewTrack: TestCategory | undefined =
    scopeFilter !== 'all_view' && scopeFilter !== 'all' ? scopeFilter : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Dynamic Intake Form Builder
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            Add, edit, reorder, and define conditional branching rules across all configured testing tracks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-md bg-[#F1F5F9] dark:bg-[#1E293B] p-1">
            <button
              type="button"
              onClick={() => setBuilderView('list')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                builderView === 'list'
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                  : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              Question List
            </button>
            <button
              type="button"
              onClick={() => setBuilderView('branching')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                builderView === 'branching'
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                  : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Branching Map
            </button>
          </div>
          <button
            type="button"
            onClick={() => onPreviewForm(activePreviewTrack)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80 whitespace-nowrap"
          >
            <Eye className="h-3.5 w-3.5 text-[#475569] dark:text-[#94A3B8]" />
            {activePreviewTrack
              ? `Preview ${getTrackMeta(activePreviewTrack, orderedTracks).shortLabel}`
              : `Preview Form (${visibleCount})`}
          </button>
          <button
            type="button"
            onClick={openAddDrawer}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Question
          </button>
        </div>
      </div>

      {(isAdding || editingQuestion) && (
        <form
          onSubmit={handleSaveEditor}
          className="rounded-lg border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-white dark:bg-[#0F172A] p-6"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {editingQuestion ? `Edit Question: ${editingQuestion.label}` : 'New Custom Intake Question'}
            </h3>
            <button
              type="button"
              onClick={closeEditor}
              aria-label="Close question editor"
              className="rounded p-1 text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Question Label <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Target Database Connection Pool Limit"
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Testing Track Scope
              </label>
              <select
                value={categoryScope}
                onChange={(e) => {
                  const nextScope = e.target.value as 'all' | TestCategory;
                  setCategoryScope(nextScope);
                  if (condParentId) {
                    const nextEligible = getEligibleParentQuestions(
                      editingQuestion?.id ?? null,
                      nextScope,
                      sortedQuestions,
                    );
                    if (!nextEligible.some((p) => p.id === condParentId)) {
                      setCondParentId('');
                      setCondValue('');
                    }
                  }
                }}
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              >
                <option value="all">All Testing Tracks (Global)</option>
                {orderedTracks.map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.label} Only
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Form Section
              </label>
              <select
                value={section}
                onChange={(e) => setSection(e.target.value as QuestionSection)}
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              >
                {(Object.keys(SECTION_LABELS) as QuestionSection[]).map((sec) => (
                  <option key={sec} value={sec}>
                    {SECTION_LABELS[sec]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Input Field Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as QuestionFieldType)}
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              >
                {FIELD_TYPES.map((ft) => (
                  <option key={ft.value} value={ft.value}>
                    {ft.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Placeholder Example (Optional)
              </label>
              <input
                type="text"
                value={placeholder}
                onChange={(e) => setPlaceholder(e.target.value)}
                placeholder="e.g. Max 250 connections per pod"
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Helper Guidance (Optional)
              </label>
              <input
                type="text"
                value={helperText}
                onChange={(e) => setHelperText(e.target.value)}
                placeholder="Explain what evidence or target numbers submitters should enter"
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
            </div>

            {(type === 'select' || type === 'multiselect') && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  Choices (One option per line) <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
                </label>
                <textarea
                  rows={4}
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder={'Option A\nOption B\nOption C'}
                  className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                />
                {editingQuestion && (childCountById.get(editingQuestion.id) || 0) > 0 && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#B45309] dark:text-[#FCD34D]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Renaming or removing options may affect{' '}
                      {childCountById.get(editingQuestion.id)} conditional follow-up{' '}
                      {childCountById.get(editingQuestion.id) === 1 ? 'rule' : 'rules'} linked to
                      this question.
                    </span>
                  </p>
                )}
              </div>
            )}

            {/* Conditional Branching Logic */}
            <div className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-4 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Conditional Branching Rule
                  </span>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={hasCondition}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setHasCondition(checked);
                      if (checked && !condParentId && eligibleParents.length > 0) {
                        applyDefaultConditionForParent(eligibleParents[0]);
                      }
                    }}
                    className="h-4 w-4 rounded border-[#CBD5E1] dark:border-[#334155] text-[#1D4ED8] dark:text-[#60A5FA]"
                  />
                  Show only based on a previous answer
                </label>
              </div>

              {hasCondition && (
                <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                      Depends On Question
                    </label>
                    <select
                      value={condParentId}
                      onChange={(e) => {
                        const found = eligibleParents.find((p) => p.id === e.target.value);
                        applyDefaultConditionForParent(found);
                      }}
                      className="mt-1 w-full rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                    >
                      <option value="">Choose parent question...</option>
                      {eligibleParents.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} ({p.categoryScope === 'all' ? 'Global' : getTrackMeta(p.categoryScope, orderedTracks).shortLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                      Condition
                    </label>
                    <select
                      value={condOperator}
                      onChange={(e) => setCondOperator(e.target.value as BranchOperator)}
                      className="mt-1 w-full rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                    >
                      {selectedParent?.type === 'boolean' ? (
                        <>
                          <option value="is_true">is Yes (true)</option>
                          <option value="is_false">is No (false)</option>
                        </>
                      ) : selectedParent?.type === 'multiselect' ? (
                        <>
                          <option value="includes">includes choice</option>
                          <option value="not_equals">does not include</option>
                        </>
                      ) : (
                        <>
                          <option value="equals">equals</option>
                          <option value="not_equals">does not equal</option>
                          <option value="includes">contains text</option>
                        </>
                      )}
                    </select>
                  </div>

                  {condOperator !== 'is_true' && condOperator !== 'is_false' && (
                    <div>
                      <label className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                        Trigger Answer Value
                      </label>
                      {selectedParent?.options && selectedParent.options.length > 0 ? (
                        <select
                          value={condValue}
                          onChange={(e) => setCondValue(e.target.value)}
                          className="mt-1 w-full rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                        >
                          <option value="">Select value...</option>
                          {selectedParent.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={condValue}
                          onChange={(e) => setCondValue(e.target.value)}
                          placeholder="Expected answer..."
                          className="mt-1 w-full rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-6 sm:col-span-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(e) => setRequired(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBD5E1] dark:border-[#334155] text-[#1D4ED8] dark:text-[#60A5FA]"
                />
                Required field on intake form
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  checked={isVisible}
                  onChange={(e) => setIsVisible(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBD5E1] dark:border-[#334155] text-[#1D4ED8] dark:text-[#60A5FA]"
                />
                Display question on portal form
              </label>
            </div>
          </div>

          {formError && <p className="mt-3 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{formError}</p>}

          <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-4">
            <button
              type="button"
              onClick={closeEditor}
              className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3.5 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8]"
            >
              {editingQuestion ? 'Save Question Changes' : 'Add Question to Portal'}
            </button>
          </div>
        </form>
      )}

      {builderView === 'list' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {trackSummary.map((item) => {
            const active = scopeFilter === item.id;
            const isGlobal = item.id === 'all';
            const TrackIcon = getTrackIcon(item.id, item.label);
            const accent = isGlobal ? '#475569' : getTrackAccent(item.id, item.label);
            const activePct =
              item.total > 0 ? Math.round((item.active / item.total) * 100) : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setScopeFilter(active ? 'all_view' : item.id)}
                className={`overflow-hidden rounded-xl border text-left transition-colors ${
                  active
                    ? 'border-[#1D4ED8] bg-[#EFF6FF]/60 ring-1 ring-[#1D4ED8]/20 dark:border-[#60A5FA] dark:bg-[#172554]/35'
                    : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1] dark:border-[#1E293B] dark:bg-[#0F172A] dark:hover:border-[#475569]'
                }`}
              >
                <div className="relative h-12 w-full overflow-hidden border-b border-[#E2E8F0] bg-[#F4F7FC] dark:border-[#1E293B] dark:bg-[#111C33]">
                  <VeritasAssetImage
                    src={
                      isGlobal
                        ? getTrackVisual('default', 'global')
                        : getTrackVisual(item.id, item.label)
                    }
                    alt={item.label}
                    className="h-full w-full object-cover dark:opacity-85"
                  />
                </div>
                <div className="px-3.5 py-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    <TrackIcon
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: accent }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2 font-mono text-xs text-[#334155] dark:text-[#CBD5E1] tabular-nums">
                    <span>
                      {item.active}/{item.total} active
                    </span>
                    <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                      {activePct}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9] dark:bg-[#1E293B]">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${activePct}%`, backgroundColor: accent }}
                    />
                  </div>
                  <div className="mt-1.5 text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                    {item.required} req · {item.branches} conditional
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {builderView === 'branching' ? (
        <BranchingMap
          questions={sortedQuestions}
          tracks={orderedTracks}
          onEditQuestion={openEditDrawer}
        />
      ) : (
      <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#1E293B] px-5 py-3">
          <div className="flex flex-wrap items-center gap-1 rounded-md bg-[#F1F5F9] dark:bg-[#1E293B] p-1">
            {[
              { id: 'all_view' as const, label: `All (${sortedQuestions.length})` },
              ...orderedTracks.map((t) => ({ id: t.id, label: t.shortLabel })),
              { id: 'all' as const, label: 'Global' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScopeFilter(tab.id)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  scopeFilter === tab.id
                    ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
            Showing {displayedQuestions.length} · {visibleCount} active on form
          </div>
        </div>

        {displayedQuestions.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No questions defined for this filter. Click &ldquo;Add Question&rdquo; above to create one.
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {displayedQuestions.map((q, displayedIdx) => {
              const globalIdx = sortedQuestions.findIndex((item) => item.id === q.id);
              const isFirst =
                scopeFilter === 'all_view' ? globalIdx === 0 : displayedIdx === 0;
              const isLast =
                scopeFilter === 'all_view'
                  ? globalIdx === sortedQuestions.length - 1
                  : displayedIdx === displayedQuestions.length - 1;
              const trackLabel =
                q.categoryScope === 'all'
                  ? 'All Tracks'
                  : getTrackMeta(q.categoryScope, orderedTracks).shortLabel;
              const childCount = childCountById.get(q.id) || 0;

              return (
                <div
                  key={q.id}
                  className={`flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/45 ${
                    !q.isVisible ? 'opacity-60' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      <span className="font-mono font-semibold text-[#334155] dark:text-[#CBD5E1] tabular-nums">
                        #{globalIdx + 1}
                      </span>
                      <span aria-hidden="true">·</span>
                      {(() => {
                        const RowTrackIcon = getTrackIcon(q.categoryScope, trackLabel);
                        const accent =
                          q.categoryScope === 'all'
                            ? '#64748B'
                            : getTrackAccent(q.categoryScope, trackLabel);
                        return (
                          <span className="inline-flex items-center gap-1">
                            <RowTrackIcon
                              className="h-3 w-3 shrink-0"
                              style={{ color: accent }}
                              aria-hidden="true"
                            />
                            <span>{trackLabel}</span>
                          </span>
                        );
                      })()}
                      <span aria-hidden="true">·</span>
                      <span>{SECTION_LABELS[q.section]}</span>
                      <span aria-hidden="true">·</span>
                      {(() => {
                        const TypeIcon = getQuestionTypeIcon(q.type);
                        return (
                          <span className="inline-flex items-center gap-1 capitalize">
                            <TypeIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{q.type}</span>
                          </span>
                        );
                      })()}
                      <span aria-hidden="true">·</span>
                      <span className={q.required ? 'font-medium text-[#B45309] dark:text-[#FCD34D]' : ''}>
                        {q.required ? 'Required' : 'Optional'}
                      </span>
                      {childCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                            <GitBranch className="h-3 w-3" />
                            Unlocks {childCount} {childCount === 1 ? 'branch' : 'branches'}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="mt-1 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                      {q.condition && (
                        <CornerDownRight className="mr-1.5 inline h-3.5 w-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
                      )}
                      {q.label}
                    </div>
                    {q.condition && (
                      <div className="mt-0.5 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                        {describeCondition(q.condition, sortedQuestions)}
                      </div>
                    )}
                    {q.helperText && (
                      <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">{q.helperText}</div>
                    )}
                    {q.options && q.options.length > 0 && (
                      <div className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                        Options: {q.options.join(' · ')}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isFirst}
                      onClick={() => handleMove(q.id, -1)}
                      title="Move up"
                      aria-label={`Move ${q.label} up`}
                      className="rounded border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-1.5 text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isLast}
                      onClick={() => handleMove(q.id, 1)}
                      title="Move down"
                      aria-label={`Move ${q.label} down`}
                      className="rounded border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-1.5 text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateQuestion({ ...q, required: !q.required })
                      }
                      className={`rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                        q.required
                          ? 'border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 text-[#B45309] dark:text-[#FCD34D]'
                          : 'border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] text-[#475569] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80'
                      }`}
                    >
                      {q.required ? 'Required' : 'Optional'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateQuestion({ ...q, isVisible: !q.isVisible })
                      }
                      className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                        q.isVisible
                          ? 'border-[#BBF7D0] dark:border-[#166534]/70 bg-[#F0FDF4] dark:bg-[#052E16]/55 text-[#15803D] dark:text-[#86EFAC]'
                          : 'border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#64748B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {q.isVisible ? (
                        <>
                          <Eye className="h-3 w-3" />
                          <span>Visible</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3 w-3" />
                          <span>Hidden</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openDuplicateDrawer(q)}
                      title="Duplicate question"
                      aria-label={`Duplicate ${q.label}`}
                      className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] p-1.5 text-[#475569] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditDrawer(q)}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                    >
                      <Edit2 className="h-3 w-3" />
                      <span>Edit</span>
                    </button>

                    {confirmDeleteId === q.id ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {childCount > 0 && (
                          <span className="text-[11px] font-medium text-[#B45309] dark:text-[#FCD34D]">
                            Clears {childCount} branch {childCount === 1 ? 'rule' : 'rules'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteQuestion(q.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded bg-[#B91C1C] dark:bg-[#DC2626] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#991B1B] dark:hover:bg-[#B91C1C]"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2 py-1 text-xs text-[#475569] dark:text-[#94A3B8]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(q.id)}
                        aria-label={`Remove ${q.label}`}
                        className="rounded border border-[#FECACA] dark:border-[#991B1B]/70 bg-white dark:bg-[#0F172A] p-1.5 text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
