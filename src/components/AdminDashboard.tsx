import React, { useState } from 'react';
import {
  CheckSquare,
  KeyRound,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  UserCheck,
  UserX,
} from 'lucide-react';
import { CATEGORY_META, ROLE_META } from '../data/seedData';
import {
  AiConnectionStatus,
  AiRuntimeSettings,
  IntakeQuestion,
  IntakeRequest,
  PortalSettings,
  PortalUser,
  TestCategory,
  UserRole,
} from '../types/portal';
import { portalApi } from '../utils/api';
import { AdminFormBuilder } from './AdminFormBuilder';
import { AdminMcpSettingsCard } from './AdminMcpSettingsCard';
import { RequestsTable } from './RequestsTable';

export type AdminTab = 'overview' | 'form_builder' | 'portal_governance';

interface AdminDashboardProps {
  activeTab: AdminTab;
  onChangeTab: (tab: AdminTab) => void;
  requests: IntakeRequest[];
  questions: IntakeQuestion[];
  settings: PortalSettings;
  users: PortalUser[];
  currentUser: PortalUser;
  onSelectRequest: (req: IntakeRequest) => void;
  onCreateQuestion: (q: Omit<IntakeQuestion, 'id'>) => Promise<void>;
  onUpdateQuestion: (q: IntakeQuestion) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onReorderQuestions: (orderedIds: string[]) => Promise<void>;
  onUpdateSettings: (settings: PortalSettings) => Promise<void>;
  onCreateUser: (user: Omit<PortalUser, 'id'>) => Promise<void>;
  onUpdateUser: (user: PortalUser) => Promise<void>;
  onPreviewForm: (track?: TestCategory) => void;
  onResetDemo: () => Promise<void>;
  onSetUserPassword: (userId: string, password: string) => Promise<void>;
  demoMode: boolean;
}

