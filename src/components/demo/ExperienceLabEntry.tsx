import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  FlaskConical,
  Loader2,
  Moon,
  Play,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { DemoCatalogResponse, DemoPersona } from '../../utils/api';
import { VERITAS_ASSETS } from '../ui/veritasAssets';
import { VeritasAssetImage } from '../ui/VeritasPrimitives';

interface ExperienceLabEntryProps {
  catalog: DemoCatalogResponse;
  theme: 'light' | 'dark';
  loading?: boolean;
  error?: string;
  onToggleTheme: () => void;
  onEnterDemo: (opts: { personaId: string; scenarioId: string; profile: string }) => void;
  onBackToPortal: () => void;
}

const PERSONA_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  submitter: Play,
  reviewer: ShieldCheck,
  team_member: Wrench,
  admin: Settings,
};

export function ExperienceLabEntry({
  catalog,
  theme,
  loading = false,
  error = '',
  onToggleTheme,
  onEnterDemo,
  onBackToPortal,
}: ExperienceLabEntryProps) {
  const [selectedScenario, setSelectedScenario] = useState(catalog.scenarios[0]?.id || 'healthy');
  const [selectedProfile, setSelectedProfile] = useState('standard');
  const [pendingPersona, setPendingPersona] = useState<string | null>(null);

  const handleSelect = (persona: DemoPersona) => {
    setPendingPersona(persona.id);
    onEnterDemo({
      personaId: persona.id,
      scenarioId: selectedScenario,
      profile: selectedProfile,
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--v-canvas)] text-[var(--v-text)] transition-colors duration-150">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[var(--v-border)] bg-[var(--v-surface)]/95 px-6 py-3 backdrop-blur-sm">
        <button
          type="button"
          onClick={onBackToPortal}
          className="inline-flex items-center gap-2 text-xs font-medium text-[var(--v-text-secondary)] hover:text-[var(--v-text)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Portal</span>
        </button>

        <div className="flex items-center gap-2 text-xs font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">
          <FlaskConical className="h-4 w-4" aria-hidden="true" />
          <span>DEMO ENVIRONMENT — Synthetic Data</span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="h-3.5 w-3.5 text-[#FCD34D]" aria-hidden="true" />
              <span>Light</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dark</span>
            </>
          )}
        </button>
      </header>

      <main className="mx-auto w-full max-w-[1280px] flex-1 space-y-8 px-6 py-8">
        <section className="overflow-hidden rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)]">
          <div className="grid grid-cols-1 items-center lg:grid-cols-12">
            <div className="space-y-4 p-8 lg:col-span-7 lg:p-10">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA]">
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>Explore. Experience. Understand.</span>
              </div>
              <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--v-text)] sm:text-4xl">
                Veritas Experience Lab
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-[var(--v-text-secondary)]">
                Launch an isolated, login-free sandbox pre-populated with 12 synthetic enterprise applications, 60 engineering requests, mock Jira &amp; Confluence evidence, and simulated AI insights. Switch personas anytime without losing your changes.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2 text-xs">
                <label className="flex items-center gap-2">
                  <span className="font-medium text-[var(--v-text-secondary)]">Scenario:</span>
                  <select
                    value={selectedScenario}
                    onChange={(e) => setSelectedScenario(e.target.value)}
                    className="rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text)]"
                  >
                    {catalog.scenarios.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.code}. {sc.title} — {sc.outcomeTag}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2">
                  <span className="font-medium text-[var(--v-text-secondary)]">Dataset:</span>
                  <select
                    value={selectedProfile}
                    onChange={(e) => setSelectedProfile(e.target.value)}
                    className="rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text)]"
                  >
                    {catalog.profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} ({p.appCount} apps · {p.requestCount} reqs)
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="relative h-56 w-full border-t border-[var(--v-border)] bg-[#EFF6FF] lg:col-span-5 lg:h-full lg:border-l lg:border-t-0 dark:bg-[#111C33]">
              <VeritasAssetImage
                src={VERITAS_ASSETS.intelHub}
                alt="Interactive engineering intelligence sandbox illustration"
                eager
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]">
            {error}
          </div>
        )}

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-semibold tracking-tight text-[var(--v-text)]">
                Choose a persona to enter immediately
              </h2>
              <p className="mt-0.5 text-xs text-[var(--v-text-secondary)]">
                Every persona shares your isolated visitor sandbox — no login or password required.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--v-text-muted)]">
              <Sparkles className="h-3.5 w-3.5 text-[#7C3AED] dark:text-[#A78BFA]" aria-hidden="true" />
              Demo AI — simulated responses
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {catalog.personas.map((persona) => {
              const Icon = PERSONA_ICON[persona.id] || UserCheck;
              const isStarting = loading && pendingPersona === persona.id;
              return (
                <div
                  key={persona.id}
                  className="flex flex-col justify-between rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)] p-5 transition-colors hover:border-[#2563EB]/60"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: persona.accent }}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--v-text-muted)]">
                        {persona.role}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-display text-base font-semibold text-[var(--v-text)]">
                        {persona.displayName}
                      </h3>
                      <p className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
                        {persona.name}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--v-text-secondary)]">
                        {persona.description}
                      </p>
                    </div>

                    <ul className="space-y-1.5 border-t border-[var(--v-border)] pt-3 text-[11px] text-[var(--v-text-secondary)]">
                      {persona.capabilities.map((cap) => (
                        <li key={cap} className="flex items-start gap-1.5">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#16A34A]" />
                          <span>{cap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 space-y-2.5 border-t border-[var(--v-border)] pt-3">
                    <p className="text-[11px] leading-snug text-[var(--v-text-muted)]">
                      <strong className="text-[var(--v-text-secondary)]">Try:</strong> {persona.suggestedJourney}
                    </p>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleSelect(persona)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                    >
                      {isStarting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Preparing Sandbox…</span>
                        </>
                      ) : (
                        <>
                          <span>Continue as {persona.shortLabel}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)] p-5">
          <h3 className="font-display text-sm font-semibold text-[var(--v-text)]">
            Selected scenario preview
          </h3>
          {(() => {
            const activeSc =
              catalog.scenarios.find((s) => s.id === selectedScenario) || catalog.scenarios[0];
            if (!activeSc) return null;
            return (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--v-text)]">
                    Scenario {activeSc.code}: {activeSc.title}
                  </div>
                  <p className="text-[var(--v-text-secondary)]">{activeSc.summary}</p>
                  <p className="text-[var(--v-text-muted)]">{activeSc.highlight}</p>
                </div>
                <span className="font-mono text-[11px] font-medium text-[#7C3AED] dark:text-[#C4B5FD]">
                  {activeSc.outcomeTag}
                </span>
              </div>
            );
          })()}
        </section>
      </main>
    </div>
  );
}
