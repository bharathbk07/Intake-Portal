import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Edit2,
  Layers,
  Loader2,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { TestTrack } from '../../types/portal';

interface AdminTracksCardProps {
  tracks: TestTrack[];
  onCreateTrack: (track: {
    id: string;
    label: string;
    shortLabel: string;
    description: string;
    isPrimary: boolean;
    enabled: boolean;
  }) => Promise<void>;
  onUpdateTrack: (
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
  onDeleteTrack: (id: string) => Promise<void>;
  onReorderTracks: (orderedIds: string[]) => Promise<void>;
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

export function AdminTracksCard({
  tracks,
  onCreateTrack,
  onUpdateTrack,
  onDeleteTrack,
  onReorderTracks,
}: AdminTracksCardProps) {
  const sortedTracks = useMemo(
    () => [...tracks].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)),
    [tracks],
  );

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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [bannerError, setBannerError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');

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
    setFormError('');
    setBannerError('');
    setConfirmDeleteId(null);
  };

  const openEdit = (track: TestTrack) => {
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
    setFormError('');
    setBannerError('');
    setConfirmDeleteId(null);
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
      if (sortedTracks.some((t) => t.id === cleanId)) {
        setFormError(`A testing track with key "${cleanId}" already exists.`);
        return;
      }
    }

    setSaving(true);
    try {
      if (mode === 'create') {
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
      } else if (mode === 'edit' && editingId) {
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

  const handleToggleEnabled = async (track: TestTrack) => {
    setBusyId(track.id);
    setBannerError('');
    try {
      await onUpdateTrack(track.id, {
        label: track.label,
        shortLabel: track.shortLabel,
        description: track.description,
        isPrimary: track.isPrimary,
        enabled: !track.enabled,
      });
      showSuccess(
        `${track.shortLabel} ${!track.enabled ? 'enabled' : 'disabled'} on the intake form.`,
      );
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to update track status.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (trackIdToMove: string, direction: -1 | 1) => {
    const idx = sortedTracks.findIndex((t) => t.id === trackIdToMove);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sortedTracks.length) return;
    const reordered = [...sortedTracks];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    setBusyId(trackIdToMove);
    setBannerError('');
    try {
      await onReorderTracks(reordered.map((t) => t.id));
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to reorder testing tracks.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (track: TestTrack) => {
    setBusyId(track.id);
    setBannerError('');
    try {
      await onDeleteTrack(track.id);
      setConfirmDeleteId(null);
      if (editingId === track.id) resetForm();
      showSuccess(`Deleted testing track "${track.shortLabel}".`);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to delete testing track.',
      );
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3.5">
        <div className="flex items-start gap-2.5">
          <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <div>
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Testing Tracks ({sortedTracks.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Add, edit, reorder, enable, or remove tracks. Changes apply immediately to intake, Form Builder, and dashboards.
            </p>
          </div>
        </div>
        {mode === 'idle' && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Track
          </button>
        )}
      </div>

      {bannerError && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError('')}
            aria-label="Dismiss error"
            className="opacity-80 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {bannerSuccess && (
        <div className="mt-3 rounded-md border border-[#BBF7D0] dark:border-[#166534]/70 bg-[#F0FDF4] dark:bg-[#052E16]/55 px-3 py-2 text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
          {bannerSuccess}
        </div>
      )}

      {mode !== 'idle' && (
        <form
          onSubmit={handleSave}
          className="mt-4 space-y-3 rounded-md border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-[#F8FAFC] dark:bg-[#0B1120] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {mode === 'create' ? 'New Testing Track' : `Edit Testing Track: ${editingId}`}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Cancel track edit"
              className="rounded p-1 text-[#64748B] dark:text-[#94A3B8] hover:bg-[#E2E8F0] dark:hover:bg-[#1E293B]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Track Name <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>
              </label>
              <input
                type="text"
                maxLength={80}
                value={label}
                onChange={(e) => handleLabelChange(e.target.value)}
                placeholder="e.g. Accessibility & WCAG Audit"
                className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#0F172A] dark:text-[#F1F5F9]">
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
                className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Track Key (ID) {mode === 'create' && <span className="text-[#B91C1C] dark:text-[#FCA5A5]">*</span>}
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
                className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] disabled:opacity-60"
              />
              <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                {mode === 'create'
                  ? 'Lowercase slug used in saved requests and questions (cannot be changed later).'
                  : 'Track keys are immutable so existing requests and questions stay linked.'}
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Description
              </label>
              <textarea
                rows={2}
                maxLength={280}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Summarize what submitters should use this track for."
                className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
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

          {formError && (
            <p className="rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-2.5 py-1.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === 'create' ? 'Create Track' : 'Save Track'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-4 divide-y divide-[#E2E8F0] dark:divide-[#1E293B] rounded-md border border-[#E2E8F0] dark:border-[#1E293B]">
        {sortedTracks.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No testing tracks configured. Click &ldquo;Add Track&rdquo; to create one.
          </div>
        ) : (
          sortedTracks.map((track, idx) => {
            const isBusy = busyId === track.id;
            const qCount = track.questionCount ?? 0;
            const rCount = track.requestCount ?? 0;
            const isConfirming = confirmDeleteId === track.id;
            return (
              <div
                key={track.id}
                className={`px-4 py-3 ${!track.enabled ? 'bg-[#F8FAFC]/70 dark:bg-[#0B1120]/50' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                        {track.label}
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        ({track.id})
                      </span>
                      {track.isPrimary && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-[#EFF6FF] dark:bg-[#172554]/55 px-1.5 py-0.5 text-[10px] font-medium text-[#1D4ED8] dark:text-[#93C5FD]">
                          <Star className="h-2.5 w-2.5" />
                          Primary
                        </span>
                      )}
                    </div>
                    {track.description && (
                      <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                        {track.description}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      <span>Short: {track.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {qCount} {qCount === 1 ? 'question' : 'questions'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {rCount} {rCount === 1 ? 'request' : 'requests'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0 || isBusy}
                      onClick={() => handleMove(track.id, -1)}
                      aria-label={`Move ${track.label} up`}
                      title="Move up"
                      className="rounded border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-1.5 text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedTracks.length - 1 || isBusy}
                      onClick={() => handleMove(track.id, 1)}
                      aria-label={`Move ${track.label} down`}
                      title="Move down"
                      className="rounded border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-1.5 text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleEnabled(track)}
                      className={`rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap disabled:opacity-60 ${
                        track.enabled
                          ? 'border-[#BBF7D0] dark:border-[#166534]/70 bg-[#F0FDF4] dark:bg-[#052E16]/55 text-[#15803D] dark:text-[#86EFAC]'
                          : 'border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#64748B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {track.enabled ? 'Enabled' : 'Disabled'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEdit(track)}
                      aria-label={`Edit ${track.label}`}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
                    >
                      <Edit2 className="h-3 w-3" />
                      Edit
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setConfirmDeleteId(isConfirming ? null : track.id)
                      }
                      aria-label={`Delete ${track.label}`}
                      className="inline-flex items-center gap-1 rounded border border-[#FECACA] dark:border-[#991B1B]/70 bg-white dark:bg-[#0B1120] px-2.5 py-1 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/55"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                </div>

                {isConfirming && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                    <span>
                      {qCount > 0 || rCount > 0
                        ? `Referenced by ${qCount} question(s) and ${rCount} request(s). Deleting will be blocked until those are moved or removed.`
                        : `Permanently delete "${track.label}"?`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleConfirmDelete(track)}
                        className="rounded bg-[#B91C1C] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-60"
                      >
                        {isBusy ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1 text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
