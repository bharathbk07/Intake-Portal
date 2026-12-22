import React, { useEffect, useState } from 'react';
import { Clock, Globe, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { PortalSettings } from '../../../types/portal';

interface AdminPortalSettingsPageProps {
  settings: PortalSettings;
  demoMode: boolean;
  onUpdateSettings: (settings: PortalSettings) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function AdminPortalSettingsPage({
  settings,
  demoMode,
  onUpdateSettings,
  onResetDemo,
}: AdminPortalSettingsPageProps) {
  const [draftSettings, setDraftSettings] = useState<PortalSettings>(settings);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSettings(draftSettings);
    setSettingsSavedMsg('Portal settings saved to SQLite.');
    window.setTimeout(() => setSettingsSavedMsg(''), 3000);
  };

  return (
    <form
      onSubmit={handleSaveSettings}
      className="max-w-3xl space-y-5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6"
    >
      <div className="border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
        <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          Portal Branding, Availability & SLA Policies
        </h2>
        <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
          Configure public intake copy, announcements, submission availability, and turnaround targets.
        </p>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          <Globe className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
          <span>Portal Branding &amp; Public Announcements</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Portal Name
            </label>
            <input
              type="text"
              value={draftSettings.portalName}
              onChange={(e) => setDraftSettings((p) => ({ ...p, portalName: e.target.value }))}
              className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Portal Tagline
            </label>
            <input
              type="text"
              value={draftSettings.portalTagline}
              onChange={(e) => setDraftSettings((p) => ({ ...p, portalTagline: e.target.value }))}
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
        </div>
      </div>

      <div className="space-y-4 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          <Clock className="h-4 w-4 text-[#0D9488]" aria-hidden="true" />
          <span>SLA &amp; Turnaround Targets</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                  standardLeadTimeDays: Math.max(1, Number.parseInt(e.target.value || '10', 10)),
                }))
              }
              className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-[#0F172A] dark:text-[#F1F5F9] tabular-nums"
            />
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          <ShieldCheck className="h-4 w-4 text-[#7C3AED] dark:text-[#A78BFA]" aria-hidden="true" />
          <span>Availability &amp; Submission Governance</span>
        </div>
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
              onChange={(e) => setDraftSettings((p) => ({ ...p, pausedMessage: e.target.value }))}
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
  );
}
