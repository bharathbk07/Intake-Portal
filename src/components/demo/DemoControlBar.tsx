import React, { useState } from 'react';
import {
  Clock,
  Compass,
  FlaskConical,
  LogOut,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import { DemoPersona, DemoScenario } from '../../utils/api';

interface DemoControlBarProps {
  personas: DemoPersona[];
  scenarios: DemoScenario[];
  activePersona: DemoPersona;
  activeScenarioId: string;
  virtualClockOffsetDays: number;
  presentationMode: boolean;
  busy?: boolean;
  onSwitchPersona: (personaId: string) => void;
  onSwitchScenario: (scenarioId: string) => void;
  onAdvanceClock: () => void;
  onStartTour: (tourId: string) => void;
  onTogglePresentation: () => void;
  onReset: () => void;
  onExit: () => void;
}

export function DemoControlBar({
  personas,
  scenarios,
  activePersona,
  activeScenarioId,
  virtualClockOffsetDays,
  presentationMode,
  busy = false,
  onSwitchPersona,
  onSwitchScenario,
  onAdvanceClock,
  onStartTour,
  onTogglePresentation,
  onReset,
  onExit,
}: DemoControlBarProps) {
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'reset' }
    | { kind: 'scenario'; scenarioId: string; title: string }
    | null
  >(null);

  return (
    <div
      role="region"
      aria-label="Veritas Experience Lab control bar"
      className="sticky top-0 z-40 border-b border-[#DDD6FE] bg-[#F5F3FF] px-4 py-2 text-[#4C1D95] dark:border-[#5B21B6]/70 dark:bg-[#1E1338] dark:text-[#DDD6FE]"
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-semibold tracking-tight">
            <FlaskConical className="h-3.5 w-3.5 text-[#7C3AED] dark:text-[#C4B5FD]" aria-hidden="true" />
            <span>DEMO ENVIRONMENT</span>
            <span className="hidden font-normal opacity-80 sm:inline">— Synthetic Data</span>
          </span>

          <span className="hidden opacity-40 sm:inline">|</span>

          <label className="inline-flex items-center gap-1.5">
            <span className="hidden font-medium opacity-80 md:inline">Persona:</span>
            <select
              aria-label="Switch demo persona"
              value={activePersona.id}
              disabled={busy}
              onChange={(e) => onSwitchPersona(e.target.value)}
              className="rounded-md border border-[#C4B5FD] bg-white px-2 py-1 text-xs font-medium text-[#1E1B4B] dark:border-[#6D28D9] dark:bg-[#0F172A] dark:text-white"
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName} ({p.name})
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5">
            <span className="hidden font-medium opacity-80 lg:inline">Scenario:</span>
            <select
              aria-label="Switch demo scenario"
              value={activeScenarioId}
              disabled={busy}
              onChange={(e) => {
                const sc = scenarios.find((s) => s.id === e.target.value);
                if (sc && sc.id !== activeScenarioId) {
                  setConfirmAction({ kind: 'scenario', scenarioId: sc.id, title: `${sc.code}. ${sc.title}` });
                }
              }}
              className="max-w-[190px] rounded-md border border-[#C4B5FD] bg-white px-2 py-1 text-xs font-medium text-[#1E1B4B] dark:border-[#6D28D9] dark:bg-[#0F172A] dark:text-white"
            >
              {scenarios.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.code}. {sc.shortTitle}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onStartTour('quick')}
            className="inline-flex items-center gap-1 rounded-md border border-[#C4B5FD] bg-white/80 px-2 py-1 font-medium text-[#4C1D95] hover:bg-white dark:border-[#6D28D9] dark:bg-[#2E1065]/60 dark:text-[#EDE9FE]"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Tours</span>
          </button>

          <button
            type="button"
            disabled={busy}
            title="Advance virtual sandbox clock by +1 day to simulate stale knowledge"
            onClick={onAdvanceClock}
            className="inline-flex items-center gap-1 rounded-md border border-[#C4B5FD] bg-white/80 px-2 py-1 font-mono text-[11px] font-medium text-[#4C1D95] hover:bg-white dark:border-[#6D28D9] dark:bg-[#2E1065]/60 dark:text-[#EDE9FE]"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>+1d{virtualClockOffsetDays > 0 ? ` (+${virtualClockOffsetDays})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={onTogglePresentation}
            aria-pressed={presentationMode}
            title="Toggle Presentation Mode"
            className="inline-flex items-center gap-1 rounded-md border border-[#C4B5FD] bg-white/80 px-2 py-1 font-medium text-[#4C1D95] hover:bg-white dark:border-[#6D28D9] dark:bg-[#2E1065]/60 dark:text-[#EDE9FE]"
          >
            {presentationMode ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{presentationMode ? 'Exit Present' : 'Present'}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmAction({ kind: 'reset' })}
            className="inline-flex items-center gap-1 rounded-md border border-[#C4B5FD] bg-white/80 px-2 py-1 font-medium text-[#4C1D95] hover:bg-white dark:border-[#6D28D9] dark:bg-[#2E1065]/60 dark:text-[#EDE9FE]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1 rounded-md bg-[#5B21B6] px-2.5 py-1 font-medium text-white hover:bg-[#4C1D95]"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
      </div>

      {confirmAction && (
        <div className="mx-auto mt-2 flex max-w-[1440px] flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] dark:border-[#B45309] dark:bg-[#451A03] dark:text-[#FDE68A]">
          <span>
            {confirmAction.kind === 'reset'
              ? 'Reset your Experience Lab sandbox back to its seeded baseline? Your unsaved sandbox edits will be cleared.'
              : `Load Scenario "${confirmAction.title}"? This replaces your current sandbox data with the scenario dataset.`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="rounded border border-current px-2.5 py-1 font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmAction.kind === 'reset') onReset();
                else onSwitchScenario(confirmAction.scenarioId);
                setConfirmAction(null);
              }}
              className="rounded bg-[#B45309] px-2.5 py-1 font-medium text-white hover:bg-[#92400E]"
            >
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
