import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  CircleDashed,
  Clock,
  Cpu,
  ExternalLink,
  FileText,
  Gauge,
  GitCommitHorizontal,
  History,
  LayoutDashboard,
  Network,
  Plug,
  RefreshCw,
  RotateCcw,
  SearchX,
  Server,
  ShieldAlert,
  TestTube2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  ApplicationIntelligencePayload,
  ApplicationRecord,
  KnowledgeFact,
  ProfileVersionEntry,
  SourceDocumentSummary,
  SyncJobRecord,
} from '../../types/intelligence';
import { PortalUser } from '../../types/portal';
import { intelligenceApi } from '../../utils/intelligenceApi';
import { ArchitectureDiagram } from './ArchitectureDiagram';
import { PipelineWorkflow } from '../ui/PipelineWorkflow';
import { VERITAS_ASSETS } from '../ui/veritasAssets';
import { EmptyState, OriginLabel, SkeletonBlock } from '../ui/VeritasPrimitives';
import { CoverageRing, SourceSystemIcon } from '../ui/VisualHelpers';

type DetailTab =
  | 'overview'
  | 'business'
  | 'architecture'
  | 'tech_stack'
  | 'apis'
  | 'infrastructure'
  | 'nfrs'
  | 'historical_testing'
  | 'incidents'
  | 'releases'
  | 'risks'
  | 'gaps'
  | 'sources'
  | 'sync_history'
  | 'versions';

