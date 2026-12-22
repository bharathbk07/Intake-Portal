import React, { useState } from 'react';
import {
  AlertTriangle,
  Edit2,
  Loader2,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { TestCategory, TestTrack } from '../../types/portal';

export interface TrackSummaryItem {
  id: 'all' | TestCategory;
  label: string;
  total: number;
  active: number;
  required: number;
  branches: number;
}

interface AdminFormTracksStripProps {
  tracks: TestTrack[];
  trackSummary: TrackSummaryItem[];
  scopeFilter: 'all_view' | 'all' | TestCategory;
  onSelectScope: (next: 'all_view' | 'all' | TestCategory) => void;
  onCreateTrack?: (track: {
    id: string;
    label: string;
    shortLabel: string;
    description: string;
    isPrimary: boolean;
    enabled: boolean;
  }) => Promise<void>;
  onUpdateTrack?: (
    id: string,
    track: {
      label: string;
      shortLabel: string;
      description: string;
      isPrimary: boolean;
      enabled: boolean;
      order?: number;
    },
  ) => Promise<void>;
  onDeleteTrack?: (id: string) => Promise<void>;
  onOpenEditor?: () => void;
}

const TRACK_ID_RE = /^[a-z][a-z0-9_-]{1,31}$/;
const RESERVED_IDS = new Set([
  'all',
  'all_view',
  'global',
  'new',
  'edit',
  'delete',
  'admin',
]);

function slugifyTrackId(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export function AdminFormTracksStrip({
  tracks,
  trackSummary,
  scopeFilter,
  onSelectScope,
  onCreateTrack,
  onUpdateTrack,
  onDeleteTrack,
  onOpenEditor,
}: AdminFormTracksStripProps) {
  const canCreate = Boolean(onCreateTrack);
  const canEdit = Boolean(onUpdateTrack);
  const canDelete = Boolean(onDeleteTrack);

  const [mode, setMode] = useState<'idle' | 'create' | 'edit'>('idle');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [trackId, setTrackId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [label, setLabel] = useState('');
  const [shortLabel, setShortLabel] = useState('');
  const [shortTouched, setShortTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [enabled, setEnabled] = useState(true);

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteTrack, setConfirmDeleteTrack] = useState<TestTrack | null>(null);
  const [formError, setFormError] = useState('');
  const [bannerError, setBannerError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');

  const trackById = new Map(tracks.map((t) => [t.id, t]));

  const showSuccess = (msg: string) => {
    setBannerSuccess(msg);
    setBannerError('');
    window.setTimeout(() => setBannerSuccess(''), 3000);
  };

  const resetForm = () => {
    setMode('idle');
    setEditingId(null);
    setTrackId('');
    setIdTouched(false);
    setLabel('');
    setShortLabel('');
    setShortTouched(false);
    setDescription('');
    setIsPrimary(false);
    setEnabled(true);
    setFormError('');
  };

  const openCreate = () => {
    onOpenEditor?.();
    setConfirmDeleteTrack(null);
    setBannerError('');
    setFormError('');
    setMode('create');
    setEditingId(null);
    setTrackId('');
    setIdTouched(false);
    setLabel('');
    setShortLabel('');
    setShortTouched(false);
    setDescription('');
    setIsPrimary(false);
    setEnabled(true);
  };

  const openEdit = (track: TestTrack) => {
    onOpenEditor?.();
    setConfirmDeleteTrack(null);
    setBannerError('');
    setFormError('');
    setMode('edit');
    setEditingId(track.id);
    setTrackId(track.id);
    setIdTouched(true);
    setLabel(track.label);
    setShortLabel(track.shortLabel);
    setShortTouched(true);
    setDescription(track.description || '');
    setIsPrimary(Boolean(track.isPrimary));
    setEnabled(Boolean(track.enabled));
  };

  const handleLabelChange = (next: string) => {
    setLabel(next);
    if (mode === 'create') {
      if (!idTouched) setTrackId(slugifyTrackId(next));
      if (!shortTouched) {
        const firstPart = next.split('&')[0].trim();
        setShortLabel(firstPart.slice(0, 36));
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanLabel = label.trim();
    const cleanShort = (shortLabel.trim() || cleanLabel).slice(0, 36);
    const cleanDesc = description.trim();
    const cleanId = trackId.trim().toLowerCase();

    if (!cleanLabel) {
      setFormError('Track name is required.');
      return;
    }
    if (cleanLabel.length > 80) {
      setFormError('Track name must be 80 characters or fewer.');
      return;
    }
    if (cleanShort.length > 36) {
      setFormError('Short label must be 36 characters or fewer.');
      return;
    }
    if (cleanDesc.length > 280) {
      setFormError('Description must be 280 characters or fewer.');
      return;
    }

    if (mode === 'create') {
      if (!TRACK_ID_RE.test(cleanId)) {
        setFormError(
          'Track key must start with a letter and use 2–32 lowercase letters, numbers, hyphens, or underscores.',
        );
        return;
      }
      if (RESERVED_IDS.has(cleanId)) {
        setFormError(`"${cleanId}" is reserved. Choose a different track key.`);
        return;
      }
      if (tracks.some((t) => t.id === cleanId)) {
        setFormError(`A testing track with key "${cleanId}" already exists.`);
        return;
      }
    }

    setSaving(true);
    try {
      if (mode === 'create' && onCreateTrack) {
        await onCreateTrack({
          id: cleanId,
          label: cleanLabel,
          shortLabel: cleanShort,
          description: cleanDesc,
          isPrimary,
          enabled,
        });
        resetForm();
        showSuccess(`Added testing track "${cleanShort}".`);
      } else if (mode === 'edit' && editingId && onUpdateTrack) {
        await onUpdateTrack(editingId, {
          label: cleanLabel,
          shortLabel: cleanShort,
          description: cleanDesc,
          isPrimary,
          enabled,
        });
        resetForm();
        showSuccess(`Updated testing track "${cleanShort}".`);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save testing track.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (track: TestTrack) => {
    if (!onDeleteTrack) return;
    setBusyId(track.id);
    setBannerError('');
    try {
      await onDeleteTrack(track.id);
      if (scopeFilter === track.id) onSelectScope('all_view');
      if (editingId === track.id) resetForm();
      setConfirmDeleteTrack(null);
      showSuccess(`Deleted testing track "${track.shortLabel}".`);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to delete testing track.',
      );
      setConfirmDeleteTrack(null);
    } finally {
      setBusyId(null);
    }
  };

  const deleteSummary = confirmDeleteTrack
    ? trackSummary.find((item) => item.id === confirmDeleteTrack.id)
    : null;
  const deleteQCount =
    confirmDeleteTrack?.questionCount ?? deleteSummary?.total ?? 0;
  const deleteRCount = confirmDeleteTrack?.requestCount ?? 0;

  return (
    <div className="space-y-3">
      {bannerError && (
        <div className="flex items-start gap-2 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError('')}
            aria-label="Dismiss track error"
            className="opacity-80 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {bannerSuccess && (
        <div className="rounded-md border border-[#BBF7D0] dark:border-[#166534]/70 bg-[#F0FDF4] dark:bg-[#052E16]/55 px-3 py-2 text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
          {bannerSuccess}
        </div>
      )}

      {mode !== 'idle' && (
        <form
          onSubmit={handleSave}
          className="rounded-lg border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-white dark:bg-[#0F172A] p-5"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {mode === 'create'
                ? 'New Testing Track'
                : `Edit Testing Track: ${trackById.get(editingId || '')?.label ?? editingId}`}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Close track editor"
              className="rounded p-1 text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Track Name <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
              </label>
              <input
                type="text"
                maxLength={80}
                value={label}
                onChange={(e) => handleLabelChange(e.target.value)}
                placeholder="e.g. Accessibility & WCAG Audit"
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Short Label <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
              </label>
              <input
                type="text"
                maxLength={36}
                value={shortLabel}
                onChange={(e) => {
                  setShortTouched(true);
                  setShortLabel(e.target.value);
                }}
                placeholder="e.g. Accessibility"
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Track Key (ID){' '}
                {mode === 'create' && <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>}
              </label>
              <input
                type="text"
                maxLength={32}
                value={trackId}
                disabled={mode === 'edit'}
                onChange={(e) => {
                  setIdTouched(true);
                  setTrackId(e.target.value.toLowerCase());
                }}
                placeholder="e.g. accessibility"
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none disabled:opacity-60"
              />
              <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                {mode === 'create'
                  ? 'Lowercase slug used to link saved requests and questions (cannot be changed later).'
                  : 'Track keys are immutable so existing requests and questions stay linked.'}
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Description
              </label>
              <textarea
                rows={2}
                maxLength={280}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Summarize what submitters should use this track for."
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-6 sm:col-span-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBD5E1] dark:border-[#334155] accent-[#1D4ED8] dark:accent-[#3B82F6]"
                />
                Primary focus track
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBD5E1] dark:border-[#334155] accent-[#1D4ED8] dark:accent-[#3B82F6]"
                />
                Enabled on intake form
              </label>
            </div>
          </div>

          {formError && (
            <p className="mt-3 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3 py-1.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              {formError}
            </p>
          )}

          <div className="mt-4 flex items-center justify-end gap-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3.5">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3.5 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/80"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === 'create' ? 'Add Track' : 'Save Track Changes'}
            </button>
          </div>
        </form>
      )}

      {confirmDeleteTrack && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-4 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          <span>
            {deleteQCount > 0 || deleteRCount > 0
              ? `"${confirmDeleteTrack.label}" is referenced by ${deleteQCount} question(s) and ${deleteRCount} request(s). Deleting will be blocked until those are moved or removed.`
              : `Permanently delete testing track "${confirmDeleteTrack.label}"?`}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyId === confirmDeleteTrack.id}
              onClick={() => handleConfirmDelete(confirmDeleteTrack)}
              className="rounded bg-[#B91C1C] dark:bg-[#DC2626] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-60"
            >
              {busyId === confirmDeleteTrack.id ? 'Deleting...' : 'Confirm Delete'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteTrack(null)}
              className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {trackSummary.map((item) => {
          const active = scopeFilter === item.id;
          const track = item.id !== 'all' ? trackById.get(item.id) : undefined;
          const isEditingThis = Boolean(track && mode === 'edit' && editingId === track.id);
          return (
            <div
              key={item.id}
              className={`group relative rounded-lg border transition-colors ${
                active || isEditingThis
                  ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF]/60 dark:bg-[#172554]/35'
                  : 'border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] hover:border-[#CBD5E1] dark:hover:border-[#475569]'
              } ${track && !track.enabled ? 'opacity-75' : ''}`}
            >
              <button
                type="button"
                onClick={() => onSelectScope(active ? 'all_view' : item.id)}
                className={`w-full rounded-lg px-4 py-3 text-left focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/40 dark:focus:ring-[#60A5FA]/40 ${
                  track && (canEdit || canDelete) ? 'pr-20' : ''
                }`}
              >
                <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                    {item.label}
                  </span>
                  {track?.isPrimary && (
                    <Star
                      className="h-3 w-3 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]"
                      aria-label="Primary focus track"
                    />
                  )}
                  {track && !track.enabled && (
                    <span className="text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                      (Disabled)
                    </span>
                  )}
                </div>

                <div className="mt-1 font-mono text-xs text-[#334155] dark:text-[#CBD5E1] tabular-nums">
                  {item.active}/{item.total} active
                </div>
                <div className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  {item.required} req · {item.branches} conditional
                </div>
              </button>

              {track && (canEdit || canDelete) && (
                <div className="absolute right-3 top-2.5 flex items-center gap-1">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(track)}
                      title={`Edit ${track.label}`}
                      aria-label={`Edit ${track.label}`}
                      className="rounded border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#0B1120] p-1 text-[#475569] dark:text-[#94A3B8] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
                    >
                      <Edit2 className="h-3 w-3" />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      disabled={busyId === track.id}
                      onClick={() => setConfirmDeleteTrack(track)}
                      title={`Delete ${track.label}`}
                      aria-label={`Delete ${track.label}`}
                      className="rounded border border-[#FECACA] dark:border-[#991B1B]/70 bg-white dark:bg-[#0B1120] p-1 text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/55 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="flex flex-col items-start justify-center rounded-lg border border-dashed border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC]/70 dark:bg-[#0B1120]/50 px-4 py-3 text-left transition-colors hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:bg-[#EFF6FF]/40 dark:hover:bg-[#172554]/25"
          >
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              <Plus className="h-3.5 w-3.5" />
              Add Track
            </div>
            <div className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Create a new testing track
            </div>
          </button>
        )}
      </div>
    </div>
  );
}
