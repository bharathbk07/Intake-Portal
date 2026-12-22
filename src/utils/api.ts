import {
  AiConnectionStatus,
  AiFollowUpsResponse,
  AiRuntimeSettings,
  AnswerValue,
  AuthSessionResponse,
  AuthStatus,
  IntakeQuestion,
  McpConnection,
  McpConnectionInput,
  McpDemoScenario,
  McpSettings,
  McpStatus,
  PortalSettings,
  PortalState,
  PortalUser,
  PublicIntakeConfigResponse,
  PublicIntakeSubmitResponse,
  RequestKnowledgeBase,
  RequestPriority,
  TestCategory,
  TestTrack,
} from '../types/portal';

// Keep session tokens strictly in JS memory — never in localStorage or sessionStorage.
let inMemoryToken: string | null = null;
let demoLabToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function setDemoLabToken(token: string | null) {
  demoLabToken = token;
}

export function isDemoLabActive(): boolean {
  return Boolean(demoLabToken);
}

export function setOnUnauthorized(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

export async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const { headers, ...rest } = options || {};
  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && rest.body !== undefined) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  // When inside Veritas Experience Lab, transparently route all /api/* calls
  // (excluding explicit /api/demo/v1/* calls) to the isolated Demo BFF.
  let targetUrl = url;
  const isDirectDemoCall = url.startsWith('/api/demo/v1/');
  const isPublicRoute = url.startsWith('/api/public/');
  const activeDemoMode = Boolean(demoLabToken) && !isDirectDemoCall;

  if (activeDemoMode && url.startsWith('/api/')) {
    targetUrl = `/api/demo/v1${url.slice('/api'.length)}`;
    mergedHeaders.set('Authorization', `Bearer ${demoLabToken}`);
  } else if (isDirectDemoCall && demoLabToken && !mergedHeaders.has('Authorization')) {
    mergedHeaders.set('Authorization', `Bearer ${demoLabToken}`);
  } else if (inMemoryToken && !isPublicRoute && !isDirectDemoCall && !mergedHeaders.has('Authorization')) {
    mergedHeaders.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(targetUrl, {
    ...rest,
    headers: mergedHeaders,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (
    res.status === 401 &&
    !isPublicRoute &&
    !isDirectDemoCall &&
    !url.startsWith('/api/auth/login') &&
    !url.startsWith('/api/auth/status')
  ) {
    if (activeDemoMode) {
      demoLabToken = null;
      onUnauthorizedHandler?.();
    } else if (inMemoryToken) {
      inMemoryToken = null;
      onUnauthorizedHandler?.();
    }
  }
  if (!res.ok) {
    throw new Error(data?.detail || data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface DemoPersona {
  id: string;
  role: 'submitter' | 'reviewer' | 'team_member' | 'admin';
  userId: string;
  name: string;
  email: string;
  title: string;
  displayName: string;
  shortLabel: string;
  description: string;
  capabilities: string[];
  suggestedJourney: string;
  accent: string;
}

export interface DemoScenario {
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  summary: string;
  focusAppId: string;
  recommendedPersona: string;
  outcomeTag: string;
  highlight: string;
}

export interface DemoDatasetProfile {
  id: string;
  label: string;
  appCount: number;
  requestCount: number;
  docsPerApp: number;
}

export interface DemoCatalogResponse {
  name: string;
  tagline: string;
  demoEnvironment: boolean;
  personas: DemoPersona[];
  scenarios: DemoScenario[];
  profiles: DemoDatasetProfile[];
  stats: { activeSandboxes: number; activeSessions: number; maxSandboxes: number };
}

export interface DemoSessionResponse {
  token: string;
  user: PortalUser;
  persona: DemoPersona;
  scenarioId: string;
  profile: string;
  expiresAt: string;
  virtualClockOffsetDays: number;
}

export const demoLabApi = {
  getCatalog: () => requestJson<DemoCatalogResponse>('/api/demo/v1/catalog'),

  startSession: (payload: { personaId: string; scenarioId?: string; profile?: string }) =>
    requestJson<DemoSessionResponse>('/api/demo/v1/session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  switchPersona: (personaId: string) =>
    requestJson<DemoSessionResponse>('/api/demo/v1/session/persona', {
      method: 'POST',
      body: JSON.stringify({ personaId }),
    }),

  switchScenario: (scenarioId: string) =>
    requestJson<{
      ok: boolean;
      scenarioId: string;
      profile: string;
      virtualClockOffsetDays: number;
      state: PortalState;
    }>('/api/demo/v1/session/scenario', {
      method: 'POST',
      body: JSON.stringify({ scenarioId }),
    }),

  resetSandbox: (profile?: string) =>
    requestJson<{
      ok: boolean;
      scenarioId: string;
      profile: string;
      virtualClockOffsetDays: number;
      state: PortalState;
    }>('/api/demo/v1/session/reset', {
      method: 'POST',
      body: JSON.stringify(profile ? { profile } : {}),
    }),

  advanceClock: (days = 1) =>
    requestJson<{ ok: boolean; virtualClockOffsetDays: number; simulatedDate: string }>(
      '/api/demo/v1/session/clock/advance',
      { method: 'POST', body: JSON.stringify({ days }) },
    ),

  endSession: () =>
    requestJson<{ ok: boolean }>('/api/demo/v1/session/logout', { method: 'POST' }),
};

export const portalApi = {
  getPublicIntakeConfig: () =>
    requestJson<PublicIntakeConfigResponse>('/api/public/intake/config'),

  generatePublicAiFollowUps: (payload: {
    category: TestCategory;
    title: string;
    applicationName: string;
    businessUnit: string;
    priority: RequestPriority;
    targetReleaseDate: string;
    environment: string;
    answers: Record<string, AnswerValue>;
  }) =>
    requestJson<AiFollowUpsResponse>('/api/public/intake/follow-ups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitPublicIntakeRequest: (payload: Record<string, unknown>) =>
    requestJson<PublicIntakeSubmitResponse>('/api/public/intake/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAuthStatus: () => requestJson<AuthStatus>('/api/auth/status'),

  claimAdmin: (password: string) =>
    requestJson<AuthSessionResponse>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  login: (email: string, password: string) =>
    requestJson<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  setUserPassword: (userId: string, password: string, currentPassword?: string) =>
    requestJson<{ ok: boolean; state?: PortalState }>('/api/auth/set-password', {
      method: 'POST',
      body: JSON.stringify({
        userId,
        password,
        ...(currentPassword !== undefined ? { currentPassword } : {}),
      }),
    }),

  getState: () => requestJson<PortalState>('/api/portal'),

  createRequest: (payload: Record<string, unknown>) =>
    requestJson<{ createdId: string; state: PortalState }>('/api/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRequest: (id: string, payload: Record<string, unknown>) =>
    requestJson<{ state: PortalState }>(`/api/requests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  createQuestion: (question: Omit<IntakeQuestion, 'id'> & { id?: string }) =>
    requestJson<{ state: PortalState }>('/api/questions', {
      method: 'POST',
      body: JSON.stringify(question),
    }),

  updateQuestion: (question: IntakeQuestion) =>
    requestJson<{ state: PortalState }>(
      `/api/questions/${encodeURIComponent(question.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(question),
      },
    ),

  deleteQuestion: (id: string) =>
    requestJson<{ state: PortalState }>(`/api/questions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  reorderQuestions: (orderedIds: string[]) =>
    requestJson<{ state: PortalState }>('/api/questions/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    }),

  updateSettings: (settings: PortalSettings) =>
    requestJson<{ state: PortalState }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  createTrack: (track: {
    id: string;
    label: string;
    shortLabel: string;
    description: string;
    isPrimary: boolean;
    enabled: boolean;
    order?: number;
  }) =>
    requestJson<{ id: string; state: PortalState }>('/api/tracks', {
      method: 'POST',
      body: JSON.stringify(track),
    }),

  updateTrack: (
    id: string,
    track: Partial<Pick<TestTrack, 'label' | 'shortLabel' | 'description' | 'isPrimary' | 'enabled' | 'order'>>,
  ) =>
    requestJson<{ id: string; state: PortalState }>(`/api/tracks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(track),
    }),

  deleteTrack: (id: string) =>
    requestJson<{ state: PortalState }>(`/api/tracks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  reorderTracks: (orderedIds: string[]) =>
    requestJson<{ state: PortalState }>('/api/tracks/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    }),

  createUser: (user: Omit<PortalUser, 'id'> & { id?: string }) =>
    requestJson<{ state: PortalState }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(user),
    }),

  updateUser: (user: PortalUser) =>
    requestJson<{ state: PortalState }>(`/api/users/${encodeURIComponent(user.id)}`, {
      method: 'PUT',
      body: JSON.stringify(user),
    }),

  resetDemo: () =>
    requestJson<{ state: PortalState }>('/api/reset-demo', {
      method: 'POST',
    }),

  getAiStatus: () => requestJson<AiConnectionStatus>('/api/ai/status'),

  getAiSettings: () =>
    requestJson<{ settings: AiRuntimeSettings; status: AiConnectionStatus }>('/api/ai/settings'),

  updateAiSettings: (
    settings: Pick<
      AiRuntimeSettings,
      'enabled' | 'model' | 'timeoutMs' | 'mockFallbackEnabled' | 'maxQuestions'
    >,
  ) =>
    requestJson<{ settings: AiRuntimeSettings; status: AiConnectionStatus }>('/api/ai/settings', {
      method: 'PUT',
      body: JSON.stringify({
        enabled: Boolean(settings.enabled),
        model: String(settings.model ?? '').trim(),
        timeoutMs: Number(settings.timeoutMs),
        mockFallbackEnabled: Boolean(settings.mockFallbackEnabled),
        maxQuestions: Number(settings.maxQuestions),
      }),
    }),

  generateAiFollowUps: (payload: {
    category: TestCategory;
    title: string;
    applicationName: string;
    businessUnit: string;
    priority: RequestPriority;
    targetReleaseDate: string;
    environment: string;
    answers: Record<string, AnswerValue>;
    questionLabels: Record<string, string>;
  }) =>
    requestJson<AiFollowUpsResponse>('/api/ai/follow-ups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMcpSettings: () =>
    requestJson<{
      settings: McpSettings;
      connections: McpConnection[];
      status: McpStatus;
    }>('/api/mcp/settings'),

  updateMcpSettings: (
    settings: Pick<
      McpSettings,
      | 'enabled'
      | 'mode'
      | 'autoRunOnAssign'
      | 'jiraEnabled'
      | 'confluenceEnabled'
      | 'timeoutMs'
      | 'allowedJiraProjects'
      | 'allowedConfluenceSpaces'
      | 'enabledTools'
      | 'demoScenario'
    >,
  ) =>
    requestJson<{
      settings: McpSettings;
      connections: McpConnection[];
      status: McpStatus;
    }>('/api/mcp/settings', {
      method: 'PUT',
      body: JSON.stringify({
        enabled: Boolean(settings.enabled),
        mode: settings.mode,
        autoRunOnAssign: Boolean(settings.autoRunOnAssign),
        jiraEnabled: Boolean(settings.jiraEnabled),
        confluenceEnabled: Boolean(settings.confluenceEnabled),
        timeoutMs: Number(settings.timeoutMs),
        allowedJiraProjects: settings.allowedJiraProjects,
        allowedConfluenceSpaces: settings.allowedConfluenceSpaces,
        enabledTools: settings.enabledTools,
        demoScenario: settings.demoScenario,
      }),
    }),

  listMcpConnections: () =>
    requestJson<{ connections: McpConnection[]; status: McpStatus }>('/api/mcp/connections'),

  createMcpConnection: (connection: McpConnectionInput) =>
    requestJson<{ id: string; connections: McpConnection[]; status: McpStatus }>(
      '/api/mcp/connections',
      {
        method: 'POST',
        body: JSON.stringify(connection),
      },
    ),

  updateMcpConnection: (id: string, connection: McpConnectionInput) =>
    requestJson<{ id: string; connections: McpConnection[]; status: McpStatus }>(
      `/api/mcp/connections/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(connection),
      },
    ),

  deleteMcpConnection: (id: string) =>
    requestJson<{ connections: McpConnection[]; status: McpStatus }>(
      `/api/mcp/connections/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      },
    ),

  getKnowledgeBase: (requestId: string) =>
    requestJson<{ knowledgeBase: RequestKnowledgeBase | null; mcpStatus: McpStatus }>(
      `/api/requests/${encodeURIComponent(requestId)}/knowledge-base`,
    ),

  generateKnowledgeBase: (
    requestId: string,
    options?: { scenarioOverride?: McpDemoScenario },
  ) =>
    requestJson<{
      knowledgeBase: RequestKnowledgeBase;
      mcpStatus: McpStatus;
      isPreview?: boolean;
    }>(`/api/requests/${encodeURIComponent(requestId)}/knowledge-base/generate`, {
      method: 'POST',
      body: JSON.stringify(options || {}),
    }),
};
