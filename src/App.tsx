import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  GitBranch,
  Info,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { getTrackMeta, INITIAL_PORTAL_STATE, resolveTracks, ROLE_META } from './data/seedData';
import {
  AiFollowUpsRecord,
  AnswerValue,
  AuthSessionResponse,
  AuthStatus,
  CoordinationStatus,
  ExecutionReport,
  IntakeQuestion,
  IntakeRequest,
  PortalSettings,
  PortalState,
  PortalUser,
  PublicIntakeConfigResponse,
  PublicIntakeSubmitResponse,
  RequestPriority,
  TestCategory,
} from './types/portal';
import {
  DemoCatalogResponse,
  demoLabApi,
  DemoPersona,
  portalApi,
  setAuthToken,
  setDemoLabToken,
  setOnUnauthorized,
} from './utils/api';
import { ADMIN_PAGE_META, AdminTab } from './components/admin/adminMeta';
import type { ReviewerTab } from './components/dashboards/ReviewerDashboard';
import { PublicLandingView } from './components/intake/PublicLandingView';
import { CommandAction, CommandPalette } from './components/ui/CommandPalette';
import { DomainErrorBoundary } from './components/ui/DomainErrorBoundary';
import { VERITAS_ASSETS } from './components/ui/veritasAssets';
import { SkeletonBlock, VeritasAssetImage } from './components/ui/VeritasPrimitives';
import { DEMO_TOURS, GuidedTourOverlay } from './components/demo/GuidedTourOverlay';
import { DemoControlBar } from './components/demo/DemoControlBar';

// Domain-level code splitting (Micro-Frontend shell readiness)
const ExperienceLabEntry = React.lazy(() =>
  import('./components/demo/ExperienceLabEntry').then((m) => ({ default: m.ExperienceLabEntry })),
);
const AdminDashboard = React.lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const AuthGate = React.lazy(() =>
  import('./components/auth/AuthGate').then((m) => ({ default: m.AuthGate })),
);
const IntakeFormView = React.lazy(() =>
  import('./components/intake/IntakeFormView').then((m) => ({ default: m.IntakeFormView })),
);
const RequestDetailDrawer = React.lazy(() =>
  import('./components/requests/RequestDetailDrawer').then((m) => ({
    default: m.RequestDetailDrawer,
  })),
);
const ReviewerDashboard = React.lazy(() =>
  import('./components/dashboards/ReviewerDashboard').then((m) => ({
    default: m.ReviewerDashboard,
  })),
);
const SubmitterDashboard = React.lazy(() =>
  import('./components/dashboards/SubmitterDashboard').then((m) => ({
    default: m.SubmitterDashboard,
  })),
);
const TeamMemberDashboard = React.lazy(() =>
  import('./components/dashboards/TeamMemberDashboard').then((m) => ({
    default: m.TeamMemberDashboard,
  })),
);
const ApplicationRegistryPage = React.lazy(() =>
  import('./components/intelligence/ApplicationRegistryPage').then((m) => ({
    default: m.ApplicationRegistryPage,
  })),
);

function DomainLoadingFallback() {
  return (
    <div className="space-y-4 py-2" aria-busy="true" aria-label="Loading workspace module">
      <SkeletonBlock className="h-8 w-56" />
      <SkeletonBlock className="h-48 w-full" />
    </div>
  );
}

