import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Terminal,
  WifiOff,
} from 'lucide-react';
import { IntakeRequest, McpDemoScenario, McpStatus, RequestKnowledgeBase } from '../../types/portal';
import { portalApi } from '../../utils/api';
import { SourceSystemIcon } from '../ui/VisualHelpers';

interface RequestKnowledgeBasePanelProps {
  request: IntakeRequest;
}

function safeHref(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function RequestKnowledgeBasePanel({ request }: RequestKnowledgeBasePanelProps) {
  const [kb, setKb] = useState<RequestKnowledgeBase | null>(null);
  const [mcpStatus, setMcpStatus] = useState<McpStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isPreviewState, setIsPreviewState] = useState(false);

  const isAssignedStage = ['assigned', 'in_progress', 'completed'].includes(request.status);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg('');
    setIsPreviewState(false);
    if (!isAssignedStage) {
      setKb(null);
      setLoading(false);
      return;
    }

    portalApi
      .getKnowledgeBase(request.id)
      .then((res) => {
        if (!active) return;
        setKb(res.knowledgeBase);
        setMcpStatus(res.mcpStatus);
      })
      .catch((err) => {
        if (!active) return;
        setKb(null);
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load knowledge base.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [request.id, request.status, isAssignedStage]);

  const handleGenerate = async (options?: { scenarioOverride?: McpDemoScenario }) => {
    setGenerating(true);
    setErrorMsg('');
    try {
      const res = await portalApi.generateKnowledgeBase(request.id, options);
      setKb(res.knowledgeBase);
      setMcpStatus(res.mcpStatus);
      setIsPreviewState(Boolean(res.isPreview));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run MCP agent workflow.';
      setErrorMsg(msg);
      // Reload saved state (e.g. fail-closed auth_required KB persisted on server)
      try {
        const latest = await portalApi.getKnowledgeBase(request.id);
        setKb(latest.knowledgeBase);
        setMcpStatus(latest.mcpStatus);
      } catch {
        // leave current display
      }
    } finally {
      setGenerating(false);
    }
  };

  if (!isAssignedStage) {
    return (
      <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8]" />
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Assigned Request Knowledge Base (MCP)
          </h3>
        </div>
        <p className="mt-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
          The read-only Jira and Confluence retrieval workflow runs automatically after a reviewer assigns this request to a team member.
        </p>
      </section>
    );
  }

  const bannerTone =
    kb?.status === 'auth_required' || kb?.status === 'connection_error'
      ? 'border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 text-[#991B1B] dark:text-[#FCA5A5]'
      : kb?.status === 'partial_missing_data' || kb?.status === 'not_configured'
        ? 'border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 text-[#92400E] dark:text-[#FDE68A]'
        : 'border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-[#EFF6FF] dark:bg-[#172554]/55 text-[#1E3A8A] dark:text-[#BFDBFE]';

  const BannerIcon =
    kb?.status === 'auth_required'
      ? Lock
      : kb?.status === 'connection_error'
        ? WifiOff
        : kb?.status === 'partial_missing_data' || kb?.status === 'not_configured'
          ? AlertTriangle
          : ShieldAlert;

  return (
    <section className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Request Knowledge Base (Jira & Confluence MCP)
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            Read-only context gathered from configured MCP connections for {request.id}.
            {mcpStatus?.demoMode ? ' Demo mode active.' : ''}
          </p>
        </div>

        <button
          type="button"
          disabled={generating || loading}
          onClick={() => handleGenerate()}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap"
        >
          {generating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {kb ? 'Refresh Knowledge Base' : 'Run Agent Retrieval'}
        </button>
      </div>

      {mcpStatus?.demoMode && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="mr-1 font-medium text-[#64748B] dark:text-[#94A3B8]">
            Demo scenario:
          </span>
          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerate({ scenarioOverride: 'normal' })}
            className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] px-2 py-1 font-medium text-[#334155] dark:text-[#CBD5E1]"
          >
            Matched Synthetic
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerate({ scenarioOverride: 'missing_data' })}
            className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] px-2 py-1 font-medium text-[#334155] dark:text-[#CBD5E1]"
          >
            Missing Data
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerate({ scenarioOverride: 'connection_error' })}
            className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] px-2 py-1 font-medium text-[#334155] dark:text-[#CBD5E1]"
          >
            Connection Error
          </button>
          {isPreviewState && (
            <span className="ml-1 text-[#64748B] dark:text-[#94A3B8]">
              (temporary preview — not saved)
            </span>
          )}
        </div>
      )}

      {loading && (
        <div className="mt-4 flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading knowledge base...
        </div>
      )}

      {!loading && errorMsg && kb?.status !== 'auth_required' && (
        <div className="mt-4 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          {errorMsg}
        </div>
      )}

      {!loading && !kb && !errorMsg && (
        <div className="mt-4 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] px-4 py-3 text-xs text-[#475569] dark:text-[#94A3B8]">
          No knowledge base has been generated for this request yet. Click <strong>Run Agent Retrieval</strong> to check configured Jira and Confluence MCP connections.
        </div>
      )}

      {!loading && kb && (
        <div className="mt-4 space-y-4">
          <div className={`flex items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-xs ${bannerTone}`}>
            <BannerIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-semibold">{kb.headline}</div>
              <p className="mt-0.5 leading-relaxed">{kb.statusMessage}</p>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                End-to-End Scope Details
              </h4>
              {kb.synthesisMode && kb.synthesisMode !== 'none' && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                  <Sparkles className="h-3 w-3 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  {kb.synthesisMode === 'litellm'
                    ? `Synthesized via ${kb.synthesisModel || 'LiteLLM'}`
                    : 'Deterministic summary (LiteLLM fallback)'}
                </span>
              )}
            </div>
            {kb.synthesisNotice && (
              <p className="mt-1 text-[11px] text-[#B45309] dark:text-[#FCD34D]">
                {kb.synthesisNotice}
              </p>
            )}
            <p className="mt-1 text-xs leading-relaxed text-[#334155] dark:text-[#CBD5E1]">
              {kb.scopeDetails.summary}
            </p>
            {kb.citedKeys && kb.citedKeys.length > 0 && (
              <p className="mt-1 font-mono text-[10px] text-[#1D4ED8] dark:text-[#60A5FA]">
                Verified citations: {kb.citedKeys.join(', ')}
              </p>
            )}
            {kb.scopeDetails.bullets.length > 0 && (
              <dl className="mt-2.5 divide-y divide-[#F1F5F9] dark:divide-[#1E293B]/70 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] px-3.5">
                {kb.scopeDetails.bullets.map((b, idx) => (
                  <div key={`${b.label}-${idx}`} className="grid grid-cols-1 gap-1 py-2 text-xs sm:grid-cols-4">
                    <dt className="font-medium text-[#64748B] dark:text-[#94A3B8]">{b.label}</dt>
                    <dd className="text-[#0F172A] dark:text-[#F1F5F9] sm:col-span-3">
                      {b.detail}{' '}
                      <span className="font-mono text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                        [{b.sourceRef}]
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {kb.errors.length > 0 && (
            <div className="rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 p-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              <div className="font-semibold">Connection / Policy Errors</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {kb.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {kb.missingData.length > 0 && (
            <div className="rounded-md border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 p-3 text-xs text-[#92400E] dark:text-[#FDE68A]">
              <div className="font-semibold">Missing / Unavailable Source Data</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {kb.missingData.map((gap, i) => (
                  <li key={i}>{gap}</li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                <SourceSystemIcon system="jira" size={16} />
                <span>Relevant Prior Jira Stories &amp; Acceptance Criteria</span>
              </h4>
              <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {kb.jiraStories.length} record{kb.jiraStories.length === 1 ? '' : 's'}
              </span>
            </div>
            {kb.jiraStories.length === 0 ? (
              <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                No Jira stories retrieved. Nothing was invented to fill this section.
              </p>
            ) : (
              <div className="mt-2 space-y-2.5">
                {kb.jiraStories.map((story) => {
                  const link = safeHref(story.sourceUrl);
                  return (
                    <div
                      key={story.key}
                      className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          <SourceSystemIcon system="jira" size={15} />
                          <span>
                            <span className="font-mono text-[#1D4ED8] dark:text-[#60A5FA]">{story.key}</span>{' '}
                            {story.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                          {story.status} · {story.owner}
                        </div>
                      </div>
                      <p className="mt-1 text-[#334155] dark:text-[#CBD5E1]">{story.summary}</p>
                      <div className="mt-2">
                        <div className="text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8]">
                          Acceptance Criteria
                        </div>
                        {story.acceptanceCriteriaAvailable && story.acceptanceCriteria.length > 0 ? (
                          <ul className="mt-1 list-disc space-y-1 pl-4 text-[#0F172A] dark:text-[#F1F5F9]">
                            {story.acceptanceCriteria.map((ac, idx) => (
                              <li key={idx}>{ac}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-1 text-[11px] italic text-[#64748B] dark:text-[#94A3B8]">
                            Acceptance criteria not retrieved (tool disabled or missing in source).
                          </p>
                        )}
                      </div>
                      {link && (
                        <div className="mt-2 text-[11px]">
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                          >
                            <span>
                              {kb.isSynthetic ? 'Synthetic citation' : 'Source citation'}: {story.key}
                            </span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                <SourceSystemIcon system="confluence" size={16} />
                <span>Confluence References &amp; Runbooks</span>
              </h4>
              <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {kb.confluencePages.length} page{kb.confluencePages.length === 1 ? '' : 's'}
              </span>
            </div>
            {kb.confluencePages.length === 0 ? (
              <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                No Confluence pages retrieved.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {kb.confluencePages.map((page) => {
                  const link = safeHref(page.sourceUrl);
                  return (
                    <div
                      key={page.id}
                      className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          <SourceSystemIcon system="confluence" size={15} />
                          <span>{page.title}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                          {page.space} · Updated {page.updatedAt}
                        </span>
                      </div>
                      <p className="mt-1 text-[#334155] dark:text-[#CBD5E1]">{page.excerpt}</p>
                      {link && (
                        <div className="mt-1.5 text-[11px]">
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                          >
                            <span>
                              {kb.isSynthetic ? 'Synthetic citation' : 'Source citation'}: {page.id}
                            </span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {kb.toolTrace.length > 0 && (
            <details className="group border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-semibold text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]">
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                  Read-Only Agent Tool Execution Log ({kb.toolTrace.length} calls)
                </span>
                <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="mt-2 divide-y divide-[#F1F5F9] dark:divide-[#1E293B]/70 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] px-3 text-[11px]">
                {kb.toolTrace.map((t, i) => (
                  <div key={`${t.tool}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <div>
                      <span className="font-mono font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        {t.tool}
                      </span>{' '}
                      <span className="text-[#64748B] dark:text-[#94A3B8]">· {t.detail}</span>
                    </div>
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase ${
                        t.status === 'ok'
                          ? 'text-[#15803D] dark:text-[#86EFAC]'
                          : t.status === 'empty'
                            ? 'text-[#B45309] dark:text-[#FCD34D]'
                            : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {t.status} · {t.durationMs}ms
                    </span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
