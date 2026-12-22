import React from 'react';
import { TestTrack } from '../../../types/portal';
import { AdminTracksCard } from '../AdminTracksCard';

interface AdminTracksPageProps {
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

export function AdminTracksPage({
  tracks,
  onCreateTrack,
  onUpdateTrack,
  onDeleteTrack,
  onReorderTracks,
}: AdminTracksPageProps) {
  return (
    <div className="max-w-4xl">
      <AdminTracksCard
        tracks={tracks}
        onCreateTrack={onCreateTrack}
        onUpdateTrack={onUpdateTrack}
        onDeleteTrack={onDeleteTrack}
        onReorderTracks={onReorderTracks}
      />
    </div>
  );
}
