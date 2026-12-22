import React from 'react';
import {
  AlignLeft,
  ArrowRight,
  Calendar,
  CheckSquare,
  ChevronRight,
  CircleDot,
  Cpu,
  FileCheck2,
  Gauge,
  Hash,
  Layers,
  Lock,
  Shield,
  ShieldCheck,
  ToggleLeft,
  Type,
  Users,
  Workflow,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { VERITAS_ASSETS } from './veritasAssets';
import { VeritasAssetImage } from './VeritasPrimitives';

export function getTrackIcon(trackKey: string, label?: string): LucideIcon {
  const key = trackKey.trim().toLowerCase();
  if (key === 'performance') return Gauge;
  if (key === 'resilience') return Zap;
  if (key === 'security') return ShieldCheck;
  if (key === 'cadf') return FileCheck2;
  if (key === 'client_implementation') return Users;
  if (key === 'e2e') return Workflow;

  const hay = `${key} ${label || ''}`.toLowerCase();
  if (hay.includes('cadf')) return FileCheck2;
  if (hay.includes('sec') || hay.includes('auth') || hay.includes('pen') || hay.includes('vuln')) return ShieldCheck;
  if (hay.includes('client') || hay.includes('impl') || hay.includes('onboard')) return Users;
  if (hay.includes('resil') || hay.includes('chaos') || hay.includes('fail') || hay.includes('dr')) return Zap;
  if (hay.includes('perf') || hay.includes('load') || hay.includes('stress')) return Gauge;
  if (hay.includes('e2e') || hay.includes('end-to-end') || hay.includes('quality') || hay.includes('func')) return Workflow;
  if (hay.includes('audit') || hay.includes('compl')) return FileCheck2;
  return Layers;
}

export function getTrackAccent(trackKey: string, label?: string): string {
  const key = trackKey.trim().toLowerCase();
  if (key === 'performance') return '#7C3AED';
  if (key === 'resilience') return '#0D9488';
  if (key === 'security') return '#DC2626';
  if (key === 'cadf') return '#0284C7';
  if (key === 'client_implementation') return '#059669';
  if (key === 'e2e') return '#2563EB';

  const hay = `${key} ${label || ''}`.toLowerCase();
  if (hay.includes('cadf')) return '#0284C7';
  if (hay.includes('sec') || hay.includes('pen')) return '#DC2626';
  if (hay.includes('client') || hay.includes('impl')) return '#059669';
  if (hay.includes('resil') || hay.includes('chaos')) return '#0D9488';
  if (hay.includes('perf') || hay.includes('load')) return '#7C3AED';
  if (hay.includes('audit')) return '#0284C7';
  return '#2563EB';
}

export function getQuestionTypeIcon(type: string): LucideIcon {
  switch (type) {
    case 'textarea':
      return AlignLeft;
    case 'number':
      return Hash;
    case 'date':
      return Calendar;
    case 'select':
      return CircleDot;
    case 'multiselect':
      return CheckSquare;
    case 'boolean':
      return ToggleLeft;
    default:
      return Type;
  }
}

export function SectionVisualBanner({
  imageSrc,
  imageAlt,
  kicker,
  title,
  description,
  icon: Icon,
  meta,
}: {
  imageSrc: string;
  imageAlt: string;
  kicker?: string;
  title: string;
  description: string;
  icon: LucideIcon;
  meta?: React.ReactNode;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)]">
      <div className="grid grid-cols-1 items-stretch sm:grid-cols-12">
        <div className="relative z-10 flex flex-col justify-center p-5 sm:col-span-7">
          {kicker && (
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{kicker}</span>
            </div>
          )}
          <h2 className="mt-1 font-display text-lg font-semibold tracking-tight text-[var(--v-text)]">
            {title}
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--v-text-secondary)]">
            {description}
          </p>
          {meta && <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-[var(--v-text-muted)]">{meta}</div>}
        </div>
        <div className="relative h-32 w-full border-t border-[var(--v-border)] bg-[#F4F7FC] sm:col-span-5 sm:h-auto sm:min-h-[124px] sm:border-l sm:border-t-0 dark:bg-[#111C33]">
          <VeritasAssetImage
            src={imageSrc}
            alt={imageAlt}
            className="h-full w-full object-cover object-right dark:opacity-90"
          />
        </div>
      </div>
    </div>
  );
}

export function SourceSystemIcon({ system, size = 18 }: { system: 'jira' | 'confluence' | string; size?: number }) {
  const isConfluence = system.toLowerCase().includes('conf');
  return (
    <img
      src={isConfluence ? VERITAS_ASSETS.svg.confluenceSource : VERITAS_ASSETS.svg.jiraSource}
      alt={isConfluence ? 'Confluence' : 'Jira'}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className="shrink-0 rounded"
      style={{ width: size, height: size }}
    />
  );
}

