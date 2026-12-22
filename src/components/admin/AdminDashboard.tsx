import React, { useMemo } from 'react';
import { resolveTracks } from '../../data/seedData';
import {
  IntakeQuestion,
  IntakeRequest,
  PortalSettings,
  PortalUser,
  TestCategory,
  TestTrack,
} from '../../types/portal';
import { AdminFormBuilder } from './AdminFormBuilder';
import { AdminIntegrationsPage } from './pages/AdminIntegrationsPage';
import { AdminIntelligencePage } from './pages/AdminIntelligencePage';
import { AdminOverviewPage } from './pages/AdminOverviewPage';
import { AdminPortalSettingsPage } from './pages/AdminPortalSettingsPage';
import { AdminTracksPage } from './pages/AdminTracksPage';
import { AdminUsersPage } from './pages/AdminUsersPage';

import { ADMIN_PAGE_META, AdminTab } from './adminMeta';

export { ADMIN_PAGE_META };
export type { AdminTab };

interface AdminDashboardProps {
  activeTab: AdminTab;
  onChangeTab: (tab: AdminTab) => void;
  requests: IntakeRequest[];
  questions: IntakeQuestion[];
  tracks: TestTrack[];
  settings: PortalSettings;
  users: PortalUser[];
  currentUser: PortalUser;
  onSelectRequest: (req: IntakeRequest) => void;
  onCreateQuestion: (q: Omit<IntakeQuestion, 'id'>) => Promise<void>;
  onUpdateQuestion: (q: IntakeQuestion) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onReorderQuestions: (orderedIds: string[]) => Promise<void>;
  onUpdateSettings: (settings: PortalSettings) => Promise<void>;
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
  onCreateUser: (user: Omit<PortalUser, 'id'>) => Promise<void>;
  onUpdateUser: (user: PortalUser) => Promise<void>;
  onPreviewForm: (track?: TestCategory) => void;
  onResetDemo: () => Promise<void>;
  onSetUserPassword: (userId: string, password: string) => Promise<void>;
  demoMode: boolean;
}

export function AdminDashboard({
  activeTab,
  requests,
  questions,
  tracks,
  settings,
  users,
  currentUser,
  onSelectRequest,
  onCreateQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onReorderQuestions,
  onUpdateSettings,
  onCreateTrack,
  onUpdateTrack,
  onDeleteTrack,
  onReorderTracks,
  onCreateUser,
  onUpdateUser,
  onPreviewForm,
  onResetDemo,
  onSetUserPassword,
  demoMode,
}: AdminDashboardProps) {
  const orderedTracks = useMemo(() => resolveTracks(tracks), [tracks]);
  const meta = ADMIN_PAGE_META[activeTab];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          {meta.title}
        </h1>
        <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">{meta.subtitle}</p>
      </div>

      {activeTab === 'overview' && (
        <AdminOverviewPage
          requests={requests}
          tracks={orderedTracks}
          currentUser={currentUser}
          onSelectRequest={onSelectRequest}
        />
      )}

      {activeTab === 'tracks' && (
        <AdminTracksPage
          tracks={orderedTracks}
          onCreateTrack={onCreateTrack}
          onUpdateTrack={onUpdateTrack}
          onDeleteTrack={onDeleteTrack}
          onReorderTracks={onReorderTracks}
        />
      )}

      {activeTab === 'form_builder' && (
        <AdminFormBuilder
          questions={questions}
          tracks={orderedTracks}
          onCreateQuestion={onCreateQuestion}
          onUpdateQuestion={onUpdateQuestion}
          onDeleteQuestion={onDeleteQuestion}
          onReorderQuestions={onReorderQuestions}
          onPreviewForm={onPreviewForm}
        />
      )}

      {activeTab === 'portal_settings' && (
        <AdminPortalSettingsPage
          settings={settings}
          demoMode={demoMode}
          onUpdateSettings={onUpdateSettings}
          onResetDemo={onResetDemo}
        />
      )}

      {activeTab === 'integrations' && <AdminIntegrationsPage />}

      {activeTab === 'intelligence' && <AdminIntelligencePage />}

      {activeTab === 'users' && (
        <AdminUsersPage
          users={users}
          tracks={orderedTracks}
          currentUser={currentUser}
          onCreateUser={onCreateUser}
          onUpdateUser={onUpdateUser}
          onSetUserPassword={onSetUserPassword}
        />
      )}
    </div>
  );
}