const DETAIL_TABS: Array<{ id: DetailTab; label: string; icon: LucideIcon }> = [
  { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
  { id: 'business', label: 'Business', icon: Briefcase },
  { id: 'architecture', label: 'Architecture', icon: Network },
  { id: 'tech_stack', label: 'Tech Stack', icon: Cpu },
  { id: 'apis', label: 'APIs & Integrations', icon: Plug },
  { id: 'infrastructure', label: 'Infrastructure', icon: Server },
  { id: 'nfrs', label: 'NFRs', icon: Gauge },
  { id: 'historical_testing', label: 'Historical Testing', icon: TestTube2 },
  { id: 'incidents', label: 'Incidents & Defects', icon: AlertTriangle },
  { id: 'releases', label: 'Releases & Changes', icon: GitCommitHorizontal },
  { id: 'risks', label: 'Risks & Recs', icon: ShieldAlert },
  { id: 'gaps', label: 'Knowledge Gaps', icon: SearchX },
  { id: 'sources', label: 'Source Documents', icon: FileText },
  { id: 'sync_history', label: 'Sync History', icon: Activity },
  { id: 'versions', label: 'Version History', icon: History },
];

function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function CitationRow({ fact }: { fact: KnowledgeFact }) {
  if (!fact.citations || fact.citations.length === 0) {
    return (
      <div className="mt-2">
        <OriginLabel origin={fact.originType} />
      </div>
    );
  }
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-[var(--v-text-muted)]">
      <OriginLabel origin={fact.originType} />
      {fact.citations.map((c, idx) => {
        const href = safeHref(c.sourceUrl);
        return (
          <span
            key={c.id || idx}
            className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--v-text-secondary)]"
          >
            <span className="uppercase">{c.sourceSystem}</span>:{c.externalDocId} v{c.sourceVersion}
            {!c.validated && <span className="text-[#B91C1C] dark:text-[#FCA5A5]"> (unverified)</span>}
            {href && (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${c.externalDocId}`}
                className="text-[#2563EB] dark:text-[#60A5FA]"
              >
                <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
              </a>
            )}
          </span>
        );
      })}
    </div>
  );
}

function FactList({ facts, emptyText }: { facts: KnowledgeFact[]; emptyText: string }) {
  if (facts.length === 0) {
    return (
      <EmptyState
        imageSrc={VERITAS_ASSETS.emptyKnowledge}
        imageAlt="No knowledge facts recorded"
        title="No evidence extracted yet"
        description={emptyText}
      />
    );
  }
  return (
    <div className="space-y-3">
      {facts.map((f) => (
        <div key={f.id} className="v-card v-card-pad">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[var(--v-text)]">
              {f.value?.title || f.value?.name || f.value?.method
                ? f.value?.method
                  ? `${f.value.method} ${f.value.path}`
                  : f.value?.title || f.value?.name
                : f.factKey}
            </div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#2563EB] dark:text-[#60A5FA]">
              {f.evidenceStatus}
            </span>
          </div>
          {(f.value?.statement || f.value?.description || f.value?.evidenceSnippet) && (
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--v-text-secondary)]">
              {f.value?.statement || f.value?.description || f.value?.evidenceSnippet}
            </p>
          )}
          <CitationRow fact={f} />
        </div>
      ))}
    </div>
  );
}

function TimelineFactList({
  facts,
  emptyText,
  dotColor,
}: {
  facts: KnowledgeFact[];
  emptyText: string;
  dotColor: string;
}) {
  if (facts.length === 0) {
    return (
      <EmptyState
        imageSrc={VERITAS_ASSETS.emptyKnowledge}
        imageAlt="No timeline records extracted"
        title="No records discovered yet"
        description={emptyText}
      />
    );
  }
  return (
    <ol className="relative space-y-4 border-l border-[var(--v-border)] pl-5">
      {facts.map((f) => (
        <li key={f.id} className="relative">
          <span
            className="absolute -left-[25px] top-4 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--v-canvas)]"
            style={{ backgroundColor: dotColor }}
            aria-hidden="true"
          />
          <div className="v-card v-card-pad">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--v-text)]">
                {f.value?.title || f.value?.name || f.factKey}
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono">
                {(f.value?.date || f.value?.timestamp) && (
                  <span className="inline-flex items-center gap-1 text-[var(--v-text-muted)]">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {String(f.value?.date || f.value?.timestamp)}
                  </span>
                )}
                <span className="font-semibold uppercase tracking-wide text-[#2563EB] dark:text-[#60A5FA]">
                  {f.evidenceStatus}
                </span>
              </div>
            </div>
            {(f.value?.statement || f.value?.description || f.value?.evidenceSnippet) && (
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--v-text-secondary)]">
                {f.value?.statement || f.value?.description || f.value?.evidenceSnippet}
              </p>
            )}
            <CitationRow fact={f} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function classifyTechLayer(fact: KnowledgeFact): string {
  const hay = `${fact.factKey} ${fact.value?.name || ''} ${fact.value?.title || ''} ${fact.value?.layer || ''} ${fact.value?.description || ''}`.toLowerCase();
  if (/(react|angular|vue|next|frontend|ui|typescript|tailwind|css|browser)/.test(hay)) return 'Frontend';
  if (/(postgres|mysql|oracle|mongo|redis|dynamo|sql|database|db|schema|bigquery)/.test(hay)) return 'Database';
  if (/(kafka|rabbit|sqs|sns|pubsub|event|queue|stream|activemq|mq)/.test(hay)) return 'Messaging';
  if (/(aws|azure|gcp|cloud|s3|lambda|eks|gke|aks|cloud run)/.test(hay)) return 'Cloud';
  if (/(docker|kubernet|k8s|helm|terraform|nginx|jenkins|cicd|container|linux)/.test(hay)) return 'Infrastructure';
  if (/(datadog|splunk|grafana|prometheus|otel|dynatrace|monitor|alert|log)/.test(hay)) return 'Monitoring';
  if (/(oauth|oidc|saml|tls|vault|waf|iam|security|auth|jwt|ssl)/.test(hay)) return 'Security';
  if (/(java|spring|node|express|python|go|dotnet|\.net|api|graphql|grpc|backend|service)/.test(hay)) return 'Backend';
  return 'Other Platform';
}

function methodColorClass(method: string): string {
  const m = method.toUpperCase();
  if (m === 'GET') return 'text-[#15803D] bg-[#F0FDF4] dark:text-[#86EFAC] dark:bg-[#052E16]/50';
  if (m === 'POST') return 'text-[#1D4ED8] bg-[#EFF6FF] dark:text-[#93C5FD] dark:bg-[#172554]/50';
  if (m === 'PUT' || m === 'PATCH') return 'text-[#B45309] bg-[#FFFBEB] dark:text-[#FCD34D] dark:bg-[#451A03]/50';
  if (m === 'DELETE') return 'text-[#B91C1C] bg-[#FEF2F2] dark:text-[#FCA5A5] dark:bg-[#450A0A]/50';
  return 'text-[var(--v-text-secondary)] bg-[var(--v-surface-muted)]';
}

interface ApplicationDetailPageProps {
  applicationId: string;
  currentUser: PortalUser;
  onBack: () => void;
}

export function ApplicationDetailPage({ applicationId, currentUser, onBack }: ApplicationDetailPageProps) {
  const [app, setApp] = useState<ApplicationRecord | null>(null);
  const [intel, setIntel] = useState<ApplicationIntelligencePayload | null>(null);
  const [sources, setSources] = useState<SourceDocumentSummary[]>([]);
  const [jobs, setJobs] = useState<SyncJobRecord[]>([]);
  const [versions, setVersions] = useState<ProfileVersionEntry[]>([]);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [sourceFilterSys, setSourceFilterSys] = useState('');
  const [sourceSearch, setSourceSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [srcSystem, setSrcSystem] = useState<'jira' | 'confluence'>('jira');
  const [srcScopeKey, setSrcScopeKey] = useState('');
  const [srcLabel, setSrcLabel] = useState('');

  const canManage = currentUser.role === 'admin' || currentUser.role === 'reviewer';

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, iRes, sRes, jRes, vRes] = await Promise.all([
        intelligenceApi.getApplication(applicationId),
        intelligenceApi.getApplicationIntelligence(applicationId),
        intelligenceApi.getApplicationSources(applicationId),
        intelligenceApi.getApplicationSyncHistory(applicationId),
        intelligenceApi.getApplicationVersions(applicationId),
      ]);
      setApp(aRes.application);
      setIntel(iRes);
      setSources(sRes.documents || []);
      setJobs(jRes.jobs || []);
      setVersions(vRes.versions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load application intelligence.');
    } finally {
      setLoading(false);
    }
  }, [applicationId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const byCat = useMemo(() => {
    const facts = intel?.facts || [];
    const pick = (cat: string) => facts.filter((f) => f.category === cat);
    return {
      business: pick('business'),
      architecture: pick('architecture'),
      techStack: pick('tech_stack'),
      apis: pick('api'),
      infrastructure: pick('infrastructure'),
      nfrs: pick('nfr'),
      historicalTesting: pick('historical_testing'),
      incidents: pick('incident'),
      releases: pick('release'),
      risks: pick('risk'),
    };
  }, [intel]);

  const domainCoverage = useMemo(() => {
    const rows = [
      { label: 'Business', count: byCat.business.length, tab: 'business' as DetailTab, color: '#2563EB' },
      { label: 'Architecture', count: byCat.architecture.length + (intel?.relationships?.length || 0), tab: 'architecture' as DetailTab, color: '#0D9488' },
      { label: 'Tech Stack', count: byCat.techStack.length, tab: 'tech_stack' as DetailTab, color: '#7C3AED' },
      { label: 'APIs', count: byCat.apis.length, tab: 'apis' as DetailTab, color: '#0284C7' },
      { label: 'Infrastructure', count: byCat.infrastructure.length, tab: 'infrastructure' as DetailTab, color: '#475569' },
      { label: 'NFRs', count: byCat.nfrs.length, tab: 'nfrs' as DetailTab, color: '#16A34A' },
      { label: 'History & Incidents', count: byCat.historicalTesting.length + byCat.incidents.length, tab: 'historical_testing' as DetailTab, color: '#D97706' },
      { label: 'Risks', count: byCat.risks.length, tab: 'risks' as DetailTab, color: '#DC2626' },
    ];
    const maxCount = Math.max(1, ...rows.map((r) => r.count));
    return rows.map((r) => ({ ...r, pct: r.count === 0 ? 0 : Math.max(10, Math.round((r.count / maxCount) * 100)) }));
  }, [byCat, intel]);

  const filteredSources = useMemo(() => {
    return sources.filter((d) => {
      if (sourceFilterSys && d.sourceSystem !== sourceFilterSys) return false;
      if (sourceSearch.trim()) {
        const hay = `${d.externalDocId} ${d.title} ${d.excerpt}`.toLowerCase();
        if (!hay.includes(sourceSearch.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [sources, sourceFilterSys, sourceSearch]);

  const handleRefresh = async () => {
    setActionMsg(null);
    setError(null);
    try {
      const res = await intelligenceApi.refreshApplication(applicationId);
      setActionMsg(
        res.deduplicated
          ? `Attached to existing sync job ${res.job.id} (${res.job.status}).`
          : `Queued discovery job ${res.job.id}. Real remote calls remain gated by fail-closed source authorization.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to queue refresh.');
    }
  };

  const handleReprocess = async () => {
    setActionMsg(null);
    setError(null);
    try {
      const res = await intelligenceApi.reprocessApplication(applicationId);
      setActionMsg(`Queued reprocess job ${res.job.id} over stored documents.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to queue reprocess.');
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcScopeKey.trim()) return;
    setError(null);
    try {
      await intelligenceApi.upsertSource(applicationId, {
        sourceSystem: srcSystem,
        scopeKey: srcScopeKey.trim().toUpperCase(),
        scopeLabel: srcLabel.trim() || srcScopeKey.trim().toUpperCase(),
        approved: currentUser.role === 'admin',
        enabled: true,
      });
      setSrcScopeKey('');
      setSrcLabel('');
      setActionMsg('Source scope mapping saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save source scope.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-14 w-72" />
        <SkeletonBlock className="h-44 w-full" />
        <SkeletonBlock className="h-52 w-full" />
      </div>
    );
  }

  if (!app) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Application Registry
        </button>
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]">
          {error || 'Application not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="v-animate-in space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Registry
          </button>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--v-text)]">
            {app.name}
          </h1>
          <p className="mt-1 text-xs text-[var(--v-text-secondary)]">
            {app.apmId ? `${app.apmId} · ` : ''}
            {app.businessDomain || 'Unassigned domain'} · Criticality:{' '}
            {app.businessCriticality.toUpperCase()} · Profile{' '}
            {intel?.profileVersion ? `v${intel.profileVersion}` : 'not yet published'}
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleReprocess()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-2 text-xs font-medium text-[var(--v-text)] hover:bg-[var(--v-surface-muted)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reprocess
            </button>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh Intelligence
            </button>
          </div>
        )}
      </div>

      {intel?.isSynthetic && (
        <div className="flex items-center gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E] dark:border-[#92400E]/70 dark:bg-[#451A03]/50 dark:text-[#FDE68A]">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Data provenance: derived from isolated synthetic test fixtures (not live enterprise Jira/Confluence).</span>
        </div>
      )}

      {actionMsg && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[var(--v-primary-soft)] px-4 py-2.5 text-xs text-[#1E3A8A] dark:border-[#1E40AF]/60 dark:text-[#BFDBFE]">
          {actionMsg}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      <div className="flex gap-1 overflow-x-auto border-b border-[var(--v-border)] pb-px">
        {DETAIL_TABS.map((t) => {
          const TabIcon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                activeTab === t.id
                  ? 'border-[#2563EB] text-[#2563EB] dark:border-[#60A5FA] dark:text-[#60A5FA]'
                  : 'border-transparent text-[var(--v-text-secondary)] hover:text-[var(--v-text)]'
              }`}
            >
              <TabIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="v-card v-card-pad space-y-4">
            <h2 className="font-display text-sm font-semibold text-[var(--v-text)]">
              Executive Summary
            </h2>
            <p className="text-xs leading-relaxed text-[var(--v-text-secondary)]">
              {intel?.profile?.executiveSummary ||
                'No published intelligence profile exists yet. Map approved Jira project keys and Confluence space keys below, then run discovery once source authorization is configured.'}
            </p>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="shrink-0 rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-muted)]/40 px-4 py-3">
                <CoverageRing
                  percent={intel?.coverage?.overallPercent || 0}
                  label="Evidence Coverage"
                />
              </div>
              <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { label: 'Source Docs', value: String(sources.length), sub: 'Indexed Jira & Confluence' },
                  { label: 'Open Conflicts', value: String(intel?.conflicts?.length || 0), sub: 'Preserved contradictions' },
                  { label: 'Open Gaps', value: String(intel?.gaps?.length || 0), sub: 'Missing evidence areas' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)]/40 p-3"
                  >
                    <div className="text-[11px] text-[var(--v-text-muted)]">{stat.label}</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[var(--v-text)] tabular-nums">
                      {stat.value}
                    </div>
                    <div className="text-[10px] text-[var(--v-text-muted)]">{stat.sub}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="v-card v-card-pad space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-[var(--v-text)]">
                Evidence Coverage by Domain
              </h3>
              <span className="text-[11px] text-[var(--v-text-muted)]">
                Click any domain to inspect records
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {domainCoverage.map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={() => setActiveTab(row.tab)}
                  className="space-y-1.5 rounded-lg p-2 text-left transition-colors hover:bg-[var(--v-surface-muted)]/60"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--v-text)]">{row.label}</span>
                    <span className="font-mono text-[11px] text-[var(--v-text-muted)] tabular-nums">
                      {row.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--v-surface-muted)]">
                    <div
                      style={{ width: `${row.pct}%`, backgroundColor: row.color }}
                      className="h-full rounded-full transition-[width] duration-300"
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="v-card v-card-pad space-y-3">
            <h3 className="font-display text-sm font-semibold text-[var(--v-text)]">
              Approved Source Scopes
            </h3>
            {app.sources.length === 0 ? (
              <EmptyState
                imageSrc={VERITAS_ASSETS.svg.syncAuthRequired}
                imageAlt="No source scopes mapped yet"
                title="No source scopes mapped yet"
                description="Add an approved Jira project key or Confluence space key to prepare this application for discovery."
              />
            ) : (
              <div className="flex flex-wrap gap-2">
                {app.sources.map((s) => (
                  <div
                    key={s.id}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 px-3 py-1.5 font-mono text-[11px] text-[var(--v-text)]"
                  >
                    <SourceSystemIcon system={s.sourceSystem} size={15} />
                    <span>
                      <span className="font-semibold uppercase">{s.sourceSystem}</span>: {s.scopeKey} ·{' '}
                      {s.approved ? 'approved' : 'pending admin approval'}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {canManage && (
              <form
                onSubmit={handleAddSource}
                className="mt-3 flex flex-wrap items-end gap-2 border-t border-[var(--v-border)] pt-3"
              >
                <div>
                  <label className="block text-[11px] text-[var(--v-text-muted)]">System</label>
                  <select
                    value={srcSystem}
                    onChange={(e) => setSrcSystem(e.target.value as 'jira' | 'confluence')}
                    className="mt-1 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs dark:bg-[var(--v-canvas)]"
                  >
                    <option value="jira">Jira Project</option>
                    <option value="confluence">Confluence Space</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--v-text-muted)]">Scope Key</label>
                  <input
                    value={srcScopeKey}
                    onChange={(e) => setSrcScopeKey(e.target.value)}
                    placeholder="e.g. PAY"
                    className="mt-1 w-28 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 font-mono text-xs dark:bg-[var(--v-canvas)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--v-text-muted)]">Label</label>
                  <input
                    value={srcLabel}
                    onChange={(e) => setSrcLabel(e.target.value)}
                    placeholder="Payments Core"
                    className="mt-1 w-40 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs dark:bg-[var(--v-canvas)]"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#172554] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3A8A] dark:bg-[#2563EB]"
                >
                  Add Scope
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {activeTab === 'business' && (
        <FactList facts={byCat.business} emptyText="No business context extracted yet." />
      )}
      {activeTab === 'architecture' && (
        <div className="space-y-4">
          <ArchitectureDiagram
            applicationName={app.name}
            relationships={intel?.relationships || []}
          />
          <FactList
            facts={byCat.architecture}
            emptyText="No architecture narrative facts extracted yet."
          />
        </div>
      )}
      {activeTab === 'tech_stack' && (
        byCat.techStack.length === 0 ? (
          <EmptyState
            imageSrc={VERITAS_ASSETS.emptyKnowledge}
            imageAlt="No technology stack evidence extracted"
            title="No technology stack evidence extracted yet"
            description="No technology stack evidence extracted yet."
          />
        ) : (
          <div className="space-y-4">
            {(() => {
              const groups = new Map<string, KnowledgeFact[]>();
              for (const f of byCat.techStack) {
                const layer = classifyTechLayer(f);
                const list = groups.get(layer) || [];
                list.push(f);
                groups.set(layer, list);
              }
              return Array.from(groups.entries()).map(([layer, facts]) => (
                <div key={layer} className="v-card v-card-pad space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--v-border)] pb-2">
                    <span className="text-xs font-semibold text-[var(--v-text)]">{layer}</span>
                    <span className="font-mono text-[10px] text-[var(--v-text-muted)] tabular-nums">
                      {facts.length} component{facts.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {facts.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)]/35 p-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--v-text)]">
                            {f.value?.name || f.value?.title || f.factKey}
                          </span>
                          <span className="font-mono text-[10px] uppercase text-[#2563EB] dark:text-[#60A5FA]">
                            {f.evidenceStatus}
                          </span>
                        </div>
                        {(f.value?.description || f.value?.statement || f.value?.evidenceSnippet) && (
                          <p className="mt-1 text-xs text-[var(--v-text-secondary)]">
                            {f.value?.description || f.value?.statement || f.value?.evidenceSnippet}
                          </p>
                        )}
                        <CitationRow fact={f} />
                      </div>
                    ))}
                  </div>
                </div>
              ));
            })()}
          </div>
        )
      )}
      {activeTab === 'apis' && (
        byCat.apis.length === 0 ? (
          <EmptyState
            imageSrc={VERITAS_ASSETS.emptyKnowledge}
            imageAlt="No API endpoints extracted"
            title="No API endpoints extracted yet"
            description="No API endpoints or integration contracts extracted yet."
          />
        ) : (
          <div className="space-y-2.5">
            {byCat.apis.map((f) => {
              const method = String(f.value?.method || 'API');
              const endpoint = String(f.value?.path || f.value?.title || f.value?.name || f.factKey);
              return (
                <div key={f.id} className="v-card v-card-pad">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${methodColorClass(method)}`}
                      >
                        {method}
                      </span>
                      <span className="truncate font-mono text-xs font-semibold text-[var(--v-text)]">
                        {endpoint}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] font-semibold uppercase text-[#2563EB] dark:text-[#60A5FA]">
                      {f.evidenceStatus}
                    </span>
                  </div>
                  {(f.value?.statement || f.value?.description || f.value?.evidenceSnippet) && (
                    <p className="mt-1.5 text-xs text-[var(--v-text-secondary)]">
                      {f.value?.statement || f.value?.description || f.value?.evidenceSnippet}
                    </p>
                  )}
                  <CitationRow fact={f} />
                </div>
              );
            })}
          </div>
        )
      )}
      {activeTab === 'infrastructure' && (
        <FactList
          facts={byCat.infrastructure}
          emptyText="No infrastructure or environment details extracted yet."
        />
      )}

      {activeTab === 'nfrs' && (
        <div className="space-y-4">
          {(intel?.conflicts || []).length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 dark:border-[#92400E]/70 dark:bg-[#451A03]/40">
              <div className="text-xs font-semibold text-[#92400E] dark:text-[#FDE68A]">
                Open Contradictions ({intel?.conflicts.length}) — Both source positions preserved
              </div>
              {intel?.conflicts.map((cf) => (
                <div
                  key={cf.id}
                  className="rounded-lg border border-[#FDE68A]/70 bg-white/85 p-3 text-xs dark:bg-[#0F172A]/85"
                >
                  <div className="font-semibold text-[var(--v-text)]">{cf.topic}</div>
                  <div className="mt-1 space-y-1">
                    {cf.positions.map((pos, idx) => (
                      <div key={idx} className="font-mono text-[11px] text-[var(--v-text-secondary)]">
                        {pos.sourceSystem.toUpperCase()}:{pos.externalDocId} ({pos.environment}) →{' '}
                        <strong>{pos.target}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {byCat.nfrs.length === 0 ? (
            <EmptyState
              imageSrc={VERITAS_ASSETS.emptyNfrs}
              imageAlt="No NFR targets extracted"
              title="No NFR targets extracted yet"
              description="Latency, throughput, availability, and recovery targets will appear here once authorized evidence is processed."
            />
          ) : (
            <div className="v-card overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="border-b border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 text-[11px] font-semibold uppercase text-[var(--v-text-muted)]">
                  <tr>
                    <th className="px-4 py-2.5">Metric</th>
                    <th className="px-4 py-2.5">Target / Value</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Environment</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--v-border)]">
                  {byCat.nfrs.map((f) => (
                    <tr key={f.id}>
                      <td className="v-row-py px-4 font-medium">{f.value?.metric}</td>
                      <td className="v-row-py px-4 font-mono font-semibold tabular-nums">
                        {f.value?.target}
                      </td>
                      <td className="v-row-py px-4 text-[11px]">
                        {f.value?.recordType === 'historical_result'
                          ? 'Historical Result'
                          : 'Requirement'}
                      </td>
                      <td className="v-row-py px-4 font-mono text-[11px]">{f.value?.environment}</td>
                      <td className="v-row-py px-4 font-mono text-[10px] font-semibold uppercase">
                        {f.evidenceStatus}
                      </td>
                      <td className="v-row-py px-4 font-mono text-[10px] text-[var(--v-text-muted)]">
                        {f.citations.map((c) => `${c.sourceSystem}:${c.externalDocId}`).join(', ') ||
                          'none'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'historical_testing' && (
        <TimelineFactList
          facts={byCat.historicalTesting}
          emptyText="No historical NFT test results discovered yet."
          dotColor="#2563EB"
        />
      )}
      {activeTab === 'incidents' && (
        <TimelineFactList
          facts={byCat.incidents}
          emptyText="No historical incidents or defect patterns discovered yet."
          dotColor="#DC2626"
        />
      )}
      {activeTab === 'releases' && (
        <TimelineFactList
          facts={byCat.releases}
          emptyText="No release or change summaries discovered yet."
          dotColor="#0D9488"
        />
      )}
      {activeTab === 'risks' && (
        <FactList facts={byCat.risks} emptyText="No evidence-backed risks identified yet." />
      )}

      {activeTab === 'gaps' && (
        <div className="space-y-4">
          <div className="v-card v-card-pad space-y-3">
            <h3 className="font-display text-xs font-semibold text-[var(--v-text)]">
              Evidence Availability Matrix
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {domainCoverage.map((row) => {
                const available = row.count > 0;
                return (
                  <button
                    key={row.label}
                    type="button"
                    onClick={() => setActiveTab(row.tab)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors hover:border-[var(--v-border-strong)] ${
                      available
                        ? 'border-[#BBF7D0]/80 bg-[#F0FDF4]/50 dark:border-[#166534]/50 dark:bg-[#052E16]/25'
                        : 'border-dashed border-[var(--v-border-strong)] bg-[var(--v-surface-muted)]/35'
                    }`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      {available ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A] dark:text-[#86EFAC]" aria-hidden="true" />
                      ) : (
                        <CircleDashed className="h-3.5 w-3.5 shrink-0 text-[var(--v-text-muted)]" aria-hidden="true" />
                      )}
                      <span className="truncate font-medium text-[var(--v-text)]">{row.label}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[var(--v-text-muted)] tabular-nums">
                      {row.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {(intel?.gaps || []).length === 0 ? (
            <EmptyState
              imageSrc={VERITAS_ASSETS.svg.emptyGaps}
              imageAlt="No open knowledge gaps"
              title="No open knowledge gaps recorded"
              description="Detected evidence gaps will appear here after intelligence processing runs."
            />
          ) : (
            intel?.gaps.map((g) => (
              <div key={g.id} className="v-card v-card-pad">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--v-text)]">{g.title}</span>
                  <span className="font-mono text-[10px] font-semibold uppercase text-[#B45309] dark:text-[#FCD34D]">
                    {g.severity}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--v-text-secondary)]">{g.description}</p>
                {g.suggestedAction && (
                  <p className="mt-1.5 text-[11px] text-[#2563EB] dark:text-[#60A5FA]">
                    Recommended: {g.suggestedAction}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'sources' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              value={sourceFilterSys}
              onChange={(e) => setSourceFilterSys(e.target.value)}
              className="rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs dark:bg-[var(--v-canvas)]"
            >
              <option value="">All Systems</option>
              <option value="jira">Jira</option>
              <option value="confluence">Confluence</option>
            </select>
            <input
              value={sourceSearch}
              onChange={(e) => setSourceSearch(e.target.value)}
              placeholder="Filter source documents…"
              className="min-w-[200px] flex-1 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs dark:bg-[var(--v-canvas)]"
            />
          </div>
          {filteredSources.length === 0 ? (
            <EmptyState
              imageSrc={VERITAS_ASSETS.svg.emptyDocuments}
              imageAlt="No authorized source documents found"
              title="No authorized source documents found"
              description="Adjust your filters or connect authorized Jira and Confluence sources to ingest documents."
            />
          ) : (
            filteredSources.map((doc) => (
              <div key={doc.id} className="v-card v-card-pad">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[var(--v-text)]">
                    <SourceSystemIcon system={doc.sourceSystem} size={16} />
                    <span>
                      <span className="mr-2 font-mono text-[11px] uppercase text-[#2563EB] dark:text-[#60A5FA]">
                        {doc.sourceSystem}:{doc.externalDocId}
                      </span>
                      {doc.title}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--v-text-muted)] tabular-nums">
                    v{doc.sourceVersion} · {doc.versionCount} stored ver
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--v-text-secondary)]">{doc.excerpt}</p>
                <div className="mt-2 flex flex-wrap gap-2 font-mono text-[10px] text-[var(--v-text-muted)]">
                  {doc.classifications.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                  {doc.qualityFlags.length > 0 && (
                    <span className="text-[#B45309] dark:text-[#FCD34D]">
                      flags: {doc.qualityFlags.join(', ')}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'sync_history' && (
        <div className="space-y-3">
          {jobs.length === 0 ? (
            <EmptyState
              imageSrc={VERITAS_ASSETS.svg.emptySyncHistory}
              imageAlt="No sync jobs recorded"
              title="No sync jobs recorded yet"
              description="Trigger Refresh Intelligence or Reprocess to create a durable sync job."
            />
          ) : (
            jobs.map((j) => <PipelineWorkflow key={j.id} job={j} />)
          )}
        </div>
      )}

      {activeTab === 'versions' && (
        <div className="space-y-2">
          {versions.length === 0 ? (
            <EmptyState
              imageSrc={VERITAS_ASSETS.svg.emptyVersions}
              imageAlt="No published profile versions"
              title="No published profile versions yet"
              description="Published application intelligence snapshots will appear here for auditability."
            />
          ) : (
            versions.map((v) => (
              <div key={v.id} className="v-card v-card-pad text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[var(--v-text)]">
                    Profile v{v.version}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--v-text-muted)] tabular-nums">
                    {v.publishedAt}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[var(--v-text-secondary)]">
                  Coverage: {v.coverage?.overallPercent || 0}% · Source: {v.dataSource}
                  {v.isSynthetic ? ' (synthetic)' : ''}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