export function CoverageRing({
  percent,
  size = 76,
  stroke = 7,
  label = 'Coverage',
}: {
  percent: number;
  size?: number;
  stroke?: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const color = clamped >= 75 ? '#16A34A' : clamped >= 40 ? '#2563EB' : '#D97706';

  return (
    <div className="flex items-center gap-3" role="img" aria-label={`${label}: ${clamped}%`}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-[#E2E8F0] dark:text-[#1E293B]"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-mono text-sm font-semibold text-[var(--v-text)] tabular-nums">
          {clamped}%
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[var(--v-text)]">{label}</div>
        <div className="text-[11px] text-[var(--v-text-muted)]">
          Based on documented evidence criteria
        </div>
      </div>
    </div>
  );
}

export function SeverityBreakdownBar({
  findings,
}: {
  findings: { critical: number; high: number; medium: number; low: number };
}) {
  const total = findings.critical + findings.high + findings.medium + findings.low;
  const parts = [
    { key: 'critical', label: 'Critical', count: findings.critical, color: '#DC2626' },
    { key: 'high', label: 'High', count: findings.high, color: '#EA580C' },
    { key: 'medium', label: 'Medium', count: findings.medium, color: '#D97706' },
    { key: 'low', label: 'Low', count: findings.low, color: '#2563EB' },
  ];

  return (
    <div className="space-y-2">
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--v-surface-muted)]"
        role="img"
        aria-label={`Findings: ${findings.critical} critical, ${findings.high} high, ${findings.medium} medium, ${findings.low} low`}
      >
        {total > 0 &&
          parts
            .filter((p) => p.count > 0)
            .map((p) => (
              <div
                key={p.key}
                style={{ width: `${(p.count / total) * 100}%`, backgroundColor: p.color }}
                title={`${p.label}: ${p.count}`}
                className="h-full"
              />
            ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--v-text-secondary)]">
        {parts.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1.5 tabular-nums">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} aria-hidden="true" />
            <span>{p.label}:</span>
            <strong className="font-mono font-semibold text-[var(--v-text)]">{p.count}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export function IntegrationTopologyDiagram({
  liteLlmState,
  jiraEnabled,
  jiraCount,
  confluenceEnabled,
  confluenceCount,
  mcpMode,
}: {
  liteLlmState: 'connected' | 'disabled' | 'fallback';
  jiraEnabled: boolean;
  jiraCount: number;
  confluenceEnabled: boolean;
  confluenceCount: number;
  mcpMode: string;
}) {
  const nodes = [
    {
      id: 'jira',
      title: 'Jira MCP',
      sub: jiraEnabled ? `${jiraCount} connection${jiraCount === 1 ? '' : 's'}` : 'Disabled',
      tone: jiraEnabled ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[var(--v-text-muted)]',
      icon: <SourceSystemIcon system="jira" size={22} />,
    },
    {
      id: 'confluence',
      title: 'Confluence MCP',
      sub: confluenceEnabled ? `${confluenceCount} connection${confluenceCount === 1 ? '' : 's'}` : 'Disabled',
      tone: confluenceEnabled ? 'text-[#0D9488] dark:text-[#5EEAD4]' : 'text-[var(--v-text-muted)]',
      icon: <SourceSystemIcon system="confluence" size={22} />,
    },
    {
      id: 'litellm',
      title: 'LiteLLM Gateway',
      sub:
        liteLlmState === 'connected'
          ? 'Live endpoint configured'
          : liteLlmState === 'disabled'
            ? 'Disabled'
            : 'Fallback / not configured',
      tone:
        liteLlmState === 'connected'
          ? 'text-[#15803D] dark:text-[#86EFAC]'
          : liteLlmState === 'disabled'
            ? 'text-[var(--v-text-muted)]'
            : 'text-[#B45309] dark:text-[#FCD34D]',
      icon: (
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F5F3FF] text-[#7C3AED] dark:bg-[#2E1065]/60 dark:text-[#C4B5FD]">
          <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      ),
    },
  ];

  return (
    <div className="v-card overflow-hidden">
      <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
        <div className="flex flex-col justify-center space-y-4 p-5 lg:col-span-7">
          <div>
            <h2 className="font-display text-sm font-semibold text-[var(--v-text)]">
              Live Integration &amp; Authorization Flow
            </h2>
            <p className="mt-0.5 text-xs text-[var(--v-text-muted)]">
              Read-only MCP mode: <span className="font-mono text-[var(--v-text)]">{mcpMode.replace(/_/g, ' ')}</span> · Secret values remain server-side only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface-muted)]/60 px-3 py-2 text-xs font-semibold text-[var(--v-text)]">
              <Shield className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>Veritas NFT</span>
            </div>
            <ChevronRight className="h-4 w-4 text-[var(--v-text-muted)]" aria-hidden="true" />
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] px-2.5 py-2 text-[11px] font-medium text-[var(--v-text-secondary)]">
              <Lock className="h-3.5 w-3.5 text-[#0D9488]" aria-hidden="true" />
              <span>Fail-Closed Gate</span>
            </div>
            <ArrowRight className="h-4 w-4 text-[var(--v-text-muted)]" aria-hidden="true" />
            <div className="grid flex-1 min-w-[210px] grid-cols-1 gap-2 sm:grid-cols-3">
              {nodes.map((n) => (
                <div
                  key={n.id}
                  className="flex items-center gap-2 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] px-2.5 py-2"
                >
                  {n.icon}
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-[var(--v-text)]">{n.title}</div>
                    <div className={`truncate text-[10px] font-medium ${n.tone}`}>{n.sub}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="relative h-40 border-t border-[var(--v-border)] bg-[#F4F7FC] lg:col-span-5 lg:h-auto lg:min-h-[150px] lg:border-l lg:border-t-0 dark:bg-[#111C33]">
          <VeritasAssetImage
            src={VERITAS_ASSETS.integrationsBridge}
            alt="Enterprise gateway prism connecting Jira, Confluence, and LiteLLM"
            className="h-full w-full object-cover dark:opacity-90"
          />
        </div>
      </div>
    </div>
  );
}
