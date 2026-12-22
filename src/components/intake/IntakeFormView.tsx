import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckSquare,
  ClipboardList,
  CornerDownRight,
  GitBranch,
  Loader2,
  Network,
  Pencil,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Target,
} from 'lucide-react';
import { getTrackMeta, resolveTracks } from '../../data/seedData';
import {
  AiConnectionStatus,
  AiFollowUpsRecord,
  AiFollowUpsResponse,
  AnswerValue,
  IntakeQuestion,
  IntakeRequest,
  PortalSettings,
  PortalUser,
  PublicAiStatus,
  RequestPriority,
  TestCategory,
  TestTrack,
} from '../../types/portal';
import { portalApi } from '../../utils/api';
import {
  describeCondition,
  isQuestionActive,
} from '../../utils/branching';
import { BranchingMap } from './BranchingMap';
import { TechnicalHelpToggle } from './TechnicalHelpPopover';
import { getTrackVisual, VERITAS_ASSETS } from '../ui/veritasAssets';
import { VeritasAssetImage } from '../ui/VeritasPrimitives';
import { getTrackIcon, SectionVisualBanner } from '../ui/VisualHelpers';

interface IntakeFormViewProps {
  questions: IntakeQuestion[];
  tracks?: TestTrack[];
  settings: PortalSettings;
  currentUser?: PortalUser | null;
  initialCategory?: TestCategory;
  editingRequest?: IntakeRequest | null;
  previewMode?: boolean;
  publicMode?: boolean;
  demoLabMode?: boolean;
  publicAiStatus?: PublicAiStatus | null;
  submitting?: boolean;
  submitError?: string;
  onCancel: () => void;
  onSubmit: (payload: {
    title: string;
    applicationName: string;
    businessUnit: string;
    category: TestCategory;
    priority: RequestPriority;
    targetReleaseDate: string;
    environment: string;
    answers: Record<string, AnswerValue>;
    aiFollowUps?: AiFollowUpsRecord;
    editingId?: string;
    submitterName?: string;
    submitterEmail?: string;
    website?: string;
  }) => void | Promise<boolean | void>;
}

const DRAFT_KEY = 'veritas_nft_intake_draft_v2';

interface DraftPayload {
  category: TestCategory;
  title: string;
  applicationName: string;
  businessUnit: string;
  priority: RequestPriority;
  targetReleaseDate: string;
  environment: string;
  answers: Record<string, AnswerValue>;
  aiFollowUps?: AiFollowUpsRecord;
  savedAt: string;
}

function getSteps(category: TestCategory) {
  return [
    {
      id: 0,
      title: 'Track & Basics',
      subtitle: 'Service, environment, priority & release date',
      icon: ClipboardList,
    },
    {
      id: 1,
      title: 'Scope & Context',
      subtitle: 'Architecture, critical journeys & data tier',
      icon: Network,
    },
    {
      id: 2,
      title: category === 'e2e' ? 'E2E Quality Plan' : 'Engineering Plan',
      subtitle:
        category === 'e2e'
          ? 'Dependencies, channels, gates & test window'
          : 'Tailored to your track and selections',
      icon: Target,
    },
    {
      id: 3,
      title: 'Readiness & Submit',
      subtitle: 'Environment check, AI tips & review',
      icon: ShieldCheck,
    },
  ] as const;
}

function isFieldAnswered(q: IntakeQuestion, val: AnswerValue | undefined): boolean {
  if (q.type === 'multiselect') return Array.isArray(val) && val.length > 0;
  if (q.type === 'boolean') return val === true || val === false;
  return typeof val === 'string' && val.trim().length > 0;
}

