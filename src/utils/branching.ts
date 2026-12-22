import {
  BranchCondition,
  IntakeQuestion,
  IntakeRequest,
  QuestionSection,
  TestCategory,
} from '../types/portal';

/**
 * Evaluates a single branching condition against the current form answers.
 */
export function evaluateCondition(
  condition: BranchCondition | undefined,
  answers: Record<string, unknown>,
): boolean {
  if (!condition) return true;
  const raw = answers[condition.dependsOnQuestionId];
  const expected = (condition.value ?? '').trim();

  switch (condition.operator) {
    case 'is_true':
      return raw === true;
    case 'is_false':
      return raw === false;
    case 'equals':
      if (typeof raw === 'string') return raw === expected;
      if (Array.isArray(raw)) return raw.includes(expected);
      return false;
    case 'not_equals':
      if (raw === undefined || raw === null || raw === '') return false;
      if (typeof raw === 'string') return raw !== expected;
      if (Array.isArray(raw)) return !raw.includes(expected);
      return true;
    case 'includes':
      if (Array.isArray(raw)) return raw.includes(expected);
      if (typeof raw === 'string') return raw.toLowerCase().includes(expected.toLowerCase());
      return false;
    default:
      return true;
  }
}

/**
 * Determines whether a question is active for the given testing track and current answers.
 * Recursively checks parent visibility & conditions to avoid orphaned follow-ups.
 */
export function isQuestionActive(
  question: IntakeQuestion,
  allQuestions: IntakeQuestion[],
  category: TestCategory,
  answers: Record<string, unknown>,
  visited: Set<string> = new Set(),
): boolean {
  if (!question.isVisible) return false;
  if (question.categoryScope !== 'all' && question.categoryScope !== category) return false;
  if (!question.condition) return true;

  if (visited.has(question.id)) return true; // Cycle safety guard
  visited.add(question.id);

  const parent = allQuestions.find((q) => q.id === question.condition!.dependsOnQuestionId);
  if (!parent) {
    return evaluateCondition(question.condition, answers);
  }

  if (!isQuestionActive(parent, allQuestions, category, answers, visited)) {
    return false;
  }

  return evaluateCondition(question.condition, answers);
}

/**
 * Returns a plain-English label describing a branching operator and value.
 */
export function formatOperatorPhrase(condition: BranchCondition): string {
  switch (condition.operator) {
    case 'is_true':
      return 'is Yes';
    case 'is_false':
      return 'is No';
    case 'equals':
      return `is "${condition.value ?? ''}"`;
    case 'not_equals':
      return `is not "${condition.value ?? ''}"`;
    case 'includes':
      return `includes "${condition.value ?? ''}"`;
    default:
      return '';
  }
}

export function describeCondition(
  condition: BranchCondition | undefined,
  allQuestions: IntakeQuestion[],
): string {
  if (!condition) return 'Always shown';
  const parent = allQuestions.find((q) => q.id === condition.dependsOnQuestionId);
  const parentLabel = parent ? `"${parent.label}"` : 'previous question';
  return `When ${parentLabel} ${formatOperatorPhrase(condition)}`;
}

export function getShortConditionEdge(condition: BranchCondition): string {
  return formatOperatorPhrase(condition);
}

/**
 * Detects whether setting parentId as the parent of questionId would create a cycle.
 */
export function wouldCreateCycle(
  questionId: string,
  candidateParentId: string,
  allQuestions: IntakeQuestion[],
): boolean {
  if (questionId === candidateParentId) return true;
  let cursor: string | undefined = candidateParentId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === questionId) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    const node = allQuestions.find((q) => q.id === cursor);
    cursor = node?.condition?.dependsOnQuestionId;
  }
  return false;
}

export function getEligibleParentQuestions(
  questionId: string | null,
  categoryScope: 'all' | TestCategory,
  allQuestions: IntakeQuestion[],
): IntakeQuestion[] {
  const branchableTypes = new Set(['select', 'multiselect', 'boolean', 'text', 'number']);
  return [...allQuestions]
    .filter((q) => {
      if (questionId && wouldCreateCycle(questionId, q.id, allQuestions)) return false;
      if (!branchableTypes.has(q.type)) return false;
      if (categoryScope === 'all') return q.categoryScope === 'all';
      return q.categoryScope === 'all' || q.categoryScope === categoryScope;
    })
    .sort((a, b) => a.order - b.order);
}

