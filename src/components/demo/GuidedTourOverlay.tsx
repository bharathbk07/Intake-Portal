import React from 'react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';

export interface TourStep {
  title: string;
  body: string;
  personaId?: 'submitter' | 'reviewer' | 'team_member' | 'admin';
  view?: 'dashboard' | 'intelligence' | 'new_request';
}

export interface TourDefinition {
  id: string;
  label: string;
  duration: string;
  steps: TourStep[];
}

export const DEMO_TOURS: TourDefinition[] = [
  {
    id: 'quick',
    label: 'Quick Overview',
    duration: '~2 min',
    steps: [
      {
        title: 'Welcome to Veritas Experience Lab',
        body: 'Everything here runs inside your isolated visitor sandbox with 12 synthetic enterprise applications and zero production data.',
      },
      {
        title: 'Role-Based Triage Queue',
        body: 'As NFT Reviewer, inspect incoming requests across list, Kanban board, and table views, then assign engineers with one click.',
        personaId: 'reviewer',
        view: 'dashboard',
      },
      {
        title: 'Application Intelligence & Topology',
        body: 'Explore evidence-backed architecture diagrams, NFR compliance, risks, and mock Jira/Confluence source documents.',
        personaId: 'team_member',
        view: 'intelligence',
      },
      {
        title: 'Platform Governance',
        body: 'Switch to Administrator to explore testing tracks, Form Builder, simulated integrations, and sandbox audit history.',
        personaId: 'admin',
        view: 'dashboard',
      },
    ],
  },
  {
    id: 'leadership',
    label: 'Leadership Demo',
    duration: '~5 min',
    steps: [
      {
        title: 'Portfolio Visibility',
        body: 'Use Presentation Mode in the top bar for stakeholder readouts showing real sandbox counts across all 6 engineering tracks.',
        personaId: 'admin',
        view: 'dashboard',
      },
      {
        title: 'AI-Assisted Understanding',
        body: 'Veritas correlates tickets, architecture docs, and historical runs so teams spot risks before testing starts. All demo AI outputs are labeled simulated.',
        personaId: 'reviewer',
        view: 'intelligence',
      },
      {
        title: 'Structured Intake to Sign-Off',
        body: 'Submitters complete guided questionnaires with conditional branching — eliminating back-and-forth clarifications.',
        personaId: 'submitter',
        view: 'dashboard',
      },
    ],
  },
  {
    id: 'engineering',
    label: 'Engineering Demo',
    duration: '~10 min',
    steps: [
      {
        title: 'Guided Intake + Fill Sample Answers',
        body: 'Open New Request and click "Fill Sample Answers" to populate track-specific fields and Demo AI follow-ups, then submit.',
        personaId: 'submitter',
        view: 'new_request',
      },
      {
        title: 'Triage & Assign to Engineer',
        body: 'Switch to NFT Reviewer and assign your new request to Elena Vance. It appears immediately in her workspace.',
        personaId: 'reviewer',
        view: 'dashboard',
      },
      {
        title: 'Run Simulated Intelligence Sync',
        body: 'Open any application in the Registry and trigger Refresh to run the staged pipeline against mock Jira & Confluence.',
        personaId: 'team_member',
        view: 'intelligence',
      },
    ],
  },
  {
    id: 'architecture',
    label: 'Technical Architecture Demo',
    duration: '~5 min',
    steps: [
      {
        title: 'Zero Trust Sandbox Isolation',
        body: 'Demo sessions use HMAC-signed short-lived vlab_ tokens rejected by enterprise endpoints; each visitor has an isolated sandbox.',
        personaId: 'admin',
        view: 'dashboard',
      },
      {
        title: 'Virtual Clock & Freshness',
        body: 'Click "+1d" in the Demo Bar to advance the sandbox clock and watch Application Intelligence profiles transition to stale.',
        personaId: 'admin',
        view: 'intelligence',
      },
    ],
  },
];

interface GuidedTourOverlayProps {
  tour: TourDefinition | null;
  stepIndex: number;
  onSelectTour: (tourId: string) => void;
  onStepChange: (nextIndex: number) => void;
  onClose: () => void;
}

export function GuidedTourOverlay({
  tour,
  stepIndex,
  onSelectTour,
  onStepChange,
  onClose,
}: GuidedTourOverlayProps) {
  if (!tour) return null;
  const step = tour.steps[stepIndex] || tour.steps[0];
  const isLast = stepIndex >= tour.steps.length - 1;

  return (
    <aside
      aria-label="Guided product tour"
      className="fixed bottom-5 right-5 z-50 w-[min(92vw,380px)] rounded-2xl border border-[#C4B5FD] bg-[var(--v-surface)] p-4 shadow-2xl dark:border-[#6D28D9]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">
          <Compass className="h-4 w-4" aria-hidden="true" />
          <select
            aria-label="Choose guided tour"
            value={tour.id}
            onChange={(e) => onSelectTour(e.target.value)}
            className="rounded border border-[var(--v-border)] bg-[var(--v-surface-muted)] px-1.5 py-0.5 text-xs font-semibold text-[var(--v-text)]"
          >
            {DEMO_TOURS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} ({t.duration})
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Exit guided tour"
          className="rounded p-1 text-[var(--v-text-muted)] hover:bg-[var(--v-surface-muted)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 space-y-1.5">
        <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--v-text-muted)]">
          Step {stepIndex + 1} of {tour.steps.length}
        </div>
        <h3 className="font-display text-sm font-semibold text-[var(--v-text)]">{step.title}</h3>
        <p className="text-xs leading-relaxed text-[var(--v-text-secondary)]">{step.body}</p>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--v-border)] pt-3">
        <button
          type="button"
          disabled={stepIndex === 0}
          onClick={() => onStepChange(stepIndex - 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--v-border-strong)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text)] disabled:opacity-40"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back
        </button>

        <div className="flex items-center gap-1">
          {tour.steps.map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 rounded-full transition-all ${
                idx === stepIndex ? 'w-4 bg-[#7C3AED]' : 'w-1.5 bg-[var(--v-border-strong)]'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => (isLast ? onClose() : onStepChange(stepIndex + 1))}
          className="inline-flex items-center gap-1 rounded-lg bg-[#6D28D9] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#5B21B6]"
        >
          <span>{isLast ? 'Finish' : 'Next'}</span>
          {!isLast && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      </div>
    </aside>
  );
}