export function AdminDashboard({
  activeTab,
  onChangeTab,
  requests,
  questions,
  settings,
  users,
  currentUser,
  onSelectRequest,
  onCreateQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onReorderQuestions,
  onUpdateSettings,
  onCreateUser,
  onUpdateUser,
  onPreviewForm,
  onResetDemo,
  onSetUserPassword,
  demoMode,
}: AdminDashboardProps) {
  const [draftSettings, setDraftSettings] = useState<PortalSettings>(settings);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('team_member');
  const [newSpecialties, setNewSpecialties] = useState<TestCategory[]>(['performance']);
  const [userError, setUserError] = useState('');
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
  const [pwUserId, setPwUserId] = useState<string | null>(null);
  const [pwInput, setPwInput] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ userId: string; type: 'ok' | 'err'; msg: string } | null>(null);

  // Keep draft settings synced when props reset
  React.useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  React.useEffect(() => {
    let active = true;
    portalApi
      .getAiSettings()
      .then((res) => {
        if (!active) return;
        setAiStatus(res.status);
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
        if (active) setAiStatus(null);
      });
    return () => {
      active = false;
    };
  }, []);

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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSettings(draftSettings);
    setSettingsSavedMsg('Portal settings saved to SQLite.');
    window.setTimeout(() => setSettingsSavedMsg(''), 3000);
  };

  const toggleCategory = (cat: TestCategory) => {
    setDraftSettings((prev) => ({
      ...prev,
      enabledCategories: {
        ...prev.enabledCategories,
        [cat]: !prev.enabledCategories[cat],
      },
    }));
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || !newTitle.trim()) {
      setUserError('Name, email, and role title are required.');
      return;
    }
    setUserError('');
    await onCreateUser({
      name: newName.trim(),
      email: newEmail.trim(),
      title: newTitle.trim(),
      role: newRole,
      specialties: newRole === 'team_member' || newRole === 'reviewer' ? newSpecialties : [],
      active: true,
    });
    setNewName('');
    setNewEmail('');
    setNewTitle('');
  };

  const trackBreakdown = (Object.keys(CATEGORY_META) as TestCategory[]).map((cat) => {
    const count = requests.filter((r) => r.category === cat).length;
    const active = requests.filter(
      (r) => r.category === cat && r.status !== 'completed' && r.status !== 'rejected',
    ).length;
    return { cat, label: CATEGORY_META[cat].shortLabel, total: count, active };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            System Governance & Portal Administration
          </h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            Manage intake questions, testing track availability, SLA policies, and organization role assignments.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md bg-[#E2E8F0]/70 dark:bg-[#334155]/70 p-1">
          {(
            [
              { id: 'overview', label: 'System Overview' },
              { id: 'form_builder', label: `Form Builder (${questions.length})` },
              { id: 'portal_governance', label: 'Portal & Users' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                  : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {trackBreakdown.map((item) => (
              <div
                key={item.cat}
                className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-5 py-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">{item.label}</span>
                  <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                    {settings.enabledCategories[item.cat] ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="mt-1.5 font-display text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                  {item.total}
                </div>
                <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  {item.active} in flight
                </div>
              </div>
            ))}
          </div>

          <RequestsTable
            requests={requests}
            currentRole="admin"
            currentUser={currentUser}
            onSelectRequest={onSelectRequest}
          />
        </div>
      )}

      {activeTab === 'form_builder' && (
        <AdminFormBuilder
          questions={questions}
          onCreateQuestion={onCreateQuestion}
          onUpdateQuestion={onUpdateQuestion}
          onDeleteQuestion={onDeleteQuestion}
          onReorderQuestions={onReorderQuestions}
          onPreviewForm={onPreviewForm}
        />
      )}

      {activeTab === 'portal_governance' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6 xl:col-span-6"
          >
            <div className="border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
              <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Portal Configuration & Track Controls
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                Control portal intake availability, enabled testing tracks, and SLA policies.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Portal Name</label>
                <input
                  type="text"
                  value={draftSettings.portalName}
                  onChange={(e) =>
                    setDraftSettings((p) => ({ ...p, portalName: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Portal Tagline</label>
                <input
                  type="text"
                  value={draftSettings.portalTagline}
                  onChange={(e) =>
                    setDraftSettings((p) => ({ ...p, portalTagline: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  Portal Announcement Banner (Leave blank to hide)
                </label>
                <textarea
                  rows={2}
                  value={draftSettings.announcementBanner}
                  onChange={(e) =>
                    setDraftSettings((p) => ({ ...p, announcementBanner: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  Triage SLA (Hours)
                </label>
                <input
                  type="number"
                  min={1}
                  value={draftSettings.triageSlaHours}
                  onChange={(e) =>
                    setDraftSettings((p) => ({
                      ...p,
                      triageSlaHours: Math.max(1, Number.parseInt(e.target.value || '24', 10)),
                    }))
                  }
                  className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-[#0F172A] dark:text-[#F1F5F9] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  Standard Lead Time (Business Days)
                </label>
                <input
                  type="number"
                  min={1}
                  value={draftSettings.standardLeadTimeDays}
                  onChange={(e) =>
                    setDraftSettings((p) => ({
                      ...p,
                      standardLeadTimeDays: Math.max(
                        1,
                        Number.parseInt(e.target.value || '10', 10),
                      ),
                    }))
                  }
                  className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-[#0F172A] dark:text-[#F1F5F9] tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-4">
              <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Enabled Testing Tracks on Intake Form
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(Object.keys(CATEGORY_META) as TestCategory[]).map((cat) => {
                  const active = draftSettings.enabledCategories[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`flex items-center gap-2 rounded-md border px-3 py-2 text-left text-xs font-medium ${
                        active
                          ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF]/60 dark:bg-[#172554]/35 text-[#0F172A] dark:text-[#F1F5F9]'
                          : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#64748B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {active ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-[#94A3B8] dark:text-[#64748B]" />
                      )}
                      <span>{CATEGORY_META[cat].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-4">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  checked={draftSettings.submissionsOpen}
                  onChange={(e) =>
                    setDraftSettings((p) => ({ ...p, submissionsOpen: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-[#CBD5E1] dark:border-[#334155] text-[#1D4ED8] dark:text-[#60A5FA]"
                />
                Accepting New Intake Submissions
              </label>

              {!draftSettings.submissionsOpen && (
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    Paused Intake Message Shown to Submitters
                  </label>
                  <textarea
                    rows={2}
                    value={draftSettings.pausedMessage}
                    onChange={(e) =>
                      setDraftSettings((p) => ({ ...p, pausedMessage: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                  />
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  checked={draftSettings.showSlaGuidance}
                  onChange={(e) =>
                    setDraftSettings((p) => ({ ...p, showSlaGuidance: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-[#CBD5E1] dark:border-[#334155] text-[#1D4ED8] dark:text-[#60A5FA]"
                />
                Display Triage SLA & Lead Time Guidance on Intake Form
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  checked={draftSettings.requireArchitectureLink}
                  onChange={(e) =>
                    setDraftSettings((p) => ({
                      ...p,
                      requireArchitectureLink: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-[#CBD5E1] dark:border-[#334155] text-[#1D4ED8] dark:text-[#60A5FA]"
                />
                Mandate Architecture Specification Link on All Submissions
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-4">
              <div className="flex items-center gap-3">
                {demoMode && (
                  <button
                    type="button"
                    onClick={onResetDemo}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset SQLite Demo Data
                  </button>
                )}
                {settingsSavedMsg && (
                  <span className="text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
                    {settingsSavedMsg}
                  </span>
                )}
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8]"
              >
                <Save className="h-3.5 w-3.5" />
                Save Portal Settings
              </button>
            </div>
          </form>

          <div className="space-y-5 xl:col-span-6">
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
                        aiStatus?.endpointConfigured ? 'text-[#15803D] dark:text-[#86EFAC]' : 'text-[#B45309] dark:text-[#FCD34D]'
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
                      className={aiStatus?.hasApiKey ? 'text-[#15803D] dark:text-[#86EFAC]' : 'text-[#64748B] dark:text-[#94A3B8]'}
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
                    onChange={(e) =>
                      setAiDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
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
                    onChange={(e) =>
                      setAiDraft((prev) => ({ ...prev, model: e.target.value }))
                    }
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

            <AdminMcpSettingsCard />

            <form
              onSubmit={handleAddUser}
              className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6"
            >
              <div className="border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
                <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Add Internal Staff Member
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Provision Reviewer, Specialist Team Member, or Admin accounts. Intake submitters do not need accounts.
                </p>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Full Name</label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Nadia Kim"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Email</label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="nadia.kim@veritas-corp.io"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Role</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                  >
                    {(['team_member', 'reviewer', 'admin'] as UserRole[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_META[r].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Job Title</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Chaos Engineering Lead"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                  />
                </div>

                {(newRole === 'team_member' || newRole === 'reviewer') && (
                  <div className="sm:col-span-2">
                    <div className="text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                      Track Specialties
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {(Object.keys(CATEGORY_META) as TestCategory[]).map((cat) => {
                        const selected = newSpecialties.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() =>
                              setNewSpecialties((prev) =>
                                prev.includes(cat)
                                  ? prev.filter((c) => c !== cat)
                                  : [...prev, cat],
                              )
                            }
                            className={`rounded border px-2.5 py-1 text-xs font-medium ${
                              selected
                                ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 text-[#1D4ED8] dark:text-[#60A5FA]'
                                : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]'
                            }`}
                          >
                            {CATEGORY_META[cat].shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {userError && <p className="mt-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{userError}</p>}

              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] dark:bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E293B] dark:hover:bg-[#1D4ED8]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add User
                </button>
              </div>
            </form>

            <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]">
              <div className="border-b border-[#E2E8F0] dark:border-[#1E293B] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Role & Specialist Directory ({users.length})
                </h2>
              </div>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {users.map((u) => {
                  const isEditingPw = pwUserId === u.id;
                  const fb = pwFeedback?.userId === u.id ? pwFeedback : null;
                  return (
                    <div
                      key={u.id}
                      className={`px-5 py-3 ${!u.active ? 'opacity-65' : ''}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                            <span>{u.name}</span>
                            <span className="text-xs font-normal text-[#64748B] dark:text-[#94A3B8]">
                              · {ROLE_META[u.role].label}
                            </span>
                            {u.id === currentUser.id && (
                              <span className="text-[10px] font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                            {u.title} · <span className="font-mono">{u.email}</span>
                            {' · '}
                            <span
                              className={
                                u.role === 'submitter'
                                  ? 'text-[#64748B] dark:text-[#94A3B8]'
                                  : u.hasPassword
                                    ? 'text-[#15803D] dark:text-[#86EFAC]'
                                    : 'text-[#B45309] dark:text-[#FCD34D]'
                              }
                            >
                              {u.role === 'submitter'
                                ? 'No login account (public intake)'
                                : u.hasPassword
                                  ? 'Login enabled'
                                  : 'No password set'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {u.role !== 'submitter' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPwUserId(isEditingPw ? null : u.id);
                                setPwInput('');
                                setPwFeedback(null);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>{u.hasPassword ? 'Reset Password' : 'Set Password'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onUpdateUser({ ...u, active: !u.active })}
                            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                              u.active
                                ? 'border-[#BBF7D0] dark:border-[#166534]/70 bg-[#F0FDF4] dark:bg-[#052E16]/55 text-[#15803D] dark:text-[#86EFAC]'
                                : 'border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#64748B] dark:text-[#94A3B8]'
                            }`}
                          >
                            {u.active ? (
                              <>
                                <UserCheck className="h-3 w-3" />
                                <span>Active</span>
                              </>
                            ) : (
                              <>
                                <UserX className="h-3 w-3" />
                                <span>Inactive</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {isEditingPw && (
                        <form
                          className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-2.5"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (pwInput.length < 8) {
                              setPwFeedback({
                                userId: u.id,
                                type: 'err',
                                msg: 'Password must be at least 8 characters.',
                              });
                              return;
                            }
                            setPwSaving(true);
                            setPwFeedback(null);
                            try {
                              await onSetUserPassword(u.id, pwInput);
                              setPwInput('');
                              setPwUserId(null);
                              setPwFeedback({
                                userId: u.id,
                                type: 'ok',
                                msg: 'Password saved (hashed in SQLite).',
                              });
                            } catch (err) {
                              setPwFeedback({
                                userId: u.id,
                                type: 'err',
                                msg: err instanceof Error ? err.message : 'Unable to save password.',
                              });
                            } finally {
                              setPwSaving(false);
                            }
                          }}
                        >
                          <input
                            type="password"
                            autoComplete="new-password"
                            placeholder="New password (min 8 chars)"
                            value={pwInput}
                            onChange={(e) => setPwInput(e.target.value)}
                            className="min-w-[200px] flex-1 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                          />
                          <button
                            type="submit"
                            disabled={pwSaving}
                            className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
                          >
                            {pwSaving && <Loader2 className="h-3 w-3 animate-spin" />}
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPwUserId(null);
                              setPwInput('');
                              setPwFeedback(null);
                            }}
                            className="rounded-md border border-[#CBD5E1] dark:border-[#334155] px-2.5 py-1.5 text-xs text-[#475569] dark:text-[#CBD5E1]"
                          >
                            Cancel
                          </button>
                        </form>
                      )}

                      {fb && (
                        <p
                          className={`mt-1.5 text-[11px] font-medium ${
                            fb.type === 'ok'
                              ? 'text-[#15803D] dark:text-[#86EFAC]'
                              : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                          }`}
                        >
                          {fb.msg}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
