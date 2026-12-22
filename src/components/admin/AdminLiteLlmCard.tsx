import React, { useEffect, useState } from 'react';
import { Loader2, Save, ShieldCheck, Sparkles } from 'lucide-react';
import { AiConnectionStatus, AiRuntimeSettings } from '../../types/portal';
import { portalApi } from '../../utils/api';

export function AdminLiteLlmCard({
  onStatusChange,
}: {
  onStatusChange?: (status: AiConnectionStatus | null) => void;
}) {
  const [aiStatus, setAiStatus] = useState<AiConnectionStatus | null>(null);
  const [aiDraft, setAiDraft] = useState<AiRuntimeSettings>({
    enabled: true,
    model: '',
    timeoutMs: 12000,
    mockFallbackEnabled: true,
    maxQuestions: 4,
  });
  const [aiSaving, setAiSaving] = useState(false);
  const [aiSaveMsg, setAiSaveMsg] = useState('');
  const [aiSaveError, setAiSaveError] = useState('');

  useEffect(() => {
    let active = true;
    portalApi
      .getAiSettings()
      .then((res) => {
        if (!active) return;
        setAiStatus(res.status);
        onStatusChange?.(res.status);
        setAiDraft({
          enabled: Boolean(res.settings.enabled),
          model: res.settings.model || '',
          timeoutMs: Number(res.settings.timeoutMs),
          mockFallbackEnabled: Boolean(res.settings.mockFallbackEnabled),
          maxQuestions: Number(res.settings.maxQuestions),
          updatedAt: res.settings.updatedAt,
          updatedBy: res.settings.updatedBy,
        });
      })
      .catch(() => {
        if (active) {
          setAiStatus(null);
          onStatusChange?.(null);
        }
      });
    return () => {
      active = false;
    };
  }, [onStatusChange]);

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiSaveError('');
    setAiSaveMsg('');

    const modelTrimmed = aiDraft.model.trim();
    if (modelTrimmed.length > 120 || !/^[A-Za-z0-9._:/-]*$/.test(modelTrimmed)) {
      setAiSaveError('Model alias may only contain letters, numbers, and . _ : / - (max 120 chars).');
      return;
    }
    const timeoutVal = Number(aiDraft.timeoutMs);
    if (!Number.isInteger(timeoutVal) || timeoutVal < 2000 || timeoutVal > 30000) {
      setAiSaveError('Timeout must be a whole number between 2000 and 30000 ms.');
      return;
    }
    const maxQVal = Number(aiDraft.maxQuestions);
    if (!Number.isInteger(maxQVal) || maxQVal < 2 || maxQVal > 5) {
      setAiSaveError('Max follow-up questions must be a whole number between 2 and 5.');
      return;
    }

    setAiSaving(true);
    try {
      const res = await portalApi.updateAiSettings({
        enabled: Boolean(aiDraft.enabled),
        model: modelTrimmed,
        timeoutMs: timeoutVal,
        mockFallbackEnabled: Boolean(aiDraft.mockFallbackEnabled),
        maxQuestions: maxQVal,
      });
      setAiStatus(res.status);
      onStatusChange?.(res.status);
      setAiDraft({
        enabled: Boolean(res.settings.enabled),
        model: res.settings.model || '',
        timeoutMs: Number(res.settings.timeoutMs),
        mockFallbackEnabled: Boolean(res.settings.mockFallbackEnabled),
        maxQuestions: Number(res.settings.maxQuestions),
        updatedAt: res.settings.updatedAt,
        updatedBy: res.settings.updatedBy,
      });
      setAiSaveMsg('Runtime settings saved — applied immediately with no restart.');
      window.setTimeout(() => setAiSaveMsg(''), 3500);
    } catch (err) {
      setAiSaveError(err instanceof Error ? err.message : 'Unable to save LiteLLM settings.');
    } finally {
      setAiSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSaveAiSettings}
      className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              LiteLLM Follow-Up Settings
            </h2>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Non-secret settings apply immediately with no restart.
            </p>
          </div>
        </div>
        <span
          className={`text-xs font-semibold ${
            aiStatus?.mode === 'litellm'
              ? 'text-[#15803D] dark:text-[#86EFAC]'
              : aiStatus?.mode === 'disabled'
                ? 'text-[#64748B] dark:text-[#94A3B8]'
                : 'text-[#B45309] dark:text-[#FCD34D]'
          }`}
        >
          {aiStatus?.mode === 'litellm'
            ? 'Connected'
            : aiStatus?.mode === 'disabled'
              ? 'Disabled'
              : 'Fallback Active'}
        </span>
      </div>

      <div className="mt-3 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-3 text-[11px] text-[#334155] dark:text-[#CBD5E1]">
        <div className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#475569] dark:text-[#94A3B8]" />
          <span>Source: Server Environment (read-only)</span>
        </div>
        <div className="mt-2 grid grid-cols-1 gap-1.5 font-mono sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded bg-white dark:bg-[#0F172A] px-2.5 py-1.5 border border-[#E2E8F0] dark:border-[#1E293B]">
            <span className="text-[#475569] dark:text-[#94A3B8]">LITELLM_BASE_URL</span>
            <span
              className={`truncate ${
                aiStatus?.endpointConfigured
                  ? 'text-[#15803D] dark:text-[#86EFAC]'
                  : 'text-[#B45309] dark:text-[#FCD34D]'
              }`}
            >
              {aiStatus?.endpointConfigured
                ? aiStatus.endpointHost || 'Configured'
                : 'Not set'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded bg-white dark:bg-[#0F172A] px-2.5 py-1.5 border border-[#E2E8F0] dark:border-[#1E293B]">
            <span className="text-[#475569] dark:text-[#94A3B8]">LITELLM_API_KEY</span>
            <span
              className={
                aiStatus?.hasApiKey
                  ? 'text-[#15803D] dark:text-[#86EFAC]'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              }
            >
              {aiStatus?.hasApiKey ? 'Set (hidden)' : 'Not set'}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8]">
            Source: Admin Runtime Settings (SQLite)
          </span>
          {aiDraft.updatedBy && aiDraft.updatedAt && (
            <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Saved by {aiDraft.updatedBy}
            </span>
          )}
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] px-3 py-2">
          <div>
            <div className="text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Enable AI Follow-Up Questions
            </div>
            <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Turn off to pause follow-up generation across the intake form.
            </div>
          </div>
          <input
            type="checkbox"
            checked={aiDraft.enabled}
            onChange={(e) => setAiDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="h-4 w-4 accent-[#1D4ED8] dark:accent-[#3B82F6]"
          />
        </label>

        <div>
          <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
            Model Alias
          </label>
          <input
            type="text"
            value={aiDraft.model}
            onChange={(e) => setAiDraft((prev) => ({ ...prev, model: e.target.value }))}
            placeholder="e.g. gpt-4o-mini or claude-3-5-sonnet"
            maxLength={120}
            className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
          />
          <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            Allowed characters: letters, numbers, and <span className="font-mono">. _ : / -</span>. Leave blank to stay in fallback mode.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Request Timeout (ms)
            </label>
            <input
              type="number"
              min={2000}
              max={30000}
              step={500}
              value={aiDraft.timeoutMs}
              onChange={(e) =>
                setAiDraft((prev) => ({
                  ...prev,
                  timeoutMs: Number(e.target.value),
                }))
              }
              className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] tabular-nums focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
            />
            <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">Range: 2000–30000 ms</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Max Follow-Up Questions
            </label>
            <input
              type="number"
              min={2}
              max={5}
              step={1}
              value={aiDraft.maxQuestions}
              onChange={(e) =>
                setAiDraft((prev) => ({
                  ...prev,
                  maxQuestions: Number(e.target.value),
                }))
              }
              className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] tabular-nums focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
            />
            <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">Range: 2–5 questions</p>
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] px-3 py-2">
          <div>
            <div className="text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Mock Fallback When Unconfigured or Unavailable
            </div>
            <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              When off, missing endpoint/model or timeouts return a clear error instead of sample questions.
            </div>
          </div>
          <input
            type="checkbox"
            checked={aiDraft.mockFallbackEnabled}
            onChange={(e) =>
              setAiDraft((prev) => ({
                ...prev,
                mockFallbackEnabled: e.target.checked,
              }))
            }
            className="h-4 w-4 accent-[#1D4ED8] dark:accent-[#3B82F6]"
          />
        </label>
      </div>

      {aiSaveError && (
        <p className="mt-3 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          {aiSaveError}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3">
        <div className="text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">{aiSaveMsg}</div>
        <button
          type="submit"
          disabled={aiSaving}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] disabled:opacity-60"
        >
          {aiSaving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          Save AI Settings
        </button>
      </div>
    </form>
  );
}
