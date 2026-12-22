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

// Keep the session token strictly in React/JS memory — never in localStorage or sessionStorage.
let inMemoryToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function setOnUnauthorized(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const { headers, ...rest } = options || {};
  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && rest.body !== undefined) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  const isPublicRoute = url.startsWith('/api/public/');
  if (inMemoryToken && !isPublicRoute && !mergedHeaders.has('Authorization')) {
    mergedHeaders.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const res = await fetch(url, {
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
    !url.startsWith('/api/auth/login') &&
    !url.startsWith('/api/auth/status')
  ) {
    if (inMemoryToken) {
      inMemoryToken = null;
      onUnauthorizedHandler?.();
    }
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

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
