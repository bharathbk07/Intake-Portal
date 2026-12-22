import React from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  GitBranch,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { PortalSettings, TestCategory, TestTrack } from '../../types/portal';
import { getTrackVisual, VERITAS_ASSETS } from '../ui/veritasAssets';
import { VeritasAssetImage } from '../ui/VeritasPrimitives';

interface PublicLandingViewProps {
  settings: PortalSettings;
  tracks: TestTrack[];
  questionCount: number;
  aiAvailable?: boolean;
  onStartRequest: (trackId?: TestCategory) => void;
  onStaffSignIn: () => void;
  onExploreDemo?: () => void;
}

export function PublicLandingView({
  settings,
  tracks,
  questionCount,
  aiAvailable = false,
  onStartRequest,
  onStaffSignIn,
  onExploreDemo,
}: PublicLandingViewProps) {
  const primaryTracks = tracks.filter((t) => t.enabled !== false);

  return (
    <div className="v-animate-in space-y-10 pb-6">
      <section className="overflow-hidden rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)]">
        <div className="grid grid-cols-1 items-center gap-0 lg:grid-cols-12">
          <div className="space-y-5 p-8 sm:p-10 lg:col-span-6 lg:p-12">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quality, Performance, CADF &amp; Client Implementation Engineering</span>
            </div>

            <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--v-text)] sm:text-4xl lg:leading-[1.12]">
              Understand before you test.
            </h1>

            <p className="max-w-lg text-sm leading-relaxed text-[var(--v-text-secondary)] sm:text-[15px]">
              {settings.portalName} guides teams through structured intake for both testing and engineering — spanning End-to-End Quality Engineering, Performance Engineering, Resilience, Security, CADF, and Client Implementation.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onStartRequest(primaryTracks[0]?.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <span>Start Testing Request</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              {onExploreDemo && (
                <button
                  type="button"
                  onClick={onExploreDemo}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#C4B5FD] bg-[#F5F3FF] px-4 py-2.5 text-sm font-medium text-[#5B21B6] transition-colors hover:bg-[#EDE9FE] dark:border-[#6D28D9] dark:bg-[#2E1065]/50 dark:text-[#DDD6FE] dark:hover:bg-[#2E1065]/80"
                >
                  <FlaskConical className="h-4 w-4" aria-hidden="true" />
                  <span>Explore Interactive Demo</span>
                </button>
              )}
              <button
                type="button"
                onClick={onStaffSignIn}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-4 py-2.5 text-sm font-medium text-[var(--v-text)] transition-colors hover:bg-[var(--v-surface-muted)]"
              >
                <span>Internal Staff Sign In</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-xs text-[var(--v-text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#86EFAC]" aria-hidden="true" />
                No account required to submit
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                {primaryTracks.length} tracks
              </span>
              {questionCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{questionCount} guided questions</span>
                </>
              )}
              {aiAvailable && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#7C3AED] dark:text-[#A78BFA]">
                    <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                    Smart follow-ups available
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="relative h-64 w-full border-t border-[var(--v-border)] bg-[#EFF6FF] lg:col-span-6 lg:h-full lg:min-h-[380px] lg:border-l lg:border-t-0 dark:bg-[#111C33]">
            <VeritasAssetImage
              src={VERITAS_ASSETS.heroIntelligence}
              alt="Interconnected architectural intelligence layers representing Veritas NFT testing readiness"
              eager
              className="h-full w-full object-cover dark:opacity-90"
            />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-tight text-[var(--v-text)]">
              Choose a testing &amp; engineering track
            </h2>
            <p className="mt-1 text-sm text-[var(--v-text-secondary)]">
              Select the engagement scope that fits your release. Questions adapt automatically for both engineering build and validation needs.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {primaryTracks.map((track) => {
            const img = getTrackVisual(track.id, track.label);
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onStartRequest(track.id)}
                className="group flex flex-col overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)] text-left transition-colors hover:border-[#2563EB]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:hover:border-[#60A5FA]/60"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-[var(--v-border)] bg-[#F1F5F9] dark:bg-[#162033]">
                  <VeritasAssetImage
                    src={img}
                    alt={`${track.label} visual`}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] dark:opacity-90"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[var(--v-text)] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA]">
                      {track.label}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--v-text-secondary)]">
                      {track.description || 'Structured readiness intake with conditional follow-ups and reviewer triage.'}
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">
                    <span>Begin intake</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            icon: ClipboardList,
            title: '1. Guided intake',
            body: 'Answer only the questions that apply to your release through conditional branching tailored to your selected track.',
          },
          {
            icon: GitBranch,
            title: '2. Evidence-backed triage',
            body: 'Reviewers inspect your scope, verify readiness, and link approved application context before execution starts.',
          },
          {
            icon: ShieldCheck,
            title: '3. Coordinated execution',
            body: 'Assigned specialists track blockers, run testing milestones, and record clear sign-off verdicts in one place.',
          },
        ].map(({ icon: Icon, title, body }) => (
          <div key={title} className="v-card v-card-pad space-y-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--v-primary-soft)] text-[#2563EB] dark:text-[#60A5FA]">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
            <h3 className="font-display text-sm font-semibold text-[var(--v-text)]">{title}</h3>
            <p className="text-xs leading-relaxed text-[var(--v-text-secondary)]">{body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
