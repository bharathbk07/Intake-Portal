import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  Info,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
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
import { portalApi, setAuthToken, setOnUnauthorized } from './utils/api';
import { AdminDashboard, AdminTab } from './components/admin/AdminDashboard';
import { AuthGate } from './components/auth/AuthGate';
import { IntakeFormView } from './components/intake/IntakeFormView';
import { RequestDetailDrawer } from './components/requests/RequestDetailDrawer';
import { ReviewerDashboard, ReviewerTab } from './components/dashboards/ReviewerDashboard';
import { SubmitterDashboard } from './components/dashboards/SubmitterDashboard';
import { TeamMemberDashboard } from './components/dashboards/TeamMemberDashboard';

type ActiveView =
  | { kind: 'dashboard' }
  | { kind: 'new_request'; initialCategory?: TestCategory; editing?: IntakeRequest | null }
  | { kind: 'preview_form'; initialCategory?: TestCategory };

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authUser, setAuthUser] = useState<PortalUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [showStaffSignIn, setShowStaffSignIn] = useState(false);

  const [publicConfig, setPublicConfig] = useState<PublicIntakeConfigResponse | null>(null);
  const [publicSubmitting, setPublicSubmitting] = useState(false);
  const [publicSubmitError, setPublicSubmitError] = useState('');
  const [publicReceipt, setPublicReceipt] = useState<PublicIntakeSubmitResponse | null>(null);
  const [publicFormKey, setPublicFormKey] = useState(0);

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
    setOnUnauthorized(() => {
      setAuthUser(null);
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
    if (currentRole === 'admin') {
      const tabLabel =
        adminTab === 'form_builder'
          ? 'Dynamic Form Builder'
          : adminTab === 'portal_governance'
            ? 'Portal & User Governance'
            : 'System Overview';
      return `${portalState.settings.portalName} / Admin / ${tabLabel}`;
    }
    if (currentRole === 'reviewer') {
      const tabLabel =
        reviewerTab === 'branching' ? 'Question Branching' : 'Triage & Assignment Queue';
      return `${portalState.settings.portalName} / Reviewer / ${tabLabel}`;
    }
    return `${portalState.settings.portalName} / ${roleLabel}`;
  }, [portalState.settings.portalName, currentRole, activeView, adminTab, reviewerTab]);

  // Show loading skeleton while verifying server session status
  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#CBD5E1] border-t-[#1D4ED8] dark:border-[#334155] dark:border-t-[#60A5FA]" />
      </div>
    );
  }

  // Unauthenticated view: open the public intake form directly; staff sign in separately
  if (!authUser || !authStatus) {
    if (showStaffSignIn) {
      return (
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
      );
    }

    const activeSettings = publicConfig?.settings || INITIAL_PORTAL_STATE.settings;
    const activeQuestions = publicConfig?.questions || [];
    const activeTracks = resolveTracks(publicConfig?.tracks);

    return (
      <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A] transition-colors duration-150 dark:bg-[#0B1120] dark:text-[#F1F5F9]">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-6 py-3.5 dark:border-[#1E293B] dark:bg-[#0F172A]">
          <div className="min-w-0">
            <div className="font-display text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
              {activeSettings.portalName}
            </div>
            <p className="truncate text-xs text-[#64748B] dark:text-[#94A3B8]">
              {activeSettings.portalTagline}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-pressed={theme === 'dark'}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155]"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#FCD34D]" aria-hidden="true" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                  <span>Dark</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowStaffSignIn(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] whitespace-nowrap dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#F1F5F9] dark:hover:bg-[#334155]"
            >
              <Lock className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
              <span>Internal Sign In</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 py-8">
          {publicConfig?.demoMode && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E] dark:border-[#92400E]/70 dark:bg-[#451A03]/55 dark:text-[#FDE68A]">
              <Info className="h-4 w-4 shrink-0" />
              <span>
                <strong>Demo Mode Active</strong> (<code className="font-mono">VERITAS_DEMO_MODE=true</code>)
              </span>
            </div>
          )}

          {activeSettings.announcementBanner.trim() && (
            <div className="mb-6 flex items-start gap-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1E3A8A] dark:border-[#1E40AF]/60 dark:bg-[#172554]/50 dark:text-[#BFDBFE]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
              <span className="leading-relaxed">{activeSettings.announcementBanner}</span>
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

          {publicReceipt ? (
            <div className="mx-auto max-w-2xl rounded-xl border border-[#BBF7D0] bg-white p-8 shadow-xs dark:border-[#166534]/70 dark:bg-[#0F172A]">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#15803D] dark:text-[#86EFAC]" />
                <div className="min-w-0 flex-1">
                  <h1 className="text-xl font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Intake Request Submitted
                  </h1>
                  <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
                    Your request has been saved and queued for review by the Internal Testing Reviewer team.
                  </p>

                  <dl className="mt-5 grid grid-cols-1 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs sm:grid-cols-2 dark:border-[#1E293B] dark:bg-[#0B1120]">
                    <div>
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Reference ID</dt>
                      <dd className="mt-0.5 font-mono text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                        {publicReceipt.createdId}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Testing Track</dt>
                      <dd className="mt-0.5 font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        {getTrackMeta(publicReceipt.category, activeTracks).label}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Status</dt>
                      <dd className="mt-0.5 font-medium text-[#15803D] dark:text-[#86EFAC]">
                        Submitted
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Submitted At</dt>
                      <dd className="mt-0.5 font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                        {publicReceipt.submittedAt}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs leading-relaxed text-[#475569] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#94A3B8]">
                    <strong className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      Tracking limitation:
                    </strong>{' '}
                    {publicReceipt.trackingNote}
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setPublicReceipt(null);
                        setPublicSubmitError('');
                        setPublicFormKey((k) => k + 1);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Submit Another Request
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowStaffSignIn(true)}
                      className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155]"
                    >
                      Internal Staff Sign In
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : !publicConfig ? (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]">
              Unable to load the intake form configuration right now. Please refresh and try again.
            </div>
          ) : (
            <IntakeFormView
              key={`public-intake-${publicFormKey}`}
              publicMode
              publicAiStatus={publicConfig.aiStatus}
              questions={activeQuestions}
              tracks={activeTracks}
              settings={activeSettings}
              submitting={publicSubmitting}
              submitError={publicSubmitError}
              onCancel={() => {}}
              onSubmit={handlePublicSubmit}
            />
          )}
        </main>

        <footer className="border-t border-[#E2E8F0] bg-white px-6 py-4 text-center text-[11px] text-[#64748B] dark:border-[#1E293B] dark:bg-[#0F172A] dark:text-[#94A3B8]">
          No account is needed to submit a testing intake request. Reviewing, assigning, and managing requests requires{' '}
          <button
            type="button"
            onClick={() => setShowStaffSignIn(true)}
            className="font-medium text-[#1D4ED8] underline dark:text-[#60A5FA]"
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

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#0F172A]">
      <div className="space-y-6 p-5">
        <div className="border-b border-[#E2E8F0] pb-4 dark:border-[#1E293B]">
          <div className="font-display text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            {portalState.settings.portalName}
          </div>
          <p className="mt-1 text-xs leading-snug text-[#64748B] dark:text-[#94A3B8]">
            {portalState.settings.portalTagline}
          </p>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-[#1E293B] dark:bg-[#0B1120]">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
            Signed In
          </div>
          <div className="mt-1 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            {authUser.name}
          </div>
          <div className="text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
            {ROLE_META[currentRole].label}
          </div>
          <div className="mt-0.5 truncate font-mono text-[10px] text-[#64748B] dark:text-[#94A3B8]">
            {authUser.email}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">Navigation</div>
          <nav className="mt-2 space-y-1">
            {currentRole === 'submitter' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView({ kind: 'dashboard' });
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    activeView.kind === 'dashboard'
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/70 dark:text-[#93C5FD]'
                      : 'text-[#334155] hover:bg-[#F8FAFC] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]'
                  }`}
                >
                  <LayoutDashboard className="h-4 w-4 shrink-0" />
                  <span>My Requests</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView({ kind: 'new_request' });
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    activeView.kind === 'new_request'
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/70 dark:text-[#93C5FD]'
                      : 'text-[#334155] hover:bg-[#F8FAFC] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]'
                  }`}
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  <span>Submit New Request</span>
                </button>
              </>
            )}

            {currentRole === 'reviewer' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView({ kind: 'dashboard' });
                    setReviewerTab('queue');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    reviewerTab === 'queue'
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/70 dark:text-[#93C5FD]'
                      : 'text-[#334155] hover:bg-[#F8FAFC] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>Triage & Assignment Queue</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView({ kind: 'dashboard' });
                    setReviewerTab('branching');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    reviewerTab === 'branching'
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/70 dark:text-[#93C5FD]'
                      : 'text-[#334155] hover:bg-[#F8FAFC] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]'
                  }`}
                >
                  <GitBranch className="h-4 w-4 shrink-0" />
                  <span>Question Branching</span>
                </button>
              </>
            )}

            {currentRole === 'team_member' && (
              <button
                type="button"
                onClick={() => {
                  setActiveView({ kind: 'dashboard' });
                  setMobileNavOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-md bg-[#EFF6FF] px-3 py-2 text-left text-xs font-medium text-[#1D4ED8] dark:bg-[#172554]/70 dark:text-[#93C5FD]"
              >
                <Wrench className="h-4 w-4 shrink-0" />
                <span>Assigned Testing Tasks</span>
              </button>
            )}

            {currentRole === 'admin' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView({ kind: 'dashboard' });
                    setAdminTab('overview');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    activeView.kind === 'dashboard' && adminTab === 'overview'
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/70 dark:text-[#93C5FD]'
                      : 'text-[#334155] hover:bg-[#F8FAFC] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]'
                  }`}
                >
                  <LayoutDashboard className="h-4 w-4 shrink-0" />
                  <span>System Overview</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView({ kind: 'dashboard' });
                    setAdminTab('form_builder');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    activeView.kind === 'dashboard' && adminTab === 'form_builder'
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/70 dark:text-[#93C5FD]'
                      : 'text-[#334155] hover:bg-[#F8FAFC] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]'
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0" />
                  <span>Dynamic Form Builder</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView({ kind: 'dashboard' });
                    setAdminTab('portal_governance');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    activeView.kind === 'dashboard' && adminTab === 'portal_governance'
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/70 dark:text-[#93C5FD]'
                      : 'text-[#334155] hover:bg-[#F8FAFC] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]'
                  }`}
                >
                  <Settings className="h-4 w-4 shrink-0" />
                  <span>Portal & User Controls</span>
                </button>
              </>
            )}
          </nav>
        </div>
      </div>

      <div className="border-t border-[#E2E8F0] p-5 text-[11px] text-[#64748B] dark:border-[#1E293B] dark:text-[#94A3B8]">
        <div className="font-medium text-[#334155] dark:text-[#E2E8F0]">{ROLE_META[currentRole].label}</div>
        <p className="mt-0.5 leading-relaxed">{ROLE_META[currentRole].description}</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#0F172A] transition-colors duration-150 dark:bg-[#0B1120] dark:text-[#F1F5F9]">
      <aside className="hidden w-64 shrink-0 border-r border-[#E2E8F0] bg-white lg:block dark:border-[#1E293B] dark:bg-[#0F172A]">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 overflow-y-auto border-r border-[#E2E8F0] bg-white shadow-xl dark:border-[#1E293B] dark:bg-[#0F172A]">
            <div className="flex items-center justify-end border-b border-[#E2E8F0] px-4 py-3 dark:border-[#1E293B]">
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded p-1 text-[#475569] hover:bg-[#F1F5F9] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {sidebarContent}
          </div>
          <div
            className="flex-1 bg-[#0F172A]/40 dark:bg-black/60"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-6 py-3.5 dark:border-[#1E293B] dark:bg-[#0F172A]">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded border border-[#CBD5E1] p-1.5 text-[#334155] hover:bg-[#F8FAFC] lg:hidden dark:border-[#334155] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="truncate text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
              {breadcrumbTrail}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-pressed={theme === 'dark'}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] whitespace-nowrap shrink-0 dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155] dark:hover:text-white dark:focus-visible:outline-[#60A5FA]"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#FCD34D]" aria-hidden="true" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                  <span>Dark</span>
                </>
              )}
            </button>

            {currentRole === 'submitter' && activeView.kind === 'dashboard' && (
              <button
                type="button"
                onClick={() => setActiveView({ kind: 'new_request' })}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Intake Request
              </button>
            )}

            {currentRole === 'admin' && activeView.kind === 'dashboard' && (
              <button
                type="button"
                onClick={() => setActiveView({ kind: 'preview_form' })}
                className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0 dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#F1F5F9] dark:hover:bg-[#334155]"
              >
                Preview Intake Form
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 py-6">
          {authStatus.demoMode && (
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
              <div className="h-8 w-64 animate-pulse rounded bg-[#E2E8F0] dark:bg-[#1E293B]" />
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 animate-pulse rounded-lg border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#0F172A]"
                  />
                ))}
              </div>
              <div className="h-64 animate-pulse rounded-lg border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#0F172A]" />
            </div>
          ) : activeView.kind === 'new_request' ? (
            <IntakeFormView
              questions={portalState.questions}
              tracks={portalTracks}
              settings={portalState.settings}
              currentUser={currentUser}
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
        </main>
      </div>

      {selectedRequest && (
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
      )}
    </div>
  );
}