type ActiveView =
  | { kind: 'dashboard' }
  | { kind: 'intelligence' }
  | { kind: 'new_request'; initialCategory?: TestCategory; editing?: IntakeRequest | null }
  | { kind: 'preview_form'; initialCategory?: TestCategory };

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authUser, setAuthUser] = useState<PortalUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [showStaffSignIn, setShowStaffSignIn] = useState(false);

  // Veritas Experience Lab state (completely separate from enterprise auth)
  const [showDemoEntry, setShowDemoEntry] = useState(() => {
    try {
      return window.location.pathname === '/demo' || window.location.pathname.startsWith('/demo/');
    } catch {
      return false;
    }
  });
  const [demoCatalog, setDemoCatalog] = useState<DemoCatalogResponse | null>(null);
  const [demoActive, setDemoActive] = useState(false);
  const [demoPersona, setDemoPersona] = useState<DemoPersona | null>(null);
  const [demoScenarioId, setDemoScenarioId] = useState('healthy');
  const [demoVirtualClockOffset, setDemoVirtualClockOffset] = useState(0);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState('');
  const [presentationMode, setPresentationMode] = useState(false);
  const [activeTourId, setActiveTourId] = useState<string | null>(null);
  const [activeTourStep, setActiveTourStep] = useState(0);

  const [publicConfig, setPublicConfig] = useState<PublicIntakeConfigResponse | null>(null);
  const [publicSubmitting, setPublicSubmitting] = useState(false);
  const [publicSubmitError, setPublicSubmitError] = useState('');
  const [publicReceipt, setPublicReceipt] = useState<PublicIntakeSubmitResponse | null>(null);
  const [publicFormKey, setPublicFormKey] = useState(0);
  const [publicStage, setPublicStage] = useState<'landing' | 'form'>('landing');
  const [publicInitialTrack, setPublicInitialTrack] = useState<TestCategory | undefined>(undefined);
  const [copiedReceiptId, setCopiedReceiptId] = useState(false);

  const [portalState, setPortalState] = useState<PortalState>({
    ...INITIAL_PORTAL_STATE,
    requests: [],
  });
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>({ kind: 'dashboard' });
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [reviewerTab, setReviewerTab] = useState<ReviewerTab>('queue');
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => {
    try {
      const stored = window.localStorage.getItem('veritas-nft-density');
      if (stored === 'compact' || stored === 'comfortable') return stored;
    } catch {
      // ignore storage access issues
    }
    return 'comfortable';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-density', density);
    try {
      window.localStorage.setItem('veritas-nft-density', density);
    } catch {
      // ignore storage access issues
    }
  }, [density]);

  const toggleDensity = () => {
    setDensity((prev) => (prev === 'compact' ? 'comfortable' : 'compact'));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (!authUser) return;
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authUser]);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const stored = window.localStorage.getItem('veritas-nft-theme');
      if (stored === 'dark' || stored === 'light') return stored;
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore storage access issues
    }
    return 'light';
  });

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('veritas-nft-theme', theme);
    } catch {
      // ignore storage access issues
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const loadPublicConfig = useCallback(async () => {
    try {
      const cfg = await portalApi.getPublicIntakeConfig();
      setPublicConfig(cfg);
    } catch {
      // handled in UI fallback
    }
  }, []);

  const loadAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const [status] = await Promise.all([
        portalApi.getAuthStatus(),
        loadPublicConfig(),
      ]);
      setAuthStatus(status);
      if (status.authenticated && status.user) {
        setAuthUser(status.user);
      } else {
        setAuthUser(null);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to reach authentication service.',
      );
    } finally {
      setAuthLoading(false);
    }
  }, [loadPublicConfig]);

  useEffect(() => {
    document.documentElement.setAttribute('data-presentation', presentationMode && demoActive ? 'true' : 'false');
  }, [presentationMode, demoActive]);

  const openExperienceLabEntry = useCallback(async () => {
    setDemoError('');
    setShowStaffSignIn(false);
    setShowDemoEntry(true);
    try {
      const cat = await demoLabApi.getCatalog();
      setDemoCatalog(cat);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Unable to load Experience Lab catalog.');
    }
  }, []);

  useEffect(() => {
    if (showDemoEntry && !demoCatalog) {
      void openExperienceLabEntry();
    }
  }, [showDemoEntry, demoCatalog, openExperienceLabEntry]);

  const handleEnterDemo = async (opts: { personaId: string; scenarioId: string; profile: string }) => {
    setDemoBusy(true);
    setDemoError('');
    try {
      const sess = await demoLabApi.startSession(opts);
      setAuthToken(null);
      setDemoLabToken(sess.token);
      setDemoActive(true);
      setDemoPersona(sess.persona);
      setDemoScenarioId(sess.scenarioId);
      setDemoVirtualClockOffset(sess.virtualClockOffsetDays || 0);
      setShowDemoEntry(false);
      setShowStaffSignIn(false);
      setSelectedRequestId(null);
      setActiveView({ kind: 'dashboard' });
      setAuthUser(sess.user);
      setAuthStatus({
        authenticated: true,
        user: sess.user,
        expiresAt: sess.expiresAt,
        needsAdminClaim: false,
        primaryAdminEmail: null,
        sessionAuthConfigured: true,
        externalIdpConfigured: false,
        sourceAuthorizationConfigured: false,
        envPasscodeConfigured: false,
        demoMode: true,
      });
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Unable to start demo session.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleDemoSwitchPersona = async (personaId: string) => {
    setDemoBusy(true);
    try {
      const sess = await demoLabApi.switchPersona(personaId);
      setDemoLabToken(sess.token);
      setDemoPersona(sess.persona);
      setAuthUser(sess.user);
      setSelectedRequestId(null);
      setActiveView({ kind: 'dashboard' });
      const freshState = await portalApi.getState();
      setPortalState(freshState);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to switch persona.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleDemoSwitchScenario = async (scenarioId: string) => {
    setDemoBusy(true);
    try {
      const res = await demoLabApi.switchScenario(scenarioId);
      setDemoScenarioId(res.scenarioId);
      setDemoVirtualClockOffset(res.virtualClockOffsetDays || 0);
      setPortalState(res.state);
      setSelectedRequestId(null);
      setActiveView({ kind: 'dashboard' });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to switch scenario.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleDemoAdvanceClock = async () => {
    setDemoBusy(true);
    try {
      const res = await demoLabApi.advanceClock(1);
      setDemoVirtualClockOffset(res.virtualClockOffsetDays);
      setErrorBanner(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to advance demo clock.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleDemoReset = async () => {
    setDemoBusy(true);
    try {
      const res = await demoLabApi.resetSandbox();
      setDemoVirtualClockOffset(0);
      setPortalState(res.state);
      setSelectedRequestId(null);
      setActiveView({ kind: 'dashboard' });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to reset sandbox.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleDemoExit = async () => {
    try {
      await demoLabApi.endSession();
    } catch {
      // clear locally regardless
    }
    setDemoLabToken(null);
    setDemoActive(false);
    setDemoPersona(null);
    setPresentationMode(false);
    setActiveTourId(null);
    setShowDemoEntry(false);
    setAuthUser(null);
    setSelectedRequestId(null);
    setActiveView({ kind: 'dashboard' });
    setPortalState({ ...INITIAL_PORTAL_STATE, requests: [] });
    if (window.location.pathname.startsWith('/demo')) {
      window.history.replaceState({}, '', '/');
    }
    void loadAuthStatus();
  };

  const handleTourStepChange = async (nextIndex: number) => {
    const tour = DEMO_TOURS.find((t) => t.id === activeTourId);
    if (!tour) return;
    const clamped = Math.max(0, Math.min(tour.steps.length - 1, nextIndex));
    setActiveTourStep(clamped);
    const step = tour.steps[clamped];
    if (step.personaId && demoPersona?.id !== step.personaId) {
      await handleDemoSwitchPersona(step.personaId);
    }
    if (step.view === 'intelligence') setActiveView({ kind: 'intelligence' });
    else if (step.view === 'new_request') setActiveView({ kind: 'new_request' });
    else if (step.view === 'dashboard') setActiveView({ kind: 'dashboard' });
  };

  useEffect(() => {
    setOnUnauthorized(() => {
      setAuthUser(null);
      setDemoLabToken(null);
      setDemoActive(false);
      setDemoPersona(null);
      setShowStaffSignIn(true);
      setSelectedRequestId(null);
      setActiveView({ kind: 'dashboard' });
      void loadAuthStatus();
    });
    void loadAuthStatus();
    return () => setOnUnauthorized(null);
  }, [loadAuthStatus]);

  const refreshState = useCallback(async () => {
    setLoading(true);
    try {
      setErrorBanner(null);
      const data = await portalApi.getState();
      setPortalState(data);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to load portal data from SQLite.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authUser) {
      void refreshState();
    }
  }, [authUser, refreshState]);

  const handleAuthenticated = (session: AuthSessionResponse) => {
    setAuthToken(session.token);
    setAuthUser(session.user);
    setShowStaffSignIn(false);
    setPublicReceipt(null);
    setAuthStatus((prev) =>
      prev
        ? {
            ...prev,
            authenticated: true,
            user: session.user,
            expiresAt: session.expiresAt,
            needsAdminClaim: false,
            primaryAdminEmail: null,
          }
        : prev,
    );
    setActiveView({ kind: 'dashboard' });
    setSelectedRequestId(null);
    setErrorBanner(null);
  };

  const handleSignOut = async () => {
    try {
      await portalApi.logout();
    } catch {
      // clear local session regardless
    }
    setAuthToken(null);
    setAuthUser(null);
    setShowStaffSignIn(false);
    setPublicReceipt(null);
    setPublicSubmitError('');
    setPortalState({ ...INITIAL_PORTAL_STATE, requests: [] });
    setSelectedRequestId(null);
    setActiveView({ kind: 'dashboard' });
    void loadAuthStatus();
  };

  const handlePublicSubmit = async (payload: {
    title: string;
    applicationName: string;
    businessUnit: string;
    category: TestCategory;
    priority: RequestPriority;
    targetReleaseDate: string;
    environment: string;
    answers: Record<string, AnswerValue>;
    aiFollowUps?: AiFollowUpsRecord;
    submitterName?: string;
    submitterEmail?: string;
    website?: string;
  }): Promise<boolean> => {
    setPublicSubmitting(true);
    setPublicSubmitError('');
    try {
      const receipt = await portalApi.submitPublicIntakeRequest({
        title: payload.title,
        applicationName: payload.applicationName,
        businessUnit: payload.businessUnit,
        category: payload.category,
        priority: payload.priority,
        targetReleaseDate: payload.targetReleaseDate,
        environment: payload.environment,
        answers: payload.answers,
        aiFollowUps: payload.aiFollowUps,
        submitterName: payload.submitterName,
        submitterEmail: payload.submitterEmail,
        website: payload.website || '',
      });
      setPublicReceipt(receipt);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return true;
    } catch (err) {
      setPublicSubmitError(
        err instanceof Error ? err.message : 'Unable to submit intake request.',
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    } finally {
      setPublicSubmitting(false);
    }
  };

  const currentRole = authUser?.role || 'submitter';

  const portalTracks = useMemo(
    () => resolveTracks(portalState.tracks),
    [portalState.tracks],
  );

  const selectedRequest = useMemo(
    () => portalState.requests.find((r) => r.id === selectedRequestId) || null,
    [portalState.requests, selectedRequestId],
  );

  const breadcrumbTrail = useMemo(() => {
    const roleLabel = ROLE_META[currentRole].label;
    if (activeView.kind === 'new_request') {
      return `${portalState.settings.portalName} / ${roleLabel} / ${
        activeView.editing ? `Edit ${activeView.editing.id}` : 'New Intake Request'
      }`;
    }
    if (activeView.kind === 'preview_form') {
      return `${portalState.settings.portalName} / Admin / Live Intake Form Preview`;
    }
    if (activeView.kind === 'intelligence') {
      return `${portalState.settings.portalName} / ${roleLabel} / Application Intelligence`;
    }
    if (currentRole === 'admin') {
      return `${portalState.settings.portalName} / Admin / ${ADMIN_PAGE_META[adminTab].navLabel}`;
    }
    if (currentRole === 'reviewer') {
      const tabLabel =
        reviewerTab === 'branching' ? 'Question Branching' : 'Triage & Assignment Queue';
      return `${portalState.settings.portalName} / Reviewer / ${tabLabel}`;
    }
    return `${portalState.settings.portalName} / ${roleLabel}`;
  }, [portalState.settings.portalName, currentRole, activeView, adminTab, reviewerTab]);

  const commandActions = useMemo<CommandAction[]>(() => {
    const list: CommandAction[] = [];
    if (currentRole === 'submitter') {
      list.push(
        {
          id: 'nav-my-requests',
          group: 'Navigate',
          label: 'My Requests',
          keywords: 'dashboard home requests',
          onSelect: () => {
            setActiveView({ kind: 'dashboard' });
            setCommandOpen(false);
          },
        },
        {
          id: 'nav-new-request',
          group: 'Actions',
          label: 'Submit New Request',
          keywords: 'create intake new',
          onSelect: () => {
            setActiveView({ kind: 'new_request' });
            setCommandOpen(false);
          },
        },
      );
    } else if (currentRole === 'reviewer') {
      list.push(
        {
          id: 'nav-rev-queue',
          group: 'Navigate',
          label: 'Triage & Assignment Queue',
          keywords: 'review queue triage assign',
          onSelect: () => {
            setActiveView({ kind: 'dashboard' });
            setReviewerTab('queue');
            setCommandOpen(false);
          },
        },
        {
          id: 'nav-rev-branch',
          group: 'Navigate',
          label: 'Question Branching Map',
          keywords: 'branching rules conditions',
          onSelect: () => {
            setActiveView({ kind: 'dashboard' });
            setReviewerTab('branching');
            setCommandOpen(false);
          },
        },
        {
          id: 'nav-intel',
          group: 'Navigate',
          label: 'Application Intelligence',
          subtitle: 'Architecture, NFRs & source evidence',
          keywords: 'intelligence applications architecture jira confluence',
          onSelect: () => {
            setActiveView({ kind: 'intelligence' });
            setCommandOpen(false);
          },
        },
      );
    } else if (currentRole === 'team_member') {
      list.push(
        {
          id: 'nav-tm-tasks',
          group: 'Navigate',
          label: 'Assigned Testing Tasks',
          keywords: 'tasks work assigned testing',
          onSelect: () => {
            setActiveView({ kind: 'dashboard' });
            setCommandOpen(false);
          },
        },
        {
          id: 'nav-intel',
          group: 'Navigate',
          label: 'Application Intelligence',
          subtitle: 'Architecture, NFRs & source evidence',
          keywords: 'intelligence applications architecture jira confluence',
          onSelect: () => {
            setActiveView({ kind: 'intelligence' });
            setCommandOpen(false);
          },
        },
      );
    } else if (currentRole === 'admin') {
      list.push({
        id: 'nav-intel',
        group: 'Navigate',
        label: 'Application Intelligence',
        subtitle: 'Registry & application profiles',
        keywords: 'intelligence applications architecture registry',
        onSelect: () => {
          setActiveView({ kind: 'intelligence' });
          setCommandOpen(false);
        },
      });
      (
        [
          'overview',
          'tracks',
          'form_builder',
          'portal_settings',
          'integrations',
          'intelligence',
          'users',
        ] as AdminTab[]
      ).forEach((tabId) => {
        list.push({
          id: `nav-admin-${tabId}`,
          group: 'Admin',
          label: ADMIN_PAGE_META[tabId].navLabel,
          subtitle: tabId === 'intelligence' ? 'Sync pipeline, scheduler & evaluations' : undefined,
          keywords: `admin ${tabId} ${ADMIN_PAGE_META[tabId].navLabel}`,
          onSelect: () => {
            setActiveView({ kind: 'dashboard' });
            setAdminTab(tabId);
            setCommandOpen(false);
          },
        });
      });
      list.push({
        id: 'act-preview-form',
        group: 'Actions',
        label: 'Preview Live Intake Form',
        keywords: 'preview form intake',
        onSelect: () => {
          setActiveView({ kind: 'preview_form' });
          setCommandOpen(false);
        },
      });
    }
    return list;
  }, [currentRole]);

  // Show loading skeleton while verifying server session status
  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#CBD5E1] border-t-[#1D4ED8] dark:border-[#334155] dark:border-t-[#60A5FA]" />
      </div>
    );
  }

  // Unauthenticated view: Experience Lab entry (/demo), Staff Sign-In, or Public Intake Landing
  if (!authUser || !authStatus) {
    if (showDemoEntry) {
      return (
        <DomainErrorBoundary domainName="Veritas Experience Lab">
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-[var(--v-canvas)]">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#CBD5E1] border-t-[#7C3AED]" />
              </div>
            }
          >
            {demoCatalog ? (
              <ExperienceLabEntry
                catalog={demoCatalog}
                theme={theme}
                loading={demoBusy}
                error={demoError}
                onToggleTheme={toggleTheme}
                onEnterDemo={handleEnterDemo}
                onBackToPortal={() => {
                  setShowDemoEntry(false);
                  if (window.location.pathname.startsWith('/demo')) {
                    window.history.replaceState({}, '', '/');
                  }
                }}
              />
            ) : (
              <div className="flex min-h-screen items-center justify-center bg-[var(--v-canvas)] p-6 text-sm text-[var(--v-text-secondary)]">
                {demoError || 'Loading Veritas Experience Lab…'}
              </div>
            )}
          </Suspense>
        </DomainErrorBoundary>
      );
    }

    if (showStaffSignIn) {
      return (
        <DomainErrorBoundary domainName="Internal Sign-In">
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-[var(--v-canvas)]">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#CBD5E1] border-t-[#1D4ED8] dark:border-[#334155] dark:border-t-[#60A5FA]" />
              </div>
            }
          >
            <AuthGate
              authStatus={
                authStatus || {
                  authenticated: false,
                  user: null,
                  expiresAt: null,
                  needsAdminClaim: false,
                  primaryAdminEmail: null,
                  sessionAuthConfigured: true,
                  externalIdpConfigured: false,
                  sourceAuthorizationConfigured: false,
                  envPasscodeConfigured: false,
                  demoMode: false,
                }
              }
              theme={theme}
              onToggleTheme={toggleTheme}
              onAuthenticated={handleAuthenticated}
              onBackToIntake={() => setShowStaffSignIn(false)}
            />
          </Suspense>
        </DomainErrorBoundary>
      );
    }

    const activeSettings = publicConfig?.settings || INITIAL_PORTAL_STATE.settings;
    const activeQuestions = publicConfig?.questions || [];
    const activeTracks = resolveTracks(publicConfig?.tracks);

    return (
      <div className="flex min-h-screen flex-col bg-[var(--v-canvas)] text-[var(--v-text)] transition-colors duration-150">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[var(--v-border)] bg-[var(--v-surface)]/95 px-6 py-3 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => {
              setPublicStage('landing');
              setPublicReceipt(null);
            }}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#172554] text-xs font-bold text-white dark:bg-[#2563EB]">
              V
            </div>
            <span className="truncate font-display text-base font-bold tracking-tight text-[var(--v-text)]">
              {activeSettings.portalName}
            </span>
          </button>

          <nav className="hidden items-center gap-1 sm:flex" aria-label="Public portal navigation">
            <button
              type="button"
              onClick={() => {
                setPublicReceipt(null);
                setPublicStage('landing');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                publicStage === 'landing' && !publicReceipt
                  ? 'bg-[var(--v-primary-soft)] text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)]'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => {
                setPublicReceipt(null);
                setPublicStage('form');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                publicStage === 'form' && !publicReceipt
                  ? 'bg-[var(--v-primary-soft)] text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)]'
              }`}
            >
              Submit Request
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-pressed={theme === 'dark'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text-secondary)] transition-colors hover:bg-[var(--v-surface-muted)] whitespace-nowrap"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#FCD34D]" aria-hidden="true" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowStaffSignIn(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs font-medium text-[var(--v-text)] transition-colors hover:bg-[var(--v-surface-muted)] whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>Internal Sign In</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 py-8">
          {publicConfig?.demoMode && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E] dark:border-[#92400E]/70 dark:bg-[#451A03]/55 dark:text-[#FDE68A]">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Demo Mode Active</strong> (<code className="font-mono">VERITAS_DEMO_MODE=true</code>)
              </span>
            </div>
          )}

          {activeSettings.announcementBanner.trim() && (
            <div className="mb-6 flex items-start gap-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1E3A8A] dark:border-[#1E40AF]/60 dark:bg-[#172554]/50 dark:text-[#BFDBFE]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
              <span className="leading-relaxed">{activeSettings.announcementBanner}</span>
            </div>
          )}

          {errorBanner && (
            <div className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#B91C1C] dark:text-[#F87171]" aria-hidden="true" />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {publicReceipt ? (
            <div className="v-animate-in mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)] p-8 text-center">
              <div className="mx-auto mb-5 w-44 overflow-hidden rounded-xl border border-[var(--v-border)] bg-[#F8FAFC] dark:bg-[#162033]">
                <VeritasAssetImage
                  src={VERITAS_ASSETS.svg.submissionSuccess}
                  alt="Request submitted successfully"
                  className="mx-auto h-32 w-44 object-contain"
                />
              </div>

              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Intake Request Submitted</span>
              </div>

              <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[var(--v-text)]">
                Your testing request is queued for review
              </h1>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--v-text-secondary)]">
                Save your reference ID below so you can cite it when coordinating with the Testing Reviewer team.
              </p>

              <dl className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 p-4 text-left text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[var(--v-text-muted)]">Reference ID</dt>
                  <dd className="mt-1 flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[var(--v-text)]">
                      {publicReceipt.createdId}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(publicReceipt.createdId).then(() => {
                          setCopiedReceiptId(true);
                          window.setTimeout(() => setCopiedReceiptId(false), 2000);
                        }).catch(() => {});
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--v-text-secondary)] hover:text-[var(--v-text)]"
                    >
                      {copiedReceiptId ? (
                        <>
                          <Check className="h-3 w-3 text-[#16A34A]" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </button>
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--v-text-muted)]">Testing Track</dt>
                  <dd className="mt-1 font-medium text-[var(--v-text)]">
                    {getTrackMeta(publicReceipt.category, activeTracks).label}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--v-text-muted)]">Status</dt>
                  <dd className="mt-1 font-medium text-[#15803D] dark:text-[#86EFAC]">
                    Submitted
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--v-text-muted)]">Submitted At</dt>
                  <dd className="mt-1 font-mono text-[var(--v-text)] tabular-nums">
                    {publicReceipt.submittedAt}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-muted)]/40 p-3.5 text-left text-xs leading-relaxed text-[var(--v-text-secondary)]">
                <strong className="font-semibold text-[var(--v-text)]">What happens next:</strong>{' '}
                {publicReceipt.trackingNote}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPublicReceipt(null);
                    setPublicSubmitError('');
                    setPublicFormKey((k) => k + 1);
                    setPublicStage('form');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Submit Another Request
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPublicReceipt(null);
                    setPublicStage('landing');
                  }}
                  className="rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-4 py-2 text-xs font-medium text-[var(--v-text)] hover:bg-[var(--v-surface-muted)]"
                >
                  Back to Overview
                </button>
              </div>
            </div>
          ) : !publicConfig ? (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]">
              Unable to load the intake form configuration right now. Please refresh and try again.
            </div>
          ) : publicStage === 'landing' ? (
            <PublicLandingView
              settings={activeSettings}
              tracks={activeTracks}
              questionCount={activeQuestions.length}
              aiAvailable={Boolean(publicConfig.aiStatus?.configured)}
              onStartRequest={(trackId) => {
                setPublicInitialTrack(trackId);
                setPublicFormKey((k) => k + 1);
                setPublicStage('form');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onStaffSignIn={() => setShowStaffSignIn(true)}
              onExploreDemo={() => {
                void openExperienceLabEntry();
              }}
            />
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setPublicStage('landing');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--v-text-secondary)] hover:text-[#2563EB] dark:hover:text-[#60A5FA]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to overview
              </button>
              <DomainErrorBoundary domainName="Public Intake Form">
                <Suspense fallback={<DomainLoadingFallback />}>
                  <IntakeFormView
                    key={`public-intake-${publicFormKey}`}
                    publicMode
                    publicAiStatus={publicConfig.aiStatus}
                    questions={activeQuestions}
                    tracks={activeTracks}
                    settings={activeSettings}
                    initialCategory={publicInitialTrack}
                    submitting={publicSubmitting}
                    submitError={publicSubmitError}
                    onCancel={() => setPublicStage('landing')}
                    onSubmit={handlePublicSubmit}
                  />
                </Suspense>
              </DomainErrorBoundary>
            </div>
          )}
        </main>

        <footer className="border-t border-[var(--v-border)] bg-[var(--v-surface)] px-6 py-4 text-center text-[11px] text-[var(--v-text-muted)]">
          No account is needed to submit a testing intake request. Reviewing, assigning, and managing requests requires{' '}
          <button
            type="button"
            onClick={() => setShowStaffSignIn(true)}
            className="font-medium text-[#2563EB] underline dark:text-[#60A5FA]"
          >
            internal staff sign-in
          </button>{' '}
          (Admin, Reviewer, or Team Member).
        </footer>
      </div>
    );
  }

  const currentUser: PortalUser = authUser;

  const handleSubmitRequest = async (payload: {
    title: string;
    applicationName: string;
    businessUnit: string;
    category: TestCategory;
    priority: RequestPriority;
    targetReleaseDate: string;
    environment: string;
    answers: Record<string, AnswerValue>;
    aiFollowUps?: AiFollowUpsRecord;
    editingId?: string;
  }) => {
    try {
      setErrorBanner(null);
      if (payload.editingId) {
        const res = await portalApi.updateRequest(payload.editingId, {
          title: payload.title,
          applicationName: payload.applicationName,
          businessUnit: payload.businessUnit,
          category: payload.category,
          priority: payload.priority,
          targetReleaseDate: payload.targetReleaseDate,
          environment: payload.environment,
          answers: payload.answers,
          ...(payload.aiFollowUps !== undefined
            ? { aiFollowUps: payload.aiFollowUps }
            : {}),
          status: 'submitted',
          activityEvent: {
            action: 'Updated intake specifications and resubmitted for review',
          },
        });
        setPortalState(res.state);
      } else {
        const res = await portalApi.createRequest({
          ...payload,
          categoryLabel: getTrackMeta(payload.category, portalTracks).label,
        });
        setPortalState(res.state);
      }
      setActiveView({ kind: 'dashboard' });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save intake request.');
    }
  };

  const handleStartReview = async (requestId: string) => {
    try {
      const res = await portalApi.updateRequest(requestId, {
        status: 'under_review',
        activityEvent: {
          action: 'Moved ticket to Under Review',
        },
      });
      setPortalState(res.state);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to start review.');
    }
  };

  const handleAssignRequest = async (
    requestId: string,
    assigneeId: string,
    dueDate: string,
    notes: string,
  ) => {
    const assignee = portalState.users.find((u) => u.id === assigneeId);
    if (!assignee) return;
    try {
      const res = await portalApi.updateRequest(requestId, {
        status: 'assigned',
        reviewerNotes: notes,
        assigneeId: assignee.id,
        dueDate,
        activityEvent: {
          action: `Approved & assigned to ${assignee.name}`,
          comment: notes || undefined,
        },
      });
      setPortalState(res.state);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to assign request.');
    }
  };

  const handleRequestChanges = async (requestId: string, notes: string) => {
    try {
      const res = await portalApi.updateRequest(requestId, {
        status: 'changes_requested',
        reviewerNotes: notes,
        activityEvent: {
          action: 'Requested changes from submitter',
          comment: notes,
        },
      });
      setPortalState(res.state);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to request changes.');
    }
  };

  const handleRejectRequest = async (requestId: string, notes: string) => {
    try {
      const res = await portalApi.updateRequest(requestId, {
        status: 'rejected',
        reviewerNotes: notes,
        activityEvent: {
          action: 'Rejected intake request',
          comment: notes,
        },
      });
      setPortalState(res.state);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to reject request.');
    }
  };

  const handleStartExecution = async (requestId: string) => {
    try {
      const res = await portalApi.updateRequest(requestId, {
        status: 'in_progress',
        activityEvent: {
          action: 'Moved status to In Progress — coordination & execution started',
        },
      });
      setPortalState(res.state);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to start execution.');
    }
  };

  const handleUpdateCoordination = async (
    requestId: string,
    coordinationStatus: CoordinationStatus,
    nextStep: string,
    note?: string,
  ) => {
    try {
      setErrorBanner(null);
      const res = await portalApi.updateRequest(requestId, {
        coordinationStatus,
        nextStep,
        activityEvent: {
          action: `Updated coordination status to ${coordinationStatus}`,
          comment: note || nextStep || undefined,
        },
      });
      setPortalState(res.state);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to update coordination status.',
      );
    }
  };

  const handleSaveExecutionReport = async (
    requestId: string,
    report: Omit<ExecutionReport, 'updatedAt' | 'updatedBy'>,
    complete: boolean,
  ) => {
    try {
      const res = await portalApi.updateRequest(requestId, {
        status: complete ? 'completed' : 'in_progress',
        executionReport: report,
        activityEvent: {
          action: complete
            ? `Completed audit with verdict: ${report.verdict}`
            : 'Saved draft execution findings',
        },
      });
      setPortalState(res.state);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save findings.');
    }
  };

  const handleCreateQuestion = async (q: Omit<IntakeQuestion, 'id'>) => {
    const res = await portalApi.createQuestion(q);
    setPortalState(res.state);
  };

  const handleUpdateQuestion = async (q: IntakeQuestion) => {
    const res = await portalApi.updateQuestion(q);
    setPortalState(res.state);
  };

  const handleDeleteQuestion = async (id: string) => {
    const res = await portalApi.deleteQuestion(id);
    setPortalState(res.state);
  };

  const handleReorderQuestions = async (orderedIds: string[]) => {
    const res = await portalApi.reorderQuestions(orderedIds);
    setPortalState(res.state);
  };

  const handleUpdateSettings = async (settings: PortalSettings) => {
    const res = await portalApi.updateSettings(settings);
    setPortalState(res.state);
  };

  const handleCreateTrack = async (track: {
    id: string;
    label: string;
    shortLabel: string;
    description: string;
    isPrimary: boolean;
    enabled: boolean;
  }) => {
    const res = await portalApi.createTrack(track);
    setPortalState(res.state);
    void loadPublicConfig();
  };

  const handleUpdateTrack = async (
    id: string,
    track: {
      label: string;
      shortLabel: string;
      description: string;
      isPrimary: boolean;
      enabled: boolean;
      order?: number;
    },
  ) => {
    const res = await portalApi.updateTrack(id, track);
    setPortalState(res.state);
    void loadPublicConfig();
  };

  const handleDeleteTrack = async (id: string) => {
    const res = await portalApi.deleteTrack(id);
    setPortalState(res.state);
    void loadPublicConfig();
  };

  const handleReorderTracks = async (orderedIds: string[]) => {
    const res = await portalApi.reorderTracks(orderedIds);
    setPortalState(res.state);
    void loadPublicConfig();
  };

  const handleCreateUser = async (user: Omit<PortalUser, 'id'>) => {
    const res = await portalApi.createUser(user);
    setPortalState(res.state);
  };

  const handleUpdateUser = async (user: PortalUser) => {
    const res = await portalApi.updateUser(user);
    setPortalState(res.state);
  };

  const handleSetUserPassword = async (userId: string, password: string) => {
    const res = await portalApi.setUserPassword(userId, password);
    if (res.state) {
      setPortalState(res.state);
    }
  };

  const handleResetDemo = async () => {
    const res = await portalApi.resetDemo();
    setPortalState(res.state);
    setSelectedRequestId(null);
  };

  const renderNavBtn = (
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    active: boolean,
    onClick: () => void,
    compactMode: boolean,
  ) => (
    <button
      key={label}
      type="button"
      title={compactMode ? label : undefined}
      aria-label={compactMode ? label : undefined}
      onClick={onClick}
      className={`flex w-full items-center rounded-lg text-left text-xs font-medium transition-colors ${
        compactMode ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
      } ${
        active
          ? 'bg-[var(--v-primary-soft)] text-[#2563EB] dark:text-[#93C5FD]'
          : 'text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)]'
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {!compactMode && <span className="truncate">{label}</span>}
    </button>
  );

  const renderSidebar = (compactMode: boolean) => (
    <div className="flex h-full flex-col justify-between bg-[var(--v-surface)]">
      <div className={`space-y-5 ${compactMode ? 'p-3' : 'p-4'}`}>
        <div className={`flex items-center border-b border-[var(--v-border)] pb-3.5 ${compactMode ? 'justify-center' : 'justify-between gap-2'}`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#172554] text-xs font-bold text-white dark:bg-[#2563EB]">
              V
            </div>
            {!compactMode && (
              <div className="min-w-0 truncate font-display text-base font-bold tracking-tight text-[var(--v-text)]">
                {portalState.settings.portalName}
              </div>
            )}
          </div>
          {!compactMode && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden rounded-md p-1 text-[var(--v-text-muted)] hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)] lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {compactMode && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="hidden w-full items-center justify-center rounded-lg p-2 text-[var(--v-text-muted)] hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)] lg:flex"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <div>
          {!compactMode && (
            <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--v-text-muted)]">
              Workspace
            </div>
          )}
          <nav className="space-y-1" aria-label="Primary navigation">
            {currentRole === 'submitter' && (
              <>
                {renderNavBtn('My Requests', LayoutDashboard, activeView.kind === 'dashboard', () => {
                  setActiveView({ kind: 'dashboard' });
                  setMobileNavOpen(false);
                }, compactMode)}
                {renderNavBtn('Submit New Request', Plus, activeView.kind === 'new_request', () => {
                  setActiveView({ kind: 'new_request' });
                  setMobileNavOpen(false);
                }, compactMode)}
              </>
            )}

            {currentRole === 'reviewer' && (
              <>
                {renderNavBtn('Triage Queue', ShieldCheck, activeView.kind === 'dashboard' && reviewerTab === 'queue', () => {
                  setActiveView({ kind: 'dashboard' });
                  setReviewerTab('queue');
                  setMobileNavOpen(false);
                }, compactMode)}
                {renderNavBtn('Question Branching', GitBranch, activeView.kind === 'dashboard' && reviewerTab === 'branching', () => {
                  setActiveView({ kind: 'dashboard' });
                  setReviewerTab('branching');
                  setMobileNavOpen(false);
                }, compactMode)}
                {renderNavBtn('Application Intelligence', Brain, activeView.kind === 'intelligence', () => {
                  setActiveView({ kind: 'intelligence' });
                  setMobileNavOpen(false);
                }, compactMode)}
              </>
            )}

            {currentRole === 'team_member' && (
              <>
                {renderNavBtn('Assigned Tasks', Wrench, activeView.kind === 'dashboard', () => {
                  setActiveView({ kind: 'dashboard' });
                  setMobileNavOpen(false);
                }, compactMode)}
                {renderNavBtn('Application Intelligence', Brain, activeView.kind === 'intelligence', () => {
                  setActiveView({ kind: 'intelligence' });
                  setMobileNavOpen(false);
                }, compactMode)}
              </>
            )}

            {currentRole === 'admin' && (
              <>
                {renderNavBtn('Application Intelligence', Brain, activeView.kind === 'intelligence', () => {
                  setActiveView({ kind: 'intelligence' });
                  setMobileNavOpen(false);
                }, compactMode)}
                {(
                  [
                    { id: 'overview', icon: LayoutDashboard },
                    { id: 'tracks', icon: Layers },
                    { id: 'form_builder', icon: SlidersHorizontal },
                    { id: 'portal_settings', icon: Settings },
                    { id: 'integrations', icon: Sparkles },
                    { id: 'intelligence', icon: Activity },
                    { id: 'users', icon: Users },
                  ] as const
                ).map(({ id, icon }) =>
                  renderNavBtn(
                    ADMIN_PAGE_META[id].navLabel,
                    icon,
                    activeView.kind === 'dashboard' && adminTab === id,
                    () => {
                      setActiveView({ kind: 'dashboard' });
                      setAdminTab(id);
                      setMobileNavOpen(false);
                    },
                    compactMode,
                  ),
                )}
              </>
            )}
          </nav>
        </div>
      </div>

      <div className={`border-t border-[var(--v-border)] ${compactMode ? 'p-3' : 'p-4'}`}>
        {compactMode ? (
          <button
            type="button"
            onClick={handleSignOut}
            title={`Sign out (${authUser.name})`}
            aria-label="Sign out"
            className="flex w-full items-center justify-center rounded-lg border border-[var(--v-border-strong)] p-2 text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <div className="space-y-2.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--v-text)]">{authUser.name}</div>
              <div className="text-[11px] text-[#2563EB] dark:text-[#60A5FA]">{ROLE_META[currentRole].label}</div>
              <div className="truncate font-mono text-[10px] text-[var(--v-text-muted)]">{authUser.email}</div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--v-canvas)] text-[var(--v-text)] transition-colors duration-150">
      {demoActive && demoPersona && demoCatalog && (
        <DemoControlBar
          personas={demoCatalog.personas}
          scenarios={demoCatalog.scenarios}
          activePersona={demoPersona}
          activeScenarioId={demoScenarioId}
          virtualClockOffsetDays={demoVirtualClockOffset}
          presentationMode={presentationMode}
          busy={demoBusy}
          onSwitchPersona={handleDemoSwitchPersona}
          onSwitchScenario={handleDemoSwitchScenario}
          onAdvanceClock={handleDemoAdvanceClock}
          onStartTour={(tourId) => {
            setActiveTourId(tourId);
            setActiveTourStep(0);
          }}
          onTogglePresentation={() => setPresentationMode((p) => !p)}
          onReset={handleDemoReset}
          onExit={handleDemoExit}
        />
      )}
      <div className="flex min-h-0 flex-1">
      <aside
        className={`hidden shrink-0 border-r border-[var(--v-border)] bg-[var(--v-surface)] transition-[width] duration-200 lg:block ${
          sidebarCollapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">{renderSidebar(sidebarCollapsed)}</div>
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 overflow-y-auto border-r border-[var(--v-border)] bg-[var(--v-surface)] shadow-xl">
            <div className="flex items-center justify-end border-b border-[var(--v-border)] px-4 py-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded p-1 text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {renderSidebar(false)}
          </div>
          <div
            className="flex-1 bg-slate-950/45"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[var(--v-border)] bg-[var(--v-surface)]/95 px-6 py-3 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-[var(--v-border-strong)] p-1.5 text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="truncate text-xs font-medium text-[var(--v-text-secondary)]">
              {breadcrumbTrail}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Open command palette"
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs text-[var(--v-text-muted)] transition-colors hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)] whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Search…</span>
              <span className="hidden font-mono text-[10px] opacity-75 md:inline">⌘K</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-pressed={theme === 'dark'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text-secondary)] transition-colors hover:bg-[var(--v-surface-muted)] hover:text-[var(--v-text)] whitespace-nowrap"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#FCD34D]" aria-hidden="true" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            {currentRole === 'submitter' && activeView.kind === 'dashboard' && (
              <button
                type="button"
                onClick={() => setActiveView({ kind: 'new_request' })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Request
              </button>
            )}

            {currentRole === 'admin' && activeView.kind === 'dashboard' && (
              <button
                type="button"
                onClick={() => setActiveView({ kind: 'preview_form' })}
                className="hidden rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs font-medium text-[var(--v-text)] hover:bg-[var(--v-surface-muted)] whitespace-nowrap sm:inline-flex"
              >
                Preview Form
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 py-6">
          {authStatus.demoMode && !demoActive && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E] dark:border-[#92400E]/70 dark:bg-[#451A03]/55 dark:text-[#FDE68A]">
              <Info className="h-4 w-4 shrink-0" />
              <span>
                <strong>Demo Mode Active</strong> (<code className="font-mono">VERITAS_DEMO_MODE=true</code>): Isolated synthetic demo requests and mock MCP previews are visible.
              </span>
            </div>
          )}

          {portalState.settings.announcementBanner.trim() && (
            <div className="mb-6 flex items-start gap-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1E3A8A] dark:border-[#1E40AF]/60 dark:bg-[#172554]/50 dark:text-[#BFDBFE]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
              <span className="leading-relaxed">{portalState.settings.announcementBanner}</span>
            </div>
          )}

          {errorBanner && (
            <div className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#B91C1C] dark:text-[#F87171]" />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <SkeletonBlock className="h-8 w-64" />
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <SkeletonBlock key={n} className="h-24 w-full" />
                ))}
              </div>
              <SkeletonBlock className="h-64 w-full" />
            </div>
          ) : (
            <DomainErrorBoundary domainName="Workspace Domain">
              <Suspense fallback={<DomainLoadingFallback />}>
                {activeView.kind === 'new_request' ? (
                  <IntakeFormView
                    questions={portalState.questions}
                    tracks={portalTracks}
                    settings={portalState.settings}
                    currentUser={currentUser}
                    demoLabMode={demoActive}
                    initialCategory={activeView.initialCategory}
                    editingRequest={activeView.editing}
                    key={activeView.editing?.id || activeView.initialCategory || 'new'}
                    onCancel={() => setActiveView({ kind: 'dashboard' })}
                    onSubmit={handleSubmitRequest}
                  />
                ) : activeView.kind === 'preview_form' ? (
                  <IntakeFormView
                    questions={portalState.questions}
                    tracks={portalTracks}
                    settings={portalState.settings}
                    currentUser={currentUser}
                    initialCategory={activeView.initialCategory}
                    key={`preview-${activeView.initialCategory || 'default'}`}
                    previewMode
                    onCancel={() => setActiveView({ kind: 'dashboard' })}
                    onSubmit={() => {}}
                  />
                ) : activeView.kind === 'intelligence' ? (
                  <ApplicationRegistryPage currentUser={currentUser} />
                ) : currentRole === 'submitter' ? (
                  <SubmitterDashboard
                    requests={portalState.requests}
                    tracks={portalTracks}
                    settings={portalState.settings}
                    currentUser={currentUser}
                    onStartNewRequest={(cat) =>
                      setActiveView({ kind: 'new_request', initialCategory: cat })
                    }
                    onSelectRequest={(req) => setSelectedRequestId(req.id)}
                    onEditResubmit={(req) =>
                      setActiveView({ kind: 'new_request', editing: req })
                    }
                  />
                ) : currentRole === 'reviewer' ? (
                  <ReviewerDashboard
                    requests={portalState.requests}
                    questions={portalState.questions}
                    tracks={portalTracks}
                    users={portalState.users}
                    currentUser={currentUser}
                    activeTab={reviewerTab}
                    onChangeTab={setReviewerTab}
                    onSelectRequest={(req) => setSelectedRequestId(req.id)}
                    onQuickAssign={handleAssignRequest}
                  />
                ) : currentRole === 'team_member' ? (
                  <TeamMemberDashboard
                    requests={portalState.requests}
                    tracks={portalTracks}
                    currentUser={currentUser}
                    onSelectRequest={(req) => setSelectedRequestId(req.id)}
                    onStartExecution={handleStartExecution}
                  />
                ) : (
                  <AdminDashboard
                    activeTab={adminTab}
                    onChangeTab={setAdminTab}
                    requests={portalState.requests}
                    questions={portalState.questions}
                    tracks={portalTracks}
                    settings={portalState.settings}
                    users={portalState.users}
                    currentUser={currentUser}
                    onSelectRequest={(req) => setSelectedRequestId(req.id)}
                    onCreateQuestion={handleCreateQuestion}
                    onUpdateQuestion={handleUpdateQuestion}
                    onDeleteQuestion={handleDeleteQuestion}
                    onReorderQuestions={handleReorderQuestions}
                    onUpdateSettings={handleUpdateSettings}
                    onCreateTrack={handleCreateTrack}
                    onUpdateTrack={handleUpdateTrack}
                    onDeleteTrack={handleDeleteTrack}
                    onReorderTracks={handleReorderTracks}
                    onCreateUser={handleCreateUser}
                    onUpdateUser={handleUpdateUser}
                    onSetUserPassword={handleSetUserPassword}
                    onPreviewForm={(track) =>
                      setActiveView({ kind: 'preview_form', initialCategory: track })
                    }
                    onResetDemo={handleResetDemo}
                    demoMode={authStatus.demoMode}
                  />
                )}
              </Suspense>
            </DomainErrorBoundary>
          )}
        </main>
      </div>

      {selectedRequest && (
        <DomainErrorBoundary domainName="Request Details">
          <Suspense fallback={null}>
            <RequestDetailDrawer
              request={selectedRequest}
              questions={portalState.questions}
              tracks={portalTracks}
              users={portalState.users}
              currentRole={currentRole}
              currentUser={currentUser}
              onClose={() => setSelectedRequestId(null)}
              onEditResubmit={(req) => {
                setSelectedRequestId(null);
                setActiveView({ kind: 'new_request', editing: req });
              }}
              onStartReview={handleStartReview}
              onAssignRequest={handleAssignRequest}
              onRequestChanges={handleRequestChanges}
              onRejectRequest={handleRejectRequest}
              onStartExecution={handleStartExecution}
              onUpdateCoordination={handleUpdateCoordination}
              onSaveExecutionReport={handleSaveExecutionReport}
            />
          </Suspense>
        </DomainErrorBoundary>
      )}
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        actions={commandActions}
        requests={portalState.requests}
        onSelectRequest={(reqId) => setSelectedRequestId(reqId)}
        theme={theme}
        onToggleTheme={toggleTheme}
        density={density}
        onToggleDensity={toggleDensity}
      />
      </div>
      {demoActive && activeTourId && (
        <GuidedTourOverlay
          tour={DEMO_TOURS.find((t) => t.id === activeTourId) || null}
          stepIndex={activeTourStep}
          onSelectTour={(tourId) => {
            setActiveTourId(tourId);
            setActiveTourStep(0);
          }}
          onStepChange={handleTourStepChange}
          onClose={() => setActiveTourId(null)}
        />
      )}
    </div>
  );
}
