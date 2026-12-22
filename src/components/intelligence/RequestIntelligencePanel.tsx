import React, { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, Sparkles, X } from 'lucide-react';
import { RequestIntelligencePayload } from '../../types/intelligence';
import { IntakeRequest } from '../../types/portal';
import { intelligenceApi } from '../../utils/intelligenceApi';

interface RequestIntelligencePanelProps {
  request: IntakeRequest;
}

const DISCIPLINE_LABELS: Record<string, string> = {
  performance: 'Performance Testing',
  performance_engineering: 'Performance Engineering',
  resilience: 'Resilience & Chaos',
  security: 'Security Testing',
  accessibility: 'Accessibility (WCAG)',
  observability: 'Observability & Telemetry',
};

export function RequestIntelligencePanel({ request }: RequestIntelligencePanelProps) {
  const [data, setData] = useState<RequestIntelligencePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noteByRec, setNoteByRec] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await intelligenceApi.getRequestIntelligence(request.id);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load request intelligence.');
    } finally {
      setLoading(false);
    }
  }, [request.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await intelligenceApi.refreshRequestIntelligence(request.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate request intelligence.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleReview = async (recId: string, decision: 'accepted' | 'rejected') => {
    try {
      await intelligenceApi.submitReview(request.id, {
        targetType: 'recommendation',
        targetId: recId,
        applicationId: data?.intelligence?.applicationId || null,
        decision,
        comment: noteByRec[recId] || '',
      });
      setNoteByRec((prev) => ({ ...prev, [recId]: '' }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reviewer feedback.');
    }
  };

  const analysis = data?.intelligence?.analysis;
  const reviewsByTarget = new Map<string, RequestIntelligencePayload['reviews'][number]>();
  for (const r of data?.reviews || []) {
    if (!reviewsByTarget.has(r.targetId)) reviewsByTarget.set(r.targetId, r);
  }

  return (
    <section className="rounded-lg border border-[#E2E8F0] bg-white p-5 space-y-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3 dark:border-[#1E293B]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Application Intelligence & NFT Recommendations
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-50 dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0]"
        >
          <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
          {analysis ? 'Refresh Analysis' : 'Analyze Request'}
        </button>
      </div>

      {error && <div className="text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{error}</div>}

      {loading ? (
        <div className="h-24 animate-pulse rounded bg-[#F1F5F9] dark:bg-[#1E293B]" />
      ) : !analysis ? (
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          No request-specific intelligence generated yet. Click <strong>Analyze Request</strong> to combine this intake with any linked Application Intelligence profile across all 6 NFT disciplines.
        </p>
      ) : (
        <div className="space-y-4 text-xs">
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-[#1E293B] dark:bg-[#0B1120]">
            <div className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {analysis.applicationName} {data?.intelligence?.profileVersion ? `(Profile v${data.intelligence.profileVersion})` : '(Unlinked / Baseline)'}
            </div>
            <p className="mt-1 text-[#334155] dark:text-[#CBD5E1]">{analysis.sharedApplicationSummary}</p>
          </div>

          {analysis.missingRequirements.length > 0 && (
            <div>
              <div className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Missing Requirements / Gaps ({analysis.missingRequirements.length})</div>
              <ul className="mt-1.5 list-disc pl-5 space-y-1 text-[#475569] dark:text-[#94A3B8]">
                {analysis.missingRequirements.map((m, i) => (
                  <li key={i}><strong>{m.title}</strong> ({m.severity}) — {m.suggestedAction}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-3">
            <div className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Discipline Recommendations (Human Review)</div>
            {(analysis.disciplines || Object.keys(analysis.recommendations || {})).map((disc) => {
              const items = analysis.recommendations?.[disc] || [];
              if (items.length === 0) return null;
              return (
                <div key={disc} className="rounded border border-[#E2E8F0] p-3 space-y-2 dark:border-[#1E293B]">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1D4ED8] dark:text-[#60A5FA]">
                    {DISCIPLINE_LABELS[disc] || disc}
                  </div>
                  {items.map((rec) => {
                    const latestReview = reviewsByTarget.get(rec.id);
                    return (
                      <div key={rec.id} className="border-t border-[#F1F5F9] pt-2 first:border-t-0 first:pt-0 dark:border-[#1E293B]">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{rec.title}</div>
                            <div className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{rec.rationale}</div>
                          </div>
                          <span className="uppercase text-[10px] font-semibold text-[#475569] dark:text-[#CBD5E1]">{rec.priority}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <input
                            value={noteByRec[rec.id] || ''}
                            onChange={(e) => setNoteByRec((prev) => ({ ...prev, [rec.id]: e.target.value }))}
                            placeholder="Optional reviewer note…"
                            className="flex-1 min-w-[160px] rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] dark:border-[#334155] dark:bg-[#0B1120]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleReview(rec.id, 'accepted')}
                            className="inline-flex items-center gap-1 rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-1 text-[11px] font-medium text-[#15803D] hover:bg-[#DCFCE7] dark:border-[#166534] dark:bg-[#052E16]/50 dark:text-[#86EFAC]"
                          >
                            <Check className="h-3 w-3" /> Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReview(rec.id, 'rejected')}
                            className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] font-medium text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#991B1B] dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]"
                          >
                            <X className="h-3 w-3" /> Reject
                          </button>
                          {latestReview && (
                            <span className="text-[10px] font-mono text-[#64748B]">
                              Reviewed: {latestReview.decision} by {latestReview.reviewerName}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
