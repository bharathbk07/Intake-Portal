import React, { useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { IntakeQuestion } from '../../types/portal';

type HelpTopicId =
  | 'workload_profiles'
  | 'throughput_rps'
  | 'latency_percentiles'
  | 'concurrent_users'
  | 'rto_rpo'
  | 'dependencies'
  | 'observability'
  | 'cadf_schema';

interface HelpTopic {
  id: HelpTopicId;
  title: string;
  summary: string;
  diagram: React.ReactNode;
}

const HELP_TOPICS: Record<HelpTopicId, HelpTopic> = {
  workload_profiles: {
    id: 'workload_profiles',
    title: 'Load, Stress, Spike & Soak Profiles',
    summary:
      'Choose the traffic shape that matches your release risk: steady expected load, ramping past capacity (stress), sudden burst (spike), or multi-hour leak check (soak).',
    diagram: (
      <svg viewBox="0 0 320 66" className="h-16 w-full" role="img" aria-label="Comparison of load, stress, spike, and soak traffic profiles">
        {[
          { x: 4, label: 'Load', path: 'M12 42 L22 20 L54 20 L64 42', color: '#2563EB' },
          { x: 84, label: 'Stress', path: 'M92 42 L106 32 L120 20 L134 10 L144 42', color: '#7C3AED' },
          { x: 164, label: 'Spike', path: 'M172 42 L188 34 L196 8 L204 34 L224 42', color: '#D97706' },
          { x: 244, label: 'Soak', path: 'M252 42 L258 24 L302 24 L308 42', color: '#0D9488' },
        ].map((p) => (
          <g key={p.label}>
            <rect x={p.x} y={2} width={72} height={46} rx={6} fill="currentColor" className="text-[#F8FAFC] dark:text-[#0B1120]" stroke="#CBD5E1" strokeWidth={0.8} />
            <path d={p.path} fill="none" stroke={p.color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            <text x={p.x + 36} y={60} textAnchor="middle" className="fill-[#475569] text-[10px] font-medium dark:fill-[#CBD5E1]">{p.label}</text>
          </g>
        ))}
      </svg>
    ),
  },
  throughput_rps: {
    id: 'throughput_rps',
    title: 'Throughput (TPS / RPS)',
    summary:
      'Requests or transactions completed per second at peak business hours. Include seasonal bursts or batch overlaps so load generators hit realistic peaks.',
    diagram: (
      <svg viewBox="0 0 280 56" className="h-14 w-full" role="img" aria-label="Requests entering a service per second">
        <g stroke="#2563EB" strokeWidth={2} strokeLinecap="round">
          <line x1="16" y1="14" x2="88" y2="14" />
          <line x1="16" y1="28" x2="88" y2="28" />
          <line x1="16" y1="42" x2="88" y2="42" />
        </g>
        <rect x="96" y="10" width="88" height="36" rx="8" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.5" />
        <text x="140" y="32" textAnchor="middle" className="fill-[#1E3A8A] text-[10px] font-semibold">Service / API</text>
        <line x1="184" y1="28" x2="256" y2="28" stroke="#0D9488" strokeWidth="2.5" strokeLinecap="round" />
        <text x="220" y="18" textAnchor="middle" className="fill-[#0D9488] text-[10px] font-mono font-semibold">req / sec</text>
      </svg>
    ),
  },
  latency_percentiles: {
    id: 'latency_percentiles',
    title: 'Response Time & Percentiles (p95 / p99)',
    summary:
      'p95 means 95% of user calls complete faster than this limit; p99 captures the slowest 1% tail that often signals GC pauses, locks, or downstream timeouts.',
    diagram: (
      <svg viewBox="0 0 280 54" className="h-14 w-full" role="img" aria-label="Request-response latency timeline showing p50, p95, and p99">
        <line x1="20" y1="28" x2="260" y2="28" stroke="#CBD5E1" strokeWidth="2" />
        <rect x="20" y="21" width="120" height="14" rx="4" fill="#2563EB" fillOpacity="0.2" stroke="#2563EB" strokeWidth="1" />
        <rect x="140" y="21" width="76" height="14" rx="4" fill="#0D9488" fillOpacity="0.22" stroke="#0D9488" strokeWidth="1" />
        <rect x="216" y="21" width="44" height="14" rx="4" fill="#D97706" fillOpacity="0.25" stroke="#D97706" strokeWidth="1" />
        <text x="80" y="48" textAnchor="middle" className="fill-[#2563EB] text-[10px] font-mono">p50</text>
        <text x="178" y="48" textAnchor="middle" className="fill-[#0D9488] text-[10px] font-mono">p95</text>
        <text x="238" y="48" textAnchor="middle" className="fill-[#D97706] text-[10px] font-mono">p99</text>
      </svg>
    ),
  },
  concurrent_users: {
    id: 'concurrent_users',
    title: 'Concurrent Users vs. Active Requests',
    summary:
      'Concurrent users are actively browsing or submitting workflows at the same time (including think time between steps). Share peak active sessions if known.',
    diagram: (
      <svg viewBox="0 0 280 52" className="h-13 w-full" role="img" aria-label="Multiple concurrent users accessing one application">
        {[12, 26, 40].map((cy, i) => (
          <g key={i}>
            <circle cx="28" cy={cy} r="5" fill="#2563EB" fillOpacity="0.85" />
            <line x1="36" y1={cy} x2="128" y2="26" stroke="#93C5FD" strokeWidth="1.6" />
          </g>
        ))}
        <rect x="132" y="10" width="118" height="32" rx="8" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.5" />
        <text x="191" y="30" textAnchor="middle" className="fill-[#1E3A8A] text-[10px] font-semibold">Application Cluster</text>
      </svg>
    ),
  },
  rto_rpo: {
    id: 'rto_rpo',
    title: 'RTO & RPO Recovery Targets',
    summary:
      'RPO is the maximum acceptable data loss window before an outage. RTO is the maximum time allowed to restore service after the outage begins.',
    diagram: (
      <svg viewBox="0 0 280 58" className="h-14 w-full" role="img" aria-label="Outage timeline illustrating RPO before outage and RTO after outage">
        <line x1="16" y1="30" x2="264" y2="30" stroke="#CBD5E1" strokeWidth="2" />
        <line x1="140" y1="10" x2="140" y2="48" stroke="#DC2626" strokeWidth="2" strokeDasharray="3 3" />
        <rect x="48" y="22" width="92" height="16" rx="4" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.2" />
        <rect x="140" y="22" width="96" height="16" rx="4" fill="#DBEAFE" stroke="#2563EB" strokeWidth="1.2" />
        <text x="94" y="33" textAnchor="middle" className="fill-[#92400E] text-[10px] font-mono font-semibold">RPO</text>
        <text x="188" y="33" textAnchor="middle" className="fill-[#1E3A8A] text-[10px] font-mono font-semibold">RTO</text>
        <text x="140" y="54" textAnchor="middle" className="fill-[#DC2626] text-[9px] font-medium">Incident</text>
      </svg>
    ),
  },
  dependencies: {
    id: 'dependencies',
    title: 'Upstream & Downstream Dependencies',
    summary:
      'Upstream systems call your app; downstream services (databases, queues, partner APIs) are called by it. Unready dependencies often require stubs or mocks.',
    diagram: (
      <svg viewBox="0 0 280 54" className="h-14 w-full" role="img" aria-label="Upstream caller to service to downstream dependency flow">
        <rect x="10" y="12" width="70" height="30" rx="6" fill="#F1F5F9" stroke="#64748B" strokeWidth="1.2" />
        <text x="45" y="30" textAnchor="middle" className="fill-[#334155] text-[10px] font-medium">Upstream</text>
        <line x1="80" y1="27" x2="104" y2="27" stroke="#2563EB" strokeWidth="1.8" />
        <rect x="105" y="10" width="70" height="34" rx="7" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.6" />
        <text x="140" y="31" textAnchor="middle" className="fill-[#1E3A8A] text-[10px] font-semibold">Your App</text>
        <line x1="175" y1="27" x2="199" y2="27" stroke="#0D9488" strokeWidth="1.8" />
        <rect x="200" y="12" width="70" height="30" rx="6" fill="#ECFDF5" stroke="#0D9488" strokeWidth="1.2" />
        <text x="235" y="30" textAnchor="middle" className="fill-[#115E59] text-[10px] font-medium">Downstream</text>
      </svg>
    ),
  },
  observability: {
    id: 'observability',
    title: 'Telemetry & Distributed Tracing',
    summary:
      'Combining logs, metrics, and trace IDs lets performance and resilience engineers isolate slow hops and saturation bottlenecks during test runs.',
    diagram: (
      <svg viewBox="0 0 280 48" className="h-12 w-full" role="img" aria-label="Distributed trace waterfall spans">
        <rect x="18" y="8" width="244" height="8" rx="3" fill="#2563EB" fillOpacity="0.8" />
        <rect x="38" y="20" width="120" height="8" rx="3" fill="#0D9488" fillOpacity="0.85" />
        <rect x="164" y="20" width="78" height="8" rx="3" fill="#7C3AED" fillOpacity="0.8" />
        <rect x="74" y="32" width="66" height="8" rx="3" fill="#64748B" fillOpacity="0.7" />
      </svg>
    ),
  },
  cadf_schema: {
    id: 'cadf_schema',
    title: 'CADF Event Anatomy',
    summary:
      'Cloud Auditing Data Federation events normalize Initiator, Action, Target, Outcome, and Observer fields so audit pipelines and SIEM sinks stay consistent.',
    diagram: (
      <svg viewBox="0 0 280 50" className="h-12 w-full" role="img" aria-label="CADF event structure: Initiator, Action, Target, Outcome">
        {['Initiator', 'Action', 'Target', 'Outcome'].map((lbl, i) => (
          <g key={lbl}>
            <rect x={8 + i * 68} y={10} width="60" height="28" rx="6" fill={i === 3 ? '#ECFDF5' : '#EFF6FF'} stroke={i === 3 ? '#0D9488' : '#2563EB'} strokeWidth="1.2" />
            <text x={38 + i * 68} y={28} textAnchor="middle" className="fill-[#0F172A] text-[9px] font-semibold">{lbl}</text>
          </g>
        ))}
      </svg>
    ),
  },
};

export function detectHelpTopic(q: IntakeQuestion): HelpTopic | null {
  const hay = `${q.id} ${q.label} ${q.helperText || ''}`.toLowerCase();
  if (hay.includes('soak') || hay.includes('spike') || hay.includes('stress') || hay.includes('load profile')) {
    return HELP_TOPICS.workload_profiles;
  }
  if (hay.includes('tps') || hay.includes('rps') || hay.includes('throughput') || hay.includes('transactions per')) {
    return HELP_TOPICS.throughput_rps;
  }
  if (hay.includes('p95') || hay.includes('p99') || hay.includes('latency') || hay.includes('response time') || hay.includes('sla')) {
    return HELP_TOPICS.latency_percentiles;
  }
  if (hay.includes('concurrent') || hay.includes('virtual user') || hay.includes('peak user')) {
    return HELP_TOPICS.concurrent_users;
  }
  if (hay.includes('rto') || hay.includes('rpo') || hay.includes('failover') || hay.includes('recovery')) {
    return HELP_TOPICS.rto_rpo;
  }
  if (hay.includes('dependenc') || hay.includes('upstream') || hay.includes('downstream') || hay.includes('integration')) {
    return HELP_TOPICS.dependencies;
  }
  if (hay.includes('observability') || hay.includes('tracing') || hay.includes('telemetry') || hay.includes('profiling')) {
    return HELP_TOPICS.observability;
  }
  if (hay.includes('cadf') || hay.includes('event schema') || hay.includes('audit event')) {
    return HELP_TOPICS.cadf_schema;
  }
  return null;
}

export function TechnicalHelpToggle({ question }: { question: IntakeQuestion }) {
  const topic = detectHelpTopic(question);
  const [open, setOpen] = useState(false);

  if (!topic) return null;

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#60A5FA]"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{open ? 'Hide visual guide' : `What is this? (${topic.title})`}</span>
      </button>

      {open && (
        <div className="mt-2 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF]/60 p-3 text-xs dark:border-[#1E40AF]/60 dark:bg-[#172554]/40">
          <div className="flex items-start justify-between gap-2">
            <div className="font-semibold text-[#1E3A8A] dark:text-[#BFDBFE]">{topic.title}</div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close guide"
              className="rounded p-0.5 text-[#475569] hover:bg-white/70 dark:text-[#CBD5E1] dark:hover:bg-[#0F172A]/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[#334155] dark:text-[#CBD5E1]">
            {topic.summary}
          </p>
          <div className="mt-2.5">{topic.diagram}</div>
        </div>
      )}
    </div>
  );
}
