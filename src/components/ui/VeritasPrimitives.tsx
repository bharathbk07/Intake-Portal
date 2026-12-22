import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';

interface VeritasAssetImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  aspectClass?: string;
  eager?: boolean;
}

export function VeritasAssetImage({
  src,
  alt,
  className = '',
  fallbackClassName = '',
  aspectClass = '',
  eager = false,
}: VeritasAssetImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-gradient-to-br from-[#EFF6FF] via-[#F1F5F9] to-[#F0FDFA] dark:from-[#172554]/50 dark:via-[#0F172A] dark:to-[#134E4A]/30 ${aspectClass} ${fallbackClassName}`}
      >
        <div className="h-10 w-10 rounded-full border border-[#CBD5E1] bg-white/70 dark:border-[#334155] dark:bg-[#1E293B]/60" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${aspectClass} ${className}`}
    />
  );
}

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function SectionHeader({ title, subtitle, actions }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--v-text)]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--v-text-secondary)]">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

interface EmptyStateProps {
  imageSrc?: string;
  imageAlt?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({
  imageSrc,
  imageAlt = '',
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="v-card flex flex-col items-center justify-center px-6 py-12 text-center">
      {imageSrc && (
        <div className="mb-4 overflow-hidden rounded-xl border border-[var(--v-border)] bg-[#F8FAFC] dark:bg-[#162033]">
          <VeritasAssetImage
            src={imageSrc}
            alt={imageAlt}
            className="h-28 w-36 object-cover dark:opacity-90"
          />
        </div>
      )}
      <h3 className="font-display text-base font-semibold text-[var(--v-text)]">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--v-text-muted)]">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className = 'h-24 w-full' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-muted)] ${className}`}
    />
  );
}

export interface DistributionSegment {
  key: string;
  label: string;
  count: number;
  color: string;
}

export function DistributionBar({
  segments,
  total,
  label,
}: {
  segments: DistributionSegment[];
  total: number;
  label: string;
}) {
  const safeTotal = Math.max(0, total);
  return (
    <div className="space-y-2.5" aria-label={label}>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--v-surface-muted)]">
        {safeTotal === 0 ? (
          <div className="h-full w-full bg-[var(--v-border)]" />
        ) : (
          segments
            .filter((s) => s.count > 0)
            .map((s) => {
              const pct = (s.count / safeTotal) * 100;
              return (
                <div
                  key={s.key}
                  style={{ width: `${pct}%`, backgroundColor: s.color }}
                  title={`${s.label}: ${s.count}`}
                  className="h-full transition-[width] duration-300 first:rounded-l-full last:rounded-r-full"
                />
              );
            })
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--v-text-secondary)]">
        {segments.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: s.color }}
              aria-hidden="true"
            />
            <span>{s.label}</span>
            <span className="font-mono text-[11px] font-medium text-[var(--v-text)] tabular-nums">
              {s.count}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function CapacityBar({
  name,
  role,
  activeCount,
  completedCount,
  maxActive,
}: {
  name: string;
  role: string;
  activeCount: number;
  completedCount: number;
  maxActive: number;
}) {
  const denom = Math.max(1, maxActive);
  const pct = Math.min(100, Math.round((activeCount / denom) * 100));
  const tone =
    activeCount >= 5 ? '#DC2626' : activeCount >= 3 ? '#D97706' : '#0D9488';

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <div className="min-w-0 truncate">
          <span className="font-medium text-[var(--v-text)]">{name}</span>
          <span className="text-[var(--v-text-muted)]"> · {role}</span>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-[var(--v-text-secondary)] tabular-nums">
          {activeCount} active · {completedCount} done
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--v-surface-muted)]">
        <div
          style={{ width: `${activeCount === 0 ? 0 : Math.max(6, pct)}%`, backgroundColor: tone }}
          className="h-full rounded-full transition-[width] duration-300"
        />
      </div>
    </div>
  );
}

export function OriginLabel({
  origin,
}: {
  origin: 'source_fact' | 'ai_interpretation' | 'ai_recommendation' | 'human_confirmed' | string;
}) {
  if (origin === 'ai_interpretation' || origin === 'ai_recommendation') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C3AED] dark:text-[#A78BFA]">
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        {origin === 'ai_recommendation' ? 'AI Recommendation' : 'AI Interpretation'}
      </span>
    );
  }
  if (origin === 'human_confirmed') {
    return (
      <span className="text-[11px] font-medium text-[#15803D] dark:text-[#86EFAC]">
        Human Confirmed
      </span>
    );
  }
  return (
    <span className="text-[11px] font-medium text-[var(--v-text-secondary)]">
      Source Fact
    </span>
  );
}