export function IntakeFormView({
  questions,
  tracks,
  settings,
  currentUser,
  initialCategory: initialTrack,
  editingRequest,
  previewMode = false,
  publicMode = false,
  demoLabMode = false,
  publicAiStatus = null,
  submitting = false,
  submitError = '',
  onCancel,
  onSubmit,
}: IntakeFormViewProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const enabledTracks = useMemo(
    () =>
      orderedTracks.filter(
        (track) => track.enabled && settings.enabledCategories[track.id] !== false,
      ),
    [orderedTracks, settings.enabledCategories],
  );
  const enabledCategories = useMemo(
    () => enabledTracks.map((t) => t.id),
    [enabledTracks],
  );

  const defaultCategory: TestCategory =
    editingRequest?.category && enabledCategories.includes(editingRequest.category)
      ? editingRequest.category
      : initialTrack && enabledCategories.includes(initialTrack)
        ? initialTrack
        : enabledCategories.includes('e2e')
          ? 'e2e'
          : enabledCategories[0] ?? orderedTracks[0]?.id ?? 'e2e';

  const [step, setStep] = useState<number>(0);
  const [maxVisitedStep, setMaxVisitedStep] = useState<number>(editingRequest || previewMode ? 3 : 0);
  const [showBranchPeek, setShowBranchPeek] = useState<boolean>(false);

  const [category, setCategory] = useState<TestCategory>(defaultCategory);
  const [submitterName, setSubmitterName] = useState('');
  const [submitterEmail, setSubmitterEmail] = useState('');
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [title, setTitle] = useState(editingRequest?.title ?? '');
  const [applicationName, setApplicationName] = useState(editingRequest?.applicationName ?? '');
  const [businessUnit, setBusinessUnit] = useState(editingRequest?.businessUnit ?? '');
  const [priority, setPriority] = useState<RequestPriority>(
    editingRequest?.priority ?? 'P1 - High',
  );
  const [targetReleaseDate, setTargetReleaseDate] = useState(
    editingRequest?.targetReleaseDate ?? '2027-01-15',
  );
  const [environment, setEnvironment] = useState(editingRequest?.environment ?? '');
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(
    editingRequest?.answers ?? {},
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stepNotice, setStepNotice] = useState<string>('');
  const [pendingDraft, setPendingDraft] = useState<DraftPayload | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  const [aiStatus, setAiStatus] = useState<AiConnectionStatus | null>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string>('');
  const [aiSession, setAiSession] = useState<AiFollowUpsResponse | null>(() => {
    if (!editingRequest?.aiFollowUps) return null;
    return {
      mode: editingRequest.aiFollowUps.mode,
      fallbackUsed: editingRequest.aiFollowUps.fallbackUsed,
      fallbackReason: null,
      model: editingRequest.aiFollowUps.model,
      generatedAt: editingRequest.aiFollowUps.generatedAt,
      reviewerBrief: editingRequest.aiFollowUps.reviewerBrief,
      questions: editingRequest.aiFollowUps.items.map((item) => ({
        id: item.id,
        label: item.label,
        reason: item.reason,
        type: 'textarea',
        required: false,
      })),
    };
  });
  const [aiAnswers, setAiAnswers] = useState<Record<string, string>>(() => {
    if (!editingRequest?.aiFollowUps) return {};
    const map: Record<string, string> = {};
    for (const item of editingRequest.aiFollowUps.items) {
      map[item.id] = item.answer;
    }
    return map;
  });

  useEffect(() => {
    if (publicMode) return;
    let active = true;
    portalApi
      .getAiStatus()
      .then((res) => {
        if (active) setAiStatus(res);
      })
      .catch(() => {
        if (active) setAiStatus(null);
      });
    return () => {
      active = false;
    };
  }, [publicMode]);

  const effectiveAiStatus = publicMode ? publicAiStatus : aiStatus;

  const steps = useMemo(() => getSteps(category), [category]);

  // Offer resuming a saved local draft when starting a brand-new submission
  useEffect(() => {
    if (editingRequest || previewMode) return;
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as DraftPayload;
      if (parsed && (parsed.title || parsed.applicationName || Object.keys(parsed.answers || {}).length > 0)) {
        setPendingDraft(parsed);
      }
    } catch {
      // ignore corrupted draft
    }
  }, [editingRequest, previewMode]);

  // Auto-save new request progress locally so submitters never lose work
  useEffect(() => {
    if (editingRequest || previewMode || pendingDraft) return;
    const hasContent =
      Boolean(title.trim()) ||
      Boolean(applicationName.trim()) ||
      Boolean(businessUnit.trim()) ||
      Boolean(environment.trim()) ||
      Object.keys(answers).length > 0 ||
      Boolean(aiSession);
    if (!hasContent) return;

    const timer = window.setTimeout(() => {
      try {
        const now = new Date().toISOString();
        const aiFollowUps: AiFollowUpsRecord | undefined = aiSession
          ? {
              mode: aiSession.mode,
              fallbackUsed: aiSession.fallbackUsed,
              model: aiSession.model,
              generatedAt: aiSession.generatedAt,
              reviewerBrief: aiSession.reviewerBrief,
              items: aiSession.questions.map((q) => ({
                id: q.id,
                label: q.label,
                reason: q.reason,
                answer: aiAnswers[q.id] || '',
              })),
            }
          : undefined;
        const payload: DraftPayload = {
          category,
          title,
          applicationName,
          businessUnit,
          priority,
          targetReleaseDate,
          environment,
          answers,
          aiFollowUps,
          savedAt: now,
        };
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
        setDraftSavedAt(now);
      } catch {
        // ignore storage quota errors
      }
    }, 600);

    return () => window.clearTimeout(timer);
  }, [
    editingRequest,
    previewMode,
    pendingDraft,
    category,
    title,
    applicationName,
    businessUnit,
    priority,
    targetReleaseDate,
    environment,
    answers,
    aiSession,
    aiAnswers,
  ]);

  const clearSavedDraft = () => {
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
    setPendingDraft(null);
    setDraftSavedAt(null);
  };

  const applySavedDraft = () => {
    if (!pendingDraft) return;
    if (settings.enabledCategories[pendingDraft.category]) {
      setCategory(pendingDraft.category);
    }
    setTitle(pendingDraft.title || '');
    setApplicationName(pendingDraft.applicationName || '');
    setBusinessUnit(pendingDraft.businessUnit || '');
    setPriority(pendingDraft.priority || 'P1 - High');
    setTargetReleaseDate(pendingDraft.targetReleaseDate || '2027-01-15');
    setEnvironment(pendingDraft.environment || '');
    setAnswers(pendingDraft.answers || {});
    if (pendingDraft.aiFollowUps) {
      setAiSession({
        mode: pendingDraft.aiFollowUps.mode,
        fallbackUsed: pendingDraft.aiFollowUps.fallbackUsed,
        fallbackReason: null,
        model: pendingDraft.aiFollowUps.model,
        generatedAt: pendingDraft.aiFollowUps.generatedAt,
        reviewerBrief: pendingDraft.aiFollowUps.reviewerBrief,
        questions: pendingDraft.aiFollowUps.items.map((item) => ({
          id: item.id,
          label: item.label,
          reason: item.reason,
          type: 'textarea',
          required: false,
        })),
      });
      const restored: Record<string, string> = {};
      for (const item of pendingDraft.aiFollowUps.items) {
        restored[item.id] = item.answer;
      }
      setAiAnswers(restored);
    }
    setDraftSavedAt(pendingDraft.savedAt);
    setPendingDraft(null);
  };

  // All questions currently active based on track + prior answers
  const activeQuestions = useMemo(() => {
    return [...questions]
      .filter((q) => isQuestionActive(q, questions, category, answers))
      .sort((a, b) => a.order - b.order);
  }, [questions, category, answers]);

  const totalConditionalForTrack = useMemo(() => {
    return questions.filter(
      (q) =>
        q.isVisible &&
        Boolean(q.condition) &&
        (q.categoryScope === 'all' || q.categoryScope === category),
    ).length;
  }, [questions, category]);

  const unlockedConditionalCount = useMemo(
    () => activeQuestions.filter((q) => Boolean(q.condition)).length,
    [activeQuestions],
  );

  const stepQuestions = useMemo(() => {
    const context = activeQuestions.filter((q) => q.section === 'system_context');
    const targets = activeQuestions.filter(
      (q) => q.section === 'nfr_targets' || q.section === 'custom',
    );
    const readiness = activeQuestions.filter((q) => q.section === 'environment_readiness');
    return { 1: context, 2: targets, 3: readiness } as Record<number, IntakeQuestion[]>;
  }, [activeQuestions]);

  const stepStats = useMemo(() => {
    const basicsFields = publicMode
      ? [submitterName, submitterEmail, title, applicationName, businessUnit, environment, targetReleaseDate]
      : [title, applicationName, businessUnit, environment, targetReleaseDate];
    const basicsDone = basicsFields.filter((v) => v.trim().length > 0).length;

    const calc = (idx: number) => {
      const qs = stepQuestions[idx] || [];
      const reqs = qs.filter(
        (q) => q.required || (q.id === 'q-arch-diagram' && settings.requireArchitectureLink),
      );
      const reqDone = reqs.filter((q) => isFieldAnswered(q, answers[q.id])).length;
      const totalDone = qs.filter((q) => isFieldAnswered(q, answers[q.id])).length;
      return { total: qs.length, totalDone, reqTotal: reqs.length, reqDone };
    };

    return {
      0: {
        total: basicsFields.length,
        totalDone: basicsDone,
        reqTotal: basicsFields.length,
        reqDone: basicsDone,
      },
      1: calc(1),
      2: calc(2),
      3: calc(3),
    } as Record<number, { total: number; totalDone: number; reqTotal: number; reqDone: number }>;
  }, [
    publicMode,
    submitterName,
    submitterEmail,
    title,
    applicationName,
    businessUnit,
    environment,
    targetReleaseDate,
    stepQuestions,
    answers,
    settings.requireArchitectureLink,
  ]);

  // Organize questions in a step into visual parent -> nested child chains so follow-ups appear right beneath their trigger
  const organizeStepQuestions = (items: IntakeQuestion[]) => {
    const itemIds = new Set(items.map((i) => i.id));
    const childrenByParent = new Map<string, IntakeQuestion[]>();
    for (const q of items) {
      const pid = q.condition?.dependsOnQuestionId;
      if (pid && itemIds.has(pid)) {
        const arr = childrenByParent.get(pid) || [];
        arr.push(q);
        childrenByParent.set(pid, arr);
      }
    }
    const roots = items.filter(
      (q) => !q.condition || !itemIds.has(q.condition.dependsOnQuestionId),
    );
    return { roots, childrenByParent };
  };

  const updateAnswer = (questionId: string, value: AnswerValue) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    setStepNotice('');
    if (errors[questionId]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
    }
  };

  const toggleMultiSelect = (questionId: string, option: string) => {
    const current = Array.isArray(answers[questionId])
      ? (answers[questionId] as string[])
      : [];
    const next = current.includes(option)
      ? current.filter((item) => item !== option)
      : [...current, option];
    updateAnswer(questionId, next);
  };

  const validateStep = (stepIndex: number): Record<string, string> => {
    const stepErrors: Record<string, string> = {};
    if (stepIndex === 0) {
      if (publicMode) {
        if (submitterName.trim().length < 2) {
          stepErrors.submitterName = 'Enter your full name.';
        }
        const emailVal = submitterEmail.trim();
        if (!/^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/.test(emailVal)) {
          stepErrors.submitterEmail = 'Enter a valid work email address.';
        }
      }
      if (title.trim().length < 3) stepErrors.title = 'Add a short, clear request title (min 3 characters).';
      if (applicationName.trim().length < 2) stepErrors.applicationName = 'Application or service name is required.';
      if (businessUnit.trim().length < 2) stepErrors.businessUnit = 'Owning team or business unit is required.';
      if (environment.trim().length < 2) stepErrors.environment = 'Target test environment is required.';
      if (!targetReleaseDate) stepErrors.targetReleaseDate = 'Target release date is required.';
      return stepErrors;
    }

    const qList = stepQuestions[stepIndex] || [];
    for (const q of qList) {
      const mustRequire =
        q.required || (q.id === 'q-arch-diagram' && settings.requireArchitectureLink);
      if (!mustRequire) continue;

      const val = answers[q.id];
      if (q.type === 'multiselect') {
        if (!Array.isArray(val) || val.length === 0) {
          stepErrors[q.id] = 'Choose at least one option.';
        }
      } else if (q.type === 'boolean') {
        if (val !== true && val !== false) {
          stepErrors[q.id] = 'Please select Yes or No to continue.';
        }
      } else if (typeof val !== 'string' || !val.trim()) {
        stepErrors[q.id] = 'Please complete this required field.';
      }
    }
    return stepErrors;
  };

  const handleNext = () => {
    if (!previewMode) {
      const stepErrors = validateStep(step);
      const count = Object.keys(stepErrors).length;
      if (count > 0) {
        setErrors((prev) => ({ ...prev, ...stepErrors }));
        setStepNotice(
          `Complete ${count} required ${count === 1 ? 'field' : 'fields'} highlighted below before continuing.`,
        );
        return;
      }
    }
    setStepNotice('');
    const nextStep = Math.min(3, step + 1);
    setStep(nextStep);
    setMaxVisitedStep((prev) => Math.max(prev, nextStep));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    setStepNotice('');
    setStep((prev) => Math.max(0, prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToStep = (target: number) => {
    if (previewMode || target <= maxVisitedStep || target < step) {
      setStepNotice('');
      setStep(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode) return;

    const allErrors: Record<string, string> = {};
    for (let s = 0; s <= 3; s += 1) {
      Object.assign(allErrors, validateStep(s));
    }
    const totalErrCount = Object.keys(allErrors).length;
    if (totalErrCount > 0) {
      setErrors(allErrors);
      setStepNotice(
        `Complete ${totalErrCount} required ${totalErrCount === 1 ? 'field' : 'fields'} before submitting.`,
      );
      for (let s = 0; s <= 3; s += 1) {
        if (Object.keys(validateStep(s)).length > 0) {
          setStep(s);
          break;
        }
      }
      return;
    }

    // Only submit answers for questions that are active along the user's chosen branch
    const activeIds = new Set(activeQuestions.map((q) => q.id));
    const prunedAnswers: Record<string, AnswerValue> = {};
    for (const [k, v] of Object.entries(answers)) {
      if (activeIds.has(k)) {
        prunedAnswers[k] = v;
      }
    }

    const aiFollowUpsRecord: AiFollowUpsRecord | undefined = aiSession
      ? {
          mode: aiSession.mode,
          fallbackUsed: aiSession.fallbackUsed,
          model: aiSession.model,
          generatedAt: aiSession.generatedAt,
          reviewerBrief: aiSession.reviewerBrief,
          items: aiSession.questions
            .map((q) => ({
              id: q.id,
              label: q.label,
              reason: q.reason,
              answer: (aiAnswers[q.id] || '').trim(),
            }))
            .filter((item) => item.answer.length > 0),
        }
      : undefined;

    void Promise.resolve(
      onSubmit({
        title: title.trim(),
        applicationName: applicationName.trim(),
        businessUnit: businessUnit.trim(),
        category,
        priority,
        targetReleaseDate,
        environment: environment.trim(),
        answers: prunedAnswers,
        aiFollowUps: aiFollowUpsRecord,
        editingId: editingRequest?.id,
        ...(publicMode
          ? {
              submitterName: submitterName.trim(),
              submitterEmail: submitterEmail.trim(),
              website: honeypotWebsite,
            }
          : {}),
      }),
    ).then((ok) => {
      if (ok !== false && !editingRequest) {
        clearSavedDraft();
      }
    });
  };

  const handleGenerateAiFollowUps = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const questionLabels: Record<string, string> = {};
      for (const q of activeQuestions) {
        questionLabels[q.id] = q.label;
      }
      const activeIds = new Set(activeQuestions.map((q) => q.id));
      const prunedAnswers: Record<string, AnswerValue> = {};
      for (const [k, v] of Object.entries(answers)) {
        if (activeIds.has(k)) {
          prunedAnswers[k] = v;
        }
      }
      const response = publicMode
        ? await portalApi.generatePublicAiFollowUps({
            category,
            title: title.trim(),
            applicationName: applicationName.trim(),
            businessUnit: businessUnit.trim(),
            priority,
            targetReleaseDate,
            environment: environment.trim(),
            answers: prunedAnswers,
          })
        : await portalApi.generateAiFollowUps({
            category,
            title: title.trim(),
            applicationName: applicationName.trim(),
            businessUnit: businessUnit.trim(),
            priority,
            targetReleaseDate,
            environment: environment.trim(),
            answers: prunedAnswers,
            questionLabels,
          });
      setAiSession(response);
      setAiAnswers((prev) => {
        const next: Record<string, string> = {};
        for (const q of response.questions) {
          next[q.id] = prev[q.id] || '';
        }
        return next;
      });
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate follow-up questions.',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const renderQuestionCard = (
    q: IntakeQuestion,
    childrenByParent: Map<string, IntakeQuestion[]>,
    depth = 0,
  ): React.ReactNode => {
    const isRequired =
      q.required || (q.id === 'q-arch-diagram' && settings.requireArchitectureLink);
    const val = answers[q.id];
    const err = errors[q.id];
    const children = childrenByParent.get(q.id) || [];
    const hasPotentialBranches = questions.some(
      (item) => item.isVisible && item.condition?.dependsOnQuestionId === q.id,
    );

    return (
      <div key={q.id} className={depth > 0 ? 'relative mt-3.5 pl-6' : ''}>
        {depth > 0 && (
          <>
            <span
              aria-hidden="true"
              className="absolute left-2 top-0 h-full w-px bg-[#93C5FD] dark:bg-[#3B82F6]"
            />
            <span
              aria-hidden="true"
              className="absolute left-2 top-6 h-px w-4 bg-[#93C5FD] dark:bg-[#3B82F6]"
            />
          </>
        )}

        <div
          className={`rounded-lg border p-5 transition-colors ${
            err
              ? 'border-[#FCA5A5] dark:border-[#B91C1C]/70 bg-[#FEF2F2]/30 dark:bg-[#450A0A]/30'
              : depth > 0
                ? 'border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-[#EFF6FF]/45 dark:bg-[#172554]/30'
                : 'border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]'
          }`}
        >
          {q.condition && (
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
              <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
              <span>
                Follow-up · {describeCondition(q.condition, questions).replace(/^When /, 'because ')}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label className="block text-[15px] font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {q.label}{' '}
              {isRequired ? (
                <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
              ) : (
                <span className="ml-1 text-xs font-normal text-[#64748B] dark:text-[#94A3B8]">Optional</span>
              )}
            </label>
            {hasPotentialBranches && depth === 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                <GitBranch className="h-3 w-3 text-[#94A3B8] dark:text-[#64748B]" />
                Tailors follow-ups
              </span>
            )}
          </div>

          {q.helperText && (
            <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">{q.helperText}</p>
          )}
          <TechnicalHelpToggle question={q} />

          <div className="mt-3.5">
            {q.type === 'text' && (
              <input
                type="text"
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => updateAnswer(q.id, e.target.value)}
                placeholder={q.placeholder || 'Type your answer...'}
                className="w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
              />
            )}

            {q.type === 'number' && (
              <input
                type="number"
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => updateAnswer(q.id, e.target.value)}
                placeholder={q.placeholder || 'Enter a number'}
                className="w-full max-w-xs rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 font-mono text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:font-sans placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 tabular-nums"
              />
            )}

            {q.type === 'date' && (
              <input
                type="date"
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => updateAnswer(q.id, e.target.value)}
                className="w-full max-w-xs rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 font-mono text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 tabular-nums"
              />
            )}

            {q.type === 'textarea' && (
              <textarea
                rows={3}
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => updateAnswer(q.id, e.target.value)}
                placeholder={q.placeholder || 'Share key details...'}
                className="w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
              />
            )}

            {q.type === 'select' && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(q.options || []).map((opt) => {
                  const selected = val === opt;
                  const unlocksChild = questions.some(
                    (item) =>
                      item.isVisible &&
                      item.condition?.dependsOnQuestionId === q.id &&
                      ((item.condition.operator === 'equals' && item.condition.value === opt) ||
                        (item.condition.operator === 'not_equals' && item.condition.value !== opt)),
                  );
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => updateAnswer(q.id, opt)}
                      className={`flex min-h-[44px] items-center justify-between gap-3 rounded-md border px-4 py-2.5 text-left text-sm transition-colors ${
                        selected
                          ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 font-medium text-[#0F172A] dark:text-[#F1F5F9]'
                          : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:bg-white dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#1D4ED8] dark:bg-[#2563EB]'
                              : 'border-[#94A3B8] dark:border-[#475569] bg-white dark:bg-[#0F172A]'
                          }`}
                        >
                          {selected && <span className="h-1.5 w-1.5 rounded-full bg-white dark:bg-[#0F172A]" />}
                        </span>
                        <span>{opt}</span>
                      </span>
                      {unlocksChild && (
                        <GitBranch
                          className={`h-3.5 w-3.5 shrink-0 ${
                            selected ? 'text-[#1D4ED8] dark:text-[#60A5FA]' : 'text-[#94A3B8] dark:text-[#64748B]'
                          }`}
                          aria-label="Unlocks follow-up question"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {q.type === 'multiselect' && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(q.options || []).map((opt) => {
                  const checked = Array.isArray(val) && val.includes(opt);
                  const unlocksChild = questions.some(
                    (item) =>
                      item.isVisible &&
                      item.condition?.dependsOnQuestionId === q.id &&
                      item.condition?.value === opt,
                  );
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleMultiSelect(q.id, opt)}
                      className={`flex min-h-[44px] items-center justify-between gap-3 rounded-md border px-4 py-2.5 text-left text-sm transition-colors ${
                        checked
                          ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 font-medium text-[#0F172A] dark:text-[#F1F5F9]'
                          : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:bg-white dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {checked ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-[#94A3B8] dark:text-[#64748B]" />
                        )}
                        <span>{opt}</span>
                      </span>
                      {unlocksChild && (
                        <GitBranch
                          className={`h-3.5 w-3.5 shrink-0 ${
                            checked ? 'text-[#1D4ED8] dark:text-[#60A5FA]' : 'text-[#94A3B8] dark:text-[#64748B]'
                          }`}
                          aria-label="Unlocks follow-up question"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {q.type === 'boolean' && (
              <div className="grid max-w-md grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => updateAnswer(q.id, true)}
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors ${
                    val === true
                      ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 text-[#1D4ED8] dark:text-[#60A5FA]'
                      : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:bg-white dark:hover:bg-[#1E293B]'
                  }`}
                >
                  {val === true && <Check className="h-4 w-4" />}
                  <span>Yes</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateAnswer(q.id, false)}
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors ${
                    val === false
                      ? 'border-[#B45309] dark:border-[#F59E0B] bg-[#FFFBEB] dark:bg-[#451A03]/55 text-[#B45309] dark:text-[#FCD34D]'
                      : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:bg-white dark:hover:bg-[#1E293B]'
                  }`}
                >
                  {val === false && <Check className="h-4 w-4" />}
                  <span>No, gaps exist</span>
                </button>
              </div>
            )}
          </div>

          {err && <p className="mt-2 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">{err}</p>}
        </div>

        {children.length > 0 && (
          <div className="mt-2">
            {children.map((child) => renderQuestionCard(child, childrenByParent, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  if (!settings.submissionsOpen && !editingRequest && !previewMode) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-8 text-center">
        <img
          src={VERITAS_ASSETS.svg.pausedIntake}
          alt="New intake submissions temporarily paused"
          className="mx-auto h-28 w-auto"
          referrerPolicy="no-referrer"
        />
        <h2 className="mt-4 font-display text-lg font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          New Intake Submissions Paused
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
          {settings.pausedMessage || 'Portal administrator has temporarily paused new intake requests.'}
        </p>
        {!publicMode && (
          <button
            type="button"
            onClick={onCancel}
            className="mt-6 inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Requests
          </button>
        )}
      </div>
    );
  }

  const renderStepContent = (stepIndex: number) => {
    const items = stepQuestions[stepIndex] || [];
    if (items.length === 0) {
      return (
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
          No additional questions apply for this step based on your selections.
        </div>
      );
    }
    const { roots, childrenByParent } = organizeStepQuestions(items);
    return (
      <div className="space-y-4">
        {roots.map((root) => renderQuestionCard(root, childrenByParent, 0))}
      </div>
    );
  };

  const totalRequired =
    stepStats[0].reqTotal + stepStats[1].reqTotal + stepStats[2].reqTotal + stepStats[3].reqTotal;
  const totalRequiredDone =
    stepStats[0].reqDone + stepStats[1].reqDone + stepStats[2].reqDone + stepStats[3].reqDone;
  const progressPct = totalRequired > 0 ? Math.round((totalRequiredDone / totalRequired) * 100) : 0;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          {!publicMode && (
            <button
              type="button"
              onClick={onCancel}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {previewMode ? 'Back to Admin Console' : 'Back to Requests'}
            </button>
          )}
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9] text-balance">
            {previewMode
              ? `Guided Form Preview — ${getTrackMeta(category, orderedTracks).shortLabel}`
              : editingRequest
                ? `Update & Resubmit ${editingRequest.id}`
                : 'Submit Testing Intake Request'}
          </h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            Questions adapt automatically to your selections so the testing team gets complete context without unnecessary fields.
            {publicMode
              ? ' No account or sign-in required.'
              : !previewMode && currentUser
                ? ` Submitting as ${currentUser.name}.`
                : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {draftSavedAt && !editingRequest && !previewMode && (
            <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
              <span>Draft saved locally</span>
              <button
                type="button"
                onClick={clearSavedDraft}
                className="text-[#475569] dark:text-[#94A3B8] underline hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
              >
                Clear
              </button>
            </div>
          )}
          {previewMode && (
            <button
              type="button"
              onClick={() => setShowBranchPeek((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
                showBranchPeek
                  ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 text-[#1D4ED8] dark:text-[#60A5FA]'
                  : 'border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              {showBranchPeek ? 'Hide Live Branch Trace' : 'Show Live Branch Trace'}
            </button>
          )}
        </div>
      </div>

      {pendingDraft && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-[#EFF6FF] dark:bg-[#172554]/55 px-4 py-3 text-xs text-[#1E3A8A] dark:text-[#BFDBFE]">
          <div>
            <span className="font-semibold">Unfinished draft found</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>
              {pendingDraft.title || getTrackMeta(pendingDraft.category, orderedTracks).shortLabel || 'Untitled request'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={applySavedDraft}
              className="rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3 py-1.5 font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              Resume Draft
            </button>
            <button
              type="button"
              onClick={clearSavedDraft}
              className="inline-flex items-center gap-1 rounded-md border border-[#93C5FD] dark:border-[#2563EB]/70 bg-white dark:bg-[#0F172A] px-3 py-1.5 font-medium text-[#1E3A8A] dark:text-[#BFDBFE] hover:bg-[#DBEAFE] dark:hover:bg-[#1E3A8A]/70 whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              Discard
            </button>
          </div>
        </div>
      )}

      {editingRequest?.reviewerNotes && (
        <div className="mb-5 rounded-lg border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 p-4 text-sm text-[#92400E] dark:text-[#FDE68A]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] dark:text-[#FCD34D]" />
            <div>
              <p className="font-semibold text-[#78350F] dark:text-[#FDE68A]">
                Reviewer Feedback ({editingRequest.reviewerName || 'Internal Testing Reviewer'})
              </p>
              <p className="mt-1 leading-relaxed">{editingRequest.reviewerNotes}</p>
            </div>
          </div>
        </div>
      )}

      {previewMode && showBranchPeek && (
        <div className="mb-6 rounded-lg border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-white dark:bg-[#0F172A] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Live Branching Path for Current Preview Selections
            </h2>
            <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Updates immediately as you answer questions below
            </span>
          </div>
          <BranchingMap
            questions={questions}
            tracks={orderedTracks}
            lockedCategory={category}
            lockedAnswers={answers}
            compact
          />
        </div>
      )}

      {enabledCategories.length === 0 ? (
        <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-8 text-center">
          <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
            No testing tracks are currently enabled by the Portal Administrator.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Primary Guided Form Column */}
          <form onSubmit={handleSubmit} className="space-y-5 lg:col-span-8">
            {demoLabMode && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C4B5FD] bg-[#F5F3FF] px-4 py-2.5 text-xs text-[#4C1D95] dark:border-[#6D28D9] dark:bg-[#1E1338] dark:text-[#DDD6FE]">
                <span>
                  <strong>Experience Lab Shortcut:</strong> Populate realistic sample answers for the selected track &amp; active branches, then edit or submit normally.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const activeTrackLabel = getTrackMeta(category, orderedTracks).shortLabel;
                    setTitle(`Claims Processing Engine — ${activeTrackLabel} Release Gate`);
                    setApplicationName('Claims Processing Engine');
                    setBusinessUnit('Core Operations');
                    setPriority('P1 - High');
                    setEnvironment('PERF');
                    setTargetReleaseDate('2027-02-15');
                    const sampleAnswers: Record<string, AnswerValue> = {};
                    for (const q of questions) {
                      if (!q.isVisible) continue;
                      if (q.categoryScope !== 'all' && q.categoryScope !== category) continue;
                      if (q.type === 'boolean') sampleAnswers[q.id] = true;
                      else if (q.type === 'select' && q.options?.length) sampleAnswers[q.id] = q.options[0];
                      else if (q.type === 'multiselect' && q.options?.length) sampleAnswers[q.id] = q.options.slice(0, 2);
                      else if (q.type === 'number') sampleAnswers[q.id] = '4200';
                      else if (q.type === 'date') sampleAnswers[q.id] = '2027-02-15';
                      else sampleAnswers[q.id] = `Synthetic ${activeTrackLabel} sample detail for Claims Processing Engine (p95 <= 250ms, 4,200 TPS).`;
                    }
                    // Second pass for newly revealed conditional questions
                    for (const q of questions) {
                      if (!q.isVisible) continue;
                      if (q.categoryScope !== 'all' && q.categoryScope !== category) continue;
                      if (!isQuestionActive(q, questions, category, sampleAnswers)) continue;
                      if (sampleAnswers[q.id] !== undefined) continue;
                      if (q.type === 'boolean') sampleAnswers[q.id] = true;
                      else if (q.type === 'select' && q.options?.length) sampleAnswers[q.id] = q.options[0];
                      else if (q.type === 'multiselect' && q.options?.length) sampleAnswers[q.id] = q.options.slice(0, 2);
                      else if (q.type === 'number') sampleAnswers[q.id] = '250';
                      else if (q.type === 'date') sampleAnswers[q.id] = '2027-02-15';
                      else sampleAnswers[q.id] = 'Sample conditional response for Experience Lab validation.';
                    }
                    setAnswers((prev) => ({ ...prev, ...sampleAnswers }));
                    setErrors({});
                    setMaxVisitedStep(3);
                    setStepNotice('');
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#6D28D9] px-3 py-1.5 font-medium text-white hover:bg-[#5B21B6]"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Fill Sample Answers
                </button>
              </div>
            )}

            {/* Compact mobile stepper */}
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-4 py-3 lg:hidden">
              <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Step {step + 1} of 4 · {steps[step].title}
              </span>
              <span className="font-mono text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">
                {progressPct}% ready
              </span>
            </div>

            {submitError && (
              <div className="flex items-center gap-2 rounded-lg border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-4 py-3 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#B91C1C] dark:text-[#FCA5A5]" />
                <span>{submitError}</span>
              </div>
            )}

            {stepNotice && (
              <div className="flex items-center gap-2 rounded-lg border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-4 py-3 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#B91C1C] dark:text-[#FCA5A5]" />
                <span>{stepNotice}</span>
              </div>
            )}

            {publicMode && (
              <div className="hidden" aria-hidden="true">
                <label htmlFor="intake-website-hp">Company Website</label>
                <input
                  id="intake-website-hp"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypotWebsite}
                  onChange={(e) => setHoneypotWebsite(e.target.value)}
                />
              </div>
            )}

            {step === 0 && (
              <div className="space-y-5">
                <SectionVisualBanner
                  imageSrc={VERITAS_ASSETS.intakeBasics}
                  imageAlt="Application intake blueprint and release calendar illustration"
                  kicker="Step 1 of 4 · Track & Basics"
                  title="Choose your engagement track & core context"
                  description="Select the testing and engineering discipline that fits your release, then capture ownership, environment, priority, and target date."
                  icon={ClipboardList}
                />

                <section className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      Choose Testing &amp; Engineering Track
                    </h2>
                    <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      Tailors questions automatically
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {enabledTracks.map((track) => {
                      const cat = track.id;
                      const selected = category === cat;
                      const isPrimary = Boolean(track.isPrimary);
                      const TrackIcon = getTrackIcon(track.id, track.label);
                      return (
                        <button
                          key={cat}
                          type="button"
                          disabled={Boolean(editingRequest)}
                          onClick={() => {
                            setCategory(cat);
                            setStepNotice('');
                          }}
                          className={`group flex overflow-hidden rounded-xl border text-left transition-colors ${
                            selected
                              ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF]/65 dark:bg-[#172554]/40 text-[#0F172A] dark:text-[#F1F5F9]'
                              : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:bg-white dark:hover:bg-[#1E293B]'
                          } ${editingRequest ? 'cursor-not-allowed opacity-80' : ''}`}
                        >
                          <div className="relative hidden w-24 shrink-0 border-r border-[#E2E8F0] bg-[#F4F7FC] sm:block dark:border-[#1E293B] dark:bg-[#111C33]">
                            <VeritasAssetImage
                              src={getTrackVisual(track.id, track.label)}
                              alt={`${track.shortLabel} illustration`}
                              className="h-full w-full object-cover dark:opacity-90"
                            />
                          </div>
                          <div className="flex flex-1 flex-col justify-between p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <TrackIcon
                                  className={`h-4 w-4 shrink-0 ${
                                    selected ? 'text-[#1D4ED8] dark:text-[#60A5FA]' : 'text-[#64748B] dark:text-[#94A3B8]'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                                  {track.label}
                                </span>
                              </div>
                              {selected && <Check className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />}
                            </div>
                            {isPrimary && (
                              <div className="mt-0.5 text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                                Primary focus track
                              </div>
                            )}
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                              {track.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6">
                  <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Engagement Basics
                  </h2>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Core details used for reviewer triage, routing, and release calendar tracking.
                  </p>
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {publicMode && (
                      <>
                        <div>
                          <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                            Your Full Name <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
                          </label>
                          <input
                            type="text"
                            maxLength={100}
                            value={submitterName}
                            onChange={(e) => {
                              setSubmitterName(e.target.value);
                              setStepNotice('');
                              if (errors.submitterName) setErrors((p) => ({ ...p, submitterName: '' }));
                            }}
                            placeholder="e.g. Alex Rivera"
                            className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                          />
                          {errors.submitterName && (
                            <p className="mt-1 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{errors.submitterName}</p>
                          )}
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                            Work Email <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
                          </label>
                          <input
                            type="email"
                            maxLength={160}
                            value={submitterEmail}
                            onChange={(e) => {
                              setSubmitterEmail(e.target.value);
                              setStepNotice('');
                              if (errors.submitterEmail) setErrors((p) => ({ ...p, submitterEmail: '' }));
                            }}
                            placeholder="you@company.com"
                            className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                          />
                          {errors.submitterEmail && (
                            <p className="mt-1 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{errors.submitterEmail}</p>
                          )}
                        </div>
                      </>
                    )}
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        Request Title <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
                      </label>
                      <input
                        type="text"
                        maxLength={180}
                        value={title}
                        onChange={(e) => {
                          setTitle(e.target.value);
                          setStepNotice('');
                          if (errors.title) setErrors((p) => ({ ...p, title: '' }));
                        }}
                        placeholder={
                          category === 'e2e'
                            ? 'e.g. Global Checkout Redesign — Release E2E Sign-Off'
                            : 'e.g. Payment Gateway v4 — Peak Load & Failover Audit'
                        }
                        className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                      />
                      {errors.title && <p className="mt-1 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{errors.title}</p>}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        Application / Service <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
                      </label>
                      <input
                        type="text"
                        value={applicationName}
                        onChange={(e) => {
                          setApplicationName(e.target.value);
                          setStepNotice('');
                          if (errors.applicationName) setErrors((p) => ({ ...p, applicationName: '' }));
                        }}
                        placeholder="e.g. Checkout Orchestrator"
                        className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                      />
                      {errors.applicationName && (
                        <p className="mt-1 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{errors.applicationName}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        Owning Team / Business Unit <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
                      </label>
                      <input
                        type="text"
                        value={businessUnit}
                        onChange={(e) => {
                          setBusinessUnit(e.target.value);
                          setStepNotice('');
                          if (errors.businessUnit) setErrors((p) => ({ ...p, businessUnit: '' }));
                        }}
                        placeholder="e.g. Core Payments"
                        className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                      />
                      {errors.businessUnit && (
                        <p className="mt-1 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{errors.businessUnit}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        Target Test Environment <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
                      </label>
                      <input
                        type="text"
                        value={environment}
                        onChange={(e) => {
                          setEnvironment(e.target.value);
                          setStepNotice('');
                          if (errors.environment) setErrors((p) => ({ ...p, environment: '' }));
                        }}
                        placeholder={
                          category === 'e2e' ? 'e.g. e2e-stage-03' : 'e.g. perf-us-east-1'
                        }
                        className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3.5 py-2.5 font-mono text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:font-sans placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                      />
                      {errors.environment && (
                        <p className="mt-1 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{errors.environment}</p>
                      )}
                    </div>

                    <div className="sm:col-span-2 grid grid-cols-1 gap-4 sm:grid-cols-12">
                      <div className="sm:col-span-7">
                        <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">Priority</label>
                        <div className="mt-1.5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Request priority">
                          {(
                            [
                              { value: 'P0 - Critical', short: 'P0 Critical', tone: 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B] dark:bg-[#450A0A]/55 dark:text-[#FCA5A5]' },
                              { value: 'P1 - High', short: 'P1 High', tone: 'border-[#D97706] bg-[#FFFBEB] text-[#92400E] dark:bg-[#451A03]/55 dark:text-[#FCD34D]' },
                              { value: 'P2 - Standard', short: 'P2 Standard', tone: 'border-[#2563EB] bg-[#EFF6FF] text-[#1E3A8A] dark:bg-[#172554]/55 dark:text-[#BFDBFE]' },
                            ] as const
                          ).map((p) => {
                            const active = priority === p.value;
                            return (
                              <button
                                key={p.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => setPriority(p.value)}
                                className={`rounded-md border px-2.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  active
                                    ? p.tone
                                    : 'border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] hover:bg-white dark:hover:bg-[#1E293B]'
                                }`}
                              >
                                {p.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="sm:col-span-5">
                        <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                          Target Release <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
                        </label>
                        <input
                          type="date"
                          value={targetReleaseDate}
                          onChange={(e) => {
                            setTargetReleaseDate(e.target.value);
                            setStepNotice('');
                            if (errors.targetReleaseDate)
                              setErrors((p) => ({ ...p, targetReleaseDate: '' }));
                          }}
                          className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2.5 font-mono text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none tabular-nums"
                        />
                        {errors.targetReleaseDate && (
                          <p className="mt-1 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{errors.targetReleaseDate}</p>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <SectionVisualBanner
                  imageSrc={VERITAS_ASSETS.intakeScope}
                  imageAlt="System architecture and connected business workflow diagram"
                  kicker="Step 2 of 4 · Scope & Context"
                  title="Map your architecture, critical journeys & data tier"
                  description="Share how your service interacts with upstream/downstream systems so reviewers scope dependencies accurately."
                  icon={Network}
                />
                {renderStepContent(1)}
              </div>
            )}
            {step === 2 && (
              <div className="space-y-5">
                <SectionVisualBanner
                  imageSrc={VERITAS_ASSETS.intakeRequirements}
                  imageAlt="Engineering workload profiles and precision SLA gauges"
                  kicker={`Step 3 of 4 · ${steps[2].title}`}
                  title={`${getTrackMeta(category, orderedTracks).shortLabel} engineering & validation plan`}
                  description="Specify both testing coverage and engineering deliverables — expand “What is this?” on technical fields for quick visual guides."
                  icon={Target}
                />
                {renderStepContent(2)}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <SectionVisualBanner
                  imageSrc={VERITAS_ASSETS.intakeReadiness}
                  imageAlt="Test readiness checklist and intelligent follow-up prism"
                  kicker="Step 4 of 4 · Readiness & Submit"
                  title="Verify environment readiness & review your brief"
                  description="Confirm environment parity, optionally run smart follow-up checks, and review grouped sections before submitting."
                  icon={ShieldCheck}
                />
                {renderStepContent(3)}

                <section className="rounded-xl border border-[#DDD6FE] dark:border-[#5B21B6]/60 bg-white dark:bg-[#0F172A] p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-4">
                    <div className="flex items-start gap-3">
                      <img
                        src={VERITAS_ASSETS.svg.aiFollowups}
                        alt=""
                        aria-hidden="true"
                        className="hidden h-12 w-12 shrink-0 rounded-lg sm:block"
                        referrerPolicy="no-referrer"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-[#7C3AED] dark:text-[#C4B5FD]" />
                          <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                            AI Follow-Up Clarifications
                          </h2>
                        </div>
                        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                          Checks your inputs for hidden gaps and suggests a few extra questions so the Internal Testing Reviewer has complete context.
                        </p>
                        <div className="mt-2 text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                          {effectiveAiStatus?.mode === 'disabled' ? (
                            <span className="text-[#64748B] dark:text-[#94A3B8]">
                              Follow-up suggestions are currently disabled — you can submit your request normally.
                            </span>
                        ) : effectiveAiStatus?.configured ? (
                          <span>
                            Ready
                            {!publicMode && aiStatus?.model ? (
                              <>
                                : <span className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">{aiStatus.model}</span>
                                {aiStatus.endpointHost ? ` (${aiStatus.endpointHost})` : ''}
                              </>
                            ) : null}{' '}
                            · up to {effectiveAiStatus.maxQuestions} follow-up questions
                          </span>
                        ) : effectiveAiStatus && !effectiveAiStatus.mockFallbackEnabled ? (
                          <span className="text-[#B91C1C] dark:text-[#FCA5A5]">
                            {publicMode
                              ? 'AI follow-up suggestions are temporarily unavailable — you can still submit your request normally.'
                              : `Not ready: missing ${
                                  !aiStatus?.endpointConfigured && !aiStatus?.model
                                    ? 'server endpoint and Admin model alias'
                                    : !aiStatus?.endpointConfigured
                                      ? 'server endpoint (LITELLM_BASE_URL)'
                                      : 'Admin model alias'
                                } (mock fallback is turned off in Admin settings).`}
                          </span>
                        ) : (
                          <span className="text-[#B45309] dark:text-[#FCD34D]">
                            Sample mode active: contextual follow-up questions
                            {effectiveAiStatus?.maxQuestions ? ` (up to ${effectiveAiStatus.maxQuestions})` : ''} are available while the live AI service is unconfigured.
                          </span>
                        )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {aiSession && (
                        <button
                          type="button"
                          onClick={() => {
                            setAiSession(null);
                            setAiAnswers({});
                          }}
                          className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80 whitespace-nowrap"
                        >
                          Clear
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={aiLoading || effectiveAiStatus?.mode === 'disabled'}
                        onClick={handleGenerateAiFollowUps}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap"
                      >
                        {aiLoading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Analyzing Inputs...
                          </>
                        ) : effectiveAiStatus?.mode === 'disabled' ? (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            Unavailable
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            {aiSession ? 'Regenerate Follow-Ups' : 'Generate Follow-Up Questions'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {aiError && (
                    <div className="mt-3 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                      {aiError}
                    </div>
                  )}

                  {aiSession && (
                    <div className="mt-4 space-y-4">
                      {aiSession.fallbackUsed && aiSession.fallbackReason && (
                        <div className="rounded-md border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 px-3.5 py-2.5 text-xs text-[#92400E] dark:text-[#FDE68A]">
                          <strong className="font-semibold text-[#78350F] dark:text-[#FDE68A]">Sample fallback:</strong>{' '}
                          {aiSession.fallbackReason}
                        </div>
                      )}

                      <div className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] px-4 py-3 text-xs text-[#334155] dark:text-[#CBD5E1]">
                        <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Reviewer Brief Preview:</span>{' '}
                        {aiSession.reviewerBrief}
                      </div>

                      <div className="space-y-3">
                        {aiSession.questions.map((fq, idx) => (
                          <div
                            key={fq.id}
                            className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-4"
                          >
                            <label className="block text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                              <span className="mr-1.5 font-mono text-xs text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                                Q{idx + 1}.
                              </span>
                              {fq.label}
                            </label>
                            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">{fq.reason}</p>

                            {fq.type === 'select' && fq.options ? (
                              <select
                                value={aiAnswers[fq.id] || ''}
                                onChange={(e) =>
                                  setAiAnswers((prev) => ({
                                    ...prev,
                                    [fq.id]: e.target.value,
                                  }))
                                }
                                className="mt-2.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                              >
                                <option value="">Select an option (optional)...</option>
                                {fq.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : fq.type === 'text' ? (
                              <input
                                type="text"
                                value={aiAnswers[fq.id] || ''}
                                onChange={(e) =>
                                  setAiAnswers((prev) => ({
                                    ...prev,
                                    [fq.id]: e.target.value,
                                  }))
                                }
                                placeholder={fq.placeholder || 'Optional answer for reviewer...'}
                                className="mt-2.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                              />
                            ) : (
                              <textarea
                                rows={2}
                                value={aiAnswers[fq.id] || ''}
                                onChange={(e) =>
                                  setAiAnswers((prev) => ({
                                    ...prev,
                                    [fq.id]: e.target.value,
                                  }))
                                }
                                placeholder={fq.placeholder || 'Optional answer for reviewer...'}
                                className="mt-2.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
                    <div>
                      <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                        Review Summary Before Submitting
                      </h2>
                      <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        Grouped by section — use Edit to jump straight back to any step.
                      </p>
                    </div>
                    <span className="font-mono text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                      {totalRequiredDone}/{totalRequired} required ready
                    </span>
                  </div>

                  {[
                    {
                      stepId: 0,
                      title: 'Application Identity & Basics',
                      icon: ClipboardList,
                      items: [
                        ...(publicMode
                          ? [{ id: 'contact', label: 'Contact', value: `${submitterName || '—'} · ${submitterEmail || '—'}`, isChild: false }]
                          : []),
                        { id: 'track', label: 'Track & Priority', value: `${getTrackMeta(category, orderedTracks).label} · ${priority}`, isChild: false },
                        { id: 'service', label: 'Title & Service', value: `${title || '—'} · ${applicationName || '—'} (${businessUnit || '—'})`, isChild: false },
                        { id: 'env', label: 'Environment & Release', value: `${environment || '—'} · Target ${targetReleaseDate}`, isChild: false },
                      ],
                    },
                    ...[
                      { stepId: 1, title: 'Scope & System Context', icon: Network, list: stepQuestions[1] || [] },
                      { stepId: 2, title: steps[2].title, icon: Target, list: stepQuestions[2] || [] },
                      { stepId: 3, title: 'Environment & Readiness', icon: ShieldCheck, list: stepQuestions[3] || [] },
                    ].map((group) => ({
                      stepId: group.stepId,
                      title: group.title,
                      icon: group.icon,
                      items: group.list.map((q) => {
                        const val = answers[q.id];
                        const display = Array.isArray(val)
                          ? val.join(' · ') || '—'
                          : typeof val === 'boolean'
                            ? val
                              ? 'Yes'
                              : 'No, gaps exist'
                            : typeof val === 'string' && val.trim()
                              ? val
                              : '—';
                        return { id: q.id, label: q.label, value: display, isChild: Boolean(q.condition) };
                      }),
                    })),
                  ].map((group) => {
                    const GroupIcon = group.icon;
                    const st = stepStats[group.stepId];
                    const complete = st && st.reqTotal > 0 && st.reqDone === st.reqTotal;
                    return (
                      <div
                        key={group.title}
                        className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC]/60 dark:bg-[#0B1120]/60 p-4"
                      >
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                            <GroupIcon className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
                            <span>{group.title}</span>
                            <span
                              className={`font-mono text-[10px] font-medium tabular-nums ${
                                complete
                                  ? 'text-[#15803D] dark:text-[#86EFAC]'
                                  : 'text-[#B45309] dark:text-[#FCD34D]'
                              }`}
                            >
                              ({st.reqDone}/{st.reqTotal} req)
                            </span>
                          </div>
                          {group.stepId !== 3 && (
                            <button
                              type="button"
                              onClick={() => handleJumpToStep(group.stepId)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              Edit
                            </button>
                          )}
                        </div>
                        {group.items.length === 0 ? (
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                            No active fields in this section.
                          </p>
                        ) : (
                          <dl className="divide-y divide-[#E2E8F0]/70 dark:divide-[#1E293B]/70 text-xs">
                            {group.items.map((item) => (
                              <div key={item.id} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3">
                                <dt className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                                  {item.isChild && (
                                    <CornerDownRight className="mr-1 inline h-3 w-3 text-[#1D4ED8] dark:text-[#60A5FA]" />
                                  )}
                                  {item.label}
                                </dt>
                                <dd className="whitespace-pre-line text-[#0F172A] dark:text-[#F1F5F9] sm:col-span-2">
                                  {item.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                    );
                  })}

                  {aiSession &&
                    aiSession.questions.some((fq) => (aiAnswers[fq.id] || '').trim().length > 0) && (
                      <div className="rounded-lg border border-[#DDD6FE] dark:border-[#5B21B6]/60 bg-[#F5F3FF]/50 dark:bg-[#2E1065]/25 p-4">
                        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#6D28D9] dark:text-[#C4B5FD]">
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>AI Follow-Up Clarifications</span>
                        </div>
                        <dl className="divide-y divide-[#DDD6FE]/70 dark:divide-[#5B21B6]/40 text-xs">
                          {aiSession.questions
                            .filter((fq) => (aiAnswers[fq.id] || '').trim().length > 0)
                            .map((fq) => (
                              <div key={fq.id} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3">
                                <dt className="font-medium text-[#5B21B6] dark:text-[#DDD6FE]">{fq.label}</dt>
                                <dd className="whitespace-pre-line text-[#0F172A] dark:text-[#F1F5F9] sm:col-span-2">
                                  {aiAnswers[fq.id]}
                                </dd>
                              </div>
                            ))}
                        </dl>
                      </div>
                    )}
                </section>
              </div>
            )}

            {/* Footer wizard navigation */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-6 py-4">
              <div>
                {step === 0 ? (
                  publicMode ? (
                    <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      Step 1 of 4
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onCancel}
                      className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80 whitespace-nowrap"
                    >
                      {previewMode ? 'Close Preview' : 'Cancel'}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={handleBack}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80 whitespace-nowrap"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                {step < 3 ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-5 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] whitespace-nowrap"
                  >
                    <span>Continue to {steps[step + 1].title}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : previewMode ? (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="rounded-md bg-[#0F172A] dark:bg-[#2563EB] px-5 py-2 text-sm font-medium text-white hover:bg-[#1E293B] dark:hover:bg-[#1D4ED8] whitespace-nowrap"
                  >
                    Finish Preview
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-5 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    {submitting
                      ? 'Submitting...'
                      : editingRequest
                        ? 'Resubmit Request'
                        : 'Submit Request'}
                  </button>
                )}
              </div>
            </div>
          </form>

          {/* Sticky Roadmap & Readiness Rail (Desktop) */}
          <aside className="hidden space-y-4 lg:sticky lg:top-20 lg:col-span-4 lg:block">
            <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Intake Progress</h2>
                <span className="font-mono text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                  {progressPct}%
                </span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
                {steps.map((s) => {
                  const stats = stepStats[s.id];
                  const isComplete = stats.reqTotal > 0 && stats.reqDone === stats.reqTotal;
                  const isCurrent = step === s.id;
                  return (
                    <div
                      key={s.id}
                      className={`h-1.5 rounded-full transition-colors ${
                        isComplete
                          ? 'bg-[#15803D] dark:bg-[#16A34A]'
                          : isCurrent
                            ? 'bg-[#1D4ED8] dark:bg-[#2563EB]'
                            : 'bg-[#E2E8F0] dark:bg-[#334155]'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="mt-4 space-y-1.5">
                {steps.map((s) => {
                  const isCurrent = step === s.id;
                  const stats = stepStats[s.id];
                  const isComplete = stats.reqTotal > 0 && stats.reqDone === stats.reqTotal;
                  const clickable = previewMode || s.id <= maxVisitedStep || s.id < step;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={!clickable}
                      onClick={() => handleJumpToStep(s.id)}
                      className={`flex w-full items-start gap-3 rounded-md border px-3 py-2.5 text-left transition-colors ${
                        isCurrent
                          ? 'border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-[#EFF6FF]/70 dark:bg-[#172554]/45'
                          : 'border-transparent hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80'
                      } ${clickable ? 'cursor-pointer' : 'cursor-not-allowed opacity-65'}`}
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                          isCurrent
                            ? 'bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                            : isComplete
                              ? 'bg-[#15803D] dark:bg-[#16A34A] text-white'
                              : 'bg-[#E2E8F0] dark:bg-[#334155] text-[#475569] dark:text-[#94A3B8]'
                        }`}
                      >
                        {isComplete && !isCurrent ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <s.icon className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                            {s.title}
                          </span>
                          <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
                            {stats.reqDone}/{stats.reqTotal}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-[#64748B] dark:text-[#94A3B8]">
                          {s.subtitle}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 space-y-1.5 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                <div className="flex items-center justify-between gap-2">
                  <span>Active track</span>
                  <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    {getTrackMeta(category, orderedTracks).shortLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span>Required fields</span>
                  <span className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                    {totalRequiredDone} of {totalRequired}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span>Follow-ups unlocked</span>
                  <span className="font-mono text-[#1D4ED8] dark:text-[#60A5FA]">
                    {unlockedConditionalCount} of {totalConditionalForTrack}
                  </span>
                </div>
                {settings.showSlaGuidance && (
                  <div className="flex items-center justify-between gap-2 tabular-nums">
                    <span>Triage SLA · Lead time</span>
                    <span className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                      {settings.triageSlaHours}h · {settings.standardLeadTimeDays}d
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
              <h2 className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">After You Submit</h2>
              <ol className="mt-3 space-y-2.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[11px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                    01
                  </span>
                  <span>
                    <strong className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">Internal Testing Reviewer</strong> checks scope, dependencies, and readiness.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[11px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                    02
                  </span>
                  <span>
                    <strong className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">Assigned Team Member</strong> coordinates with partner teams and tracks blockers.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[11px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                    03
                  </span>
                  <span>
                    <strong className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">Execution & Sign-Off</strong> publishes findings and release recommendation.
                  </span>
                </li>
              </ol>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
