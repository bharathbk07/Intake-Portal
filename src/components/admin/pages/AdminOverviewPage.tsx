import React, { useMemo } from 'react';
import { IntakeRequest, PortalUser, TestTrack } from '../../../types/portal';
import { RequestsTable } from '../../requests/RequestsTable';
import { getTrackVisual } from '../../ui/veritasAssets';
import { VeritasAssetImage } from '../../ui/VeritasPrimitives';
import { getTrackAccent, getTrackIcon } from '../../ui/VisualHelpers';

interface AdminOverviewPageProps {
  requests: IntakeRequest[];
  tracks: TestTrack[];
  currentUser: PortalUser;
  onSelectRequest: (req: IntakeRequest) => void;
}

export function AdminOverviewPage({
  requests,
  tracks,
  currentUser,
  onSelectRequest,
}: AdminOverviewPageProps) {
  const trackBreakdown = useMemo(
    () =>
      tracks.map((track) => {
        const count = requests.filter((r) => r.category === track.id).length;
        const active = requests.filter(
          (r) => r.category === track.id && r.status !== 'completed' && r.status !== 'rejected',
        ).length;
        return {
          cat: track.id,
          label: track.shortLabel,
          fullLabel: track.label,
          enabled: track.enabled,
          total: count,
          active,
        };
      }),
    [tracks, requests],
  );

  const maxTrackTotal = useMemo(
    () => Math.max(1, ...trackBreakdown.map((item) => item.total)),
    [trackBreakdown],
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {trackBreakdown.map((item) => {
          const TrackIcon = getTrackIcon(item.cat, item.fullLabel);
          const accent = getTrackAccent(item.cat, item.fullLabel);
          const loadPct = item.total > 0 ? Math.max(8, Math.round((item.total / maxTrackTotal) * 100)) : 0;
          return (
            <div
              key={item.cat}
              className="overflow-hidden rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]"
            >
              <div className="relative h-14 w-full overflow-hidden border-b border-[#E2E8F0] bg-[#F4F7FC] dark:border-[#1E293B] dark:bg-[#111C33]">
                <VeritasAssetImage
                  src={getTrackVisual(item.cat, item.fullLabel)}
                  alt={item.fullLabel}
                  className="h-full w-full object-cover dark:opacity-85"
                />
              </div>
              <div className="p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                    <TrackIcon className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span
                    className={`shrink-0 text-[10px] font-medium ${
                      item.enabled
                        ? 'text-[#15803D] dark:text-[#86EFAC]'
                        : 'text-[#64748B] dark:text-[#94A3B8]'
                    }`}
                  >
                    {item.enabled ? 'On' : 'Off'}
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="font-display text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                    {item.total}
                  </span>
                  <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                    {item.active} active
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9] dark:bg-[#1E293B]">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${loadPct}%`, backgroundColor: accent }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <RequestsTable
        requests={requests}
        tracks={tracks}
        currentRole="admin"
        currentUser={currentUser}
        onSelectRequest={onSelectRequest}
      />
    </div>
  );
}
