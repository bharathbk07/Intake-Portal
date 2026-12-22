import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CornerDownLeft,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { IntakeRequest } from '../../types/portal';

export interface CommandAction {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  actions: CommandAction[];
  requests: IntakeRequest[];
  onSelectRequest: (requestId: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  density: 'comfortable' | 'compact';
  onToggleDensity: () => void;
}

export function CommandPalette({
  open,
  onClose,
  actions,
  requests,
  onSelectRequest,
  theme,
  onToggleTheme,
  density,
  onToggleDensity,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const items = useMemo<CommandAction[]>(() => {
    const q = query.trim().toLowerCase();

    const baseActions: CommandAction[] = [
      ...actions,
      {
        id: 'pref-theme',
        group: 'Preferences',
        label: theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme',
        subtitle: 'Appearance',
        keywords: 'dark light theme color mode',
        onSelect: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'pref-density',
        group: 'Preferences',
        label: density === 'compact' ? 'Switch to Comfortable density' : 'Switch to Compact density',
        subtitle: 'Layout spacing',
        keywords: 'compact comfortable density spacing',
        onSelect: () => {
          onToggleDensity();
          onClose();
        },
      },
    ];

    const requestActions: CommandAction[] = requests.slice(0, 60).map((req) => ({
      id: `req-${req.id}`,
      group: 'Requests',
      label: req.title || req.id,
      subtitle: `${req.id} · ${req.applicationName} · ${req.status.replace('_', ' ')}`,
      keywords: `${req.id} ${req.title} ${req.applicationName} ${req.submitterName} ${req.status}`,
      onSelect: () => {
        onSelectRequest(req.id);
        onClose();
      },
    }));

    const combined = [...baseActions, ...requestActions];
    if (!q) {
      return [...baseActions, ...requestActions.slice(0, 6)];
    }

    return combined.filter((item) => {
      const hay = `${item.label} ${item.subtitle || ''} ${item.keywords || ''} ${item.group}`.toLowerCase();
      return hay.includes(q);
    });
  }, [actions, density, onClose, onSelectRequest, onToggleDensity, onToggleTheme, query, requests, theme]);

  useEffect(() => {
    if (activeIndex >= items.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, items.length]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, items, onClose, open]);

  if (!open) return null;

  const grouped = items.reduce<Array<{ group: string; entries: Array<{ item: CommandAction; idx: number }> }>>(
    (acc, item, idx) => {
      let bucket = acc.find((b) => b.group === item.group);
      if (!bucket) {
        bucket = { group: item.group, entries: [] };
        acc.push(bucket);
      }
      bucket.entries.push({ item, idx });
      return acc;
    },
    [],
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <div className="v-animate-in w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--v-border-strong)] bg-[var(--v-surface)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--v-border)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--v-text-muted)]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to a workspace, search authorized requests, or change settings…"
            className="w-full bg-transparent text-sm text-[var(--v-text)] placeholder:text-[var(--v-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded-md p-1 text-[var(--v-text-muted)] hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[var(--v-text-muted)]">
              No matching workspaces or authorized requests for “{query}”.
            </div>
          ) : (
            grouped.map((bucket) => (
              <div key={bucket.group} className="mb-2 last:mb-0">
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--v-text-muted)]">
                  {bucket.group}
                </div>
                {bucket.entries.map(({ item, idx }) => {
                  const selected = idx === activeIndex;
                  const isTheme = item.id === 'pref-theme';
                  const isIntel = item.keywords?.includes('intelligence');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.onSelect}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                        selected
                          ? 'bg-[var(--v-primary-soft)] text-[var(--v-primary)]'
                          : 'text-[var(--v-text)] hover:bg-[var(--v-surface-muted)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {isTheme ? (
                          theme === 'dark' ? (
                            <Sun className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                          ) : (
                            <Moon className="h-3.5 w-3.5 shrink-0 text-[var(--v-text-muted)]" aria-hidden="true" />
                          )
                        ) : isIntel ? (
                          <Brain className="h-3.5 w-3.5 shrink-0 text-[#7C3AED] dark:text-[#A78BFA]" aria-hidden="true" />
                        ) : (
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--v-text-muted)]" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-medium">{item.label}</div>
                          {item.subtitle && (
                            <div className="truncate text-[11px] text-[var(--v-text-muted)]">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      {selected && (
                        <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 px-4 py-2 text-[11px] text-[var(--v-text-muted)]">
          <span>Use ↑ ↓ to navigate · Enter to open · Esc to close</span>
          <span className="font-mono">Ctrl/⌘ K</span>
        </div>
      </div>
    </div>
  );
}