export interface BranchNode {
  question: IntakeQuestion;
  children: BranchNode[];
}

/**
 * Builds a branching tree of questions scoped to a given track (or all tracks).
 */
export function buildBranchForest(
  allQuestions: IntakeQuestion[],
  trackFilter: 'all' | TestCategory,
): BranchNode[] {
  const scoped = [...allQuestions]
    .filter((q) => {
      if (trackFilter === 'all') return true;
      return q.categoryScope === 'all' || q.categoryScope === trackFilter;
    })
    .sort((a, b) => a.order - b.order);

  const scopedIds = new Set(scoped.map((q) => q.id));
  const childrenMap = new Map<string, IntakeQuestion[]>();

  for (const q of scoped) {
    const parentId = q.condition?.dependsOnQuestionId;
    if (parentId && scopedIds.has(parentId)) {
      const list = childrenMap.get(parentId) || [];
      list.push(q);
      childrenMap.set(parentId, list);
    }
  }

  const buildNode = (q: IntakeQuestion, visited: Set<string>): BranchNode => {
    if (visited.has(q.id)) return { question: q, children: [] };
    const nextVisited = new Set(visited);
    nextVisited.add(q.id);
    const kids = (childrenMap.get(q.id) || []).map((child) => buildNode(child, nextVisited));
    return { question: q, children: kids };
  };

  const roots = scoped.filter(
    (q) => !q.condition || !scopedIds.has(q.condition.dependsOnQuestionId),
  );

  return roots.map((r) => buildNode(r, new Set()));
}

export interface RequestBranchTraceItem {
  question: IntakeQuestion;
  status: 'shown' | 'skipped' | 'hidden_admin';
  reason: string;
  answer: unknown;
  depth: number;
}

export function computeRequestBranchTrace(
  request: IntakeRequest,
  allQuestions: IntakeQuestion[],
): RequestBranchTraceItem[] {
  const relevant = [...allQuestions]
    .filter((q) => q.categoryScope === 'all' || q.categoryScope === request.category)
    .sort((a, b) => a.order - b.order);

  const getDepth = (q: IntakeQuestion, seen = new Set<string>()): number => {
    if (!q.condition || seen.has(q.id)) return 0;
    seen.add(q.id);
    const parent = relevant.find((p) => p.id === q.condition!.dependsOnQuestionId);
    if (!parent) return 0;
    return 1 + getDepth(parent, seen);
  };

  return relevant.map((q) => {
    const depth = getDepth(q);
    if (!q.isVisible) {
      return {
        question: q,
        status: 'hidden_admin' as const,
        reason: 'Hidden globally by Admin',
        answer: request.answers[q.id],
        depth,
      };
    }

    if (!q.condition) {
      return {
        question: q,
        status: 'shown' as const,
        reason: 'Always displayed for this track',
        answer: request.answers[q.id],
        depth,
      };
    }

    const active = isQuestionActive(q, allQuestions, request.category, request.answers);
    const parent = allQuestions.find((p) => p.id === q.condition!.dependsOnQuestionId);
    const parentLabel = parent ? `"${parent.label}"` : 'previous question';
    const conditionText = `${parentLabel} ${formatOperatorPhrase(q.condition)}`;

    if (active) {
      return {
        question: q,
        status: 'shown' as const,
        reason: `Triggered because ${conditionText}`,
        answer: request.answers[q.id],
        depth,
      };
    }

    const parentVal = parent ? request.answers[parent.id] : undefined;
    const parentAnswered =
      parentVal !== undefined &&
      parentVal !== '' &&
      !(Array.isArray(parentVal) && parentVal.length === 0);

    return {
      question: q,
      status: 'skipped' as const,
      reason: parentAnswered
        ? `Skipped — ${conditionText} was not matched`
        : `Skipped — ${parentLabel} was not answered / skipped`,
      answer: undefined,
      depth,
    };
  });
}

export const SECTION_ORDER: QuestionSection[] = [
  'system_context',
  'nfr_targets',
  'environment_readiness',
  'custom',
];
