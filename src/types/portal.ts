export type UserRole = 'submitter' | 'reviewer' | 'team_member' | 'admin';

export type TestCategory = string;

export interface TestTrack {
  id: TestCategory;
  label: string;
  shortLabel: string;
  description: string;
  isPrimary: boolean;
  enabled: boolean;
  order: number;
  questionCount?: number;
  requestCount?: number;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export type RequestStatus =
  | 'submitted'
  | 'under_review'
  | 'changes_requested'
  | 'assigned'
  | 'in_progress'
  | 'completed'
  | 'rejected';

export type RequestPriority = 'P0 - Critical' | 'P1 - High' | 'P2 - Standard';

export type CoordinationStatus =
  | 'On Track'
  | 'Waiting on Team'
  | 'Environment Blocked'
  | 'Ready for Sign-Off';

export type QuestionFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'multiselect'
  | 'boolean'
  | 'date';

export type QuestionSection =
  | 'system_context'
  | 'nfr_targets'
  | 'environment_readiness'
  | 'custom';

export type BranchOperator =
  | 'equals'
  | 'not_equals'
  | 'includes'
  | 'is_true'
  | 'is_false';

export interface BranchCondition {
  dependsOnQuestionId: string;
  operator: BranchOperator;
  value?: string;
}

export interface IntakeQuestion {
  id: string;
  section: QuestionSection;
  categoryScope: 'all' | TestCategory;
  label: string;
  helperText?: string;
  placeholder?: string;
  type: QuestionFieldType;
  options?: string[];
  required: boolean;
  isVisible: boolean;
  order: number;
  isCore?: boolean;
  condition?: BranchCondition;
}

export interface PortalSettings {
  portalName: string;
  portalTagline: string;
  submissionsOpen: boolean;
  pausedMessage: string;
  announcementBanner: string;
  enabledCategories: Record<string, boolean>;
  triageSlaHours: number;
  standardLeadTimeDays: number;
  showSlaGuidance: boolean;
  requireArchitectureLink: boolean;
}

export interface PortalUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  title: string;
  specialties: TestCategory[];
  active: boolean;
  hasPassword?: boolean;
}

export interface AuthStatus {
  authenticated: boolean;
  user: PortalUser | null;
  expiresAt: string | null;
  needsAdminClaim: boolean;
  primaryAdminEmail: string | null;
  sessionAuthConfigured: boolean;
  externalIdpConfigured: boolean;
  sourceAuthorizationConfigured: boolean;
  envPasscodeConfigured: boolean;
  demoMode: boolean;
}

export interface AuthSessionResponse {
  token: string;
  user: PortalUser;
  expiresAt: string;
}

export interface PublicAiStatus {
  enabled: boolean;
  mode: 'litellm' | 'mock_fallback' | 'disabled';
  configured: boolean;
  mockFallbackEnabled: boolean;
  maxQuestions: number;
}

export interface PublicIntakeConfigResponse {
  settings: PortalSettings;
  tracks: TestTrack[];
  questions: IntakeQuestion[];
  aiStatus: PublicAiStatus;
  demoMode: boolean;
}

export interface PublicIntakeSubmitResponse {
  createdId: string;
  submittedAt: string;
  category: TestCategory;
  status: 'submitted';
  trackingNote: string;
}

export interface ExecutionFindingCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface ExecutionReport {
  verdict: 'Pass' | 'Conditional Pass' | 'Fail';
  summary: string;
  observedMetrics: string;
  recommendations: string;
  findings: ExecutionFindingCounts;
  updatedAt: string;
  updatedBy: string;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  comment?: string;
}

export type AnswerValue = string | string[] | boolean;

export type AiSettingSource = 'server_env' | 'admin_settings';

export interface AiRuntimeSettings {
  enabled: boolean;
  model: string;
  timeoutMs: number;
  mockFallbackEnabled: boolean;
  maxQuestions: number;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface AiConnectionStatus {
  configured: boolean;
  enabled: boolean;
  mode: 'litellm' | 'mock_fallback' | 'disabled';
  model: string | null;
  endpointConfigured: boolean;
  endpointHost: string | null;
  hasApiKey: boolean;
  timeoutMs: number;
  mockFallbackEnabled: boolean;
  maxQuestions: number;
  updatedAt: string | null;
  updatedBy: string | null;
  sources: {
    endpoint: AiSettingSource;
    apiKey: AiSettingSource;
    enabled: AiSettingSource;
    model: AiSettingSource;
    timeoutMs: AiSettingSource;
    mockFallbackEnabled: AiSettingSource;
    maxQuestions: AiSettingSource;
  };
  serverEnvVars: string[];
  optionalServerEnvVars: string[];
}

export interface AiFollowUpQuestion {
  id: string;
  label: string;
  reason: string;
  type: 'text' | 'textarea' | 'select';
  options?: string[];
  placeholder?: string;
  required?: boolean;
}

export interface AiFollowUpsResponse {
  mode: 'litellm' | 'mock_fallback';
  fallbackUsed: boolean;
  fallbackReason: string | null;
  model: string;
  generatedAt: string;
  reviewerBrief: string;
  questions: AiFollowUpQuestion[];
}

export interface AiFollowUpEntry {
  id: string;
  label: string;
  reason: string;
  answer: string;
}

export interface AiFollowUpsRecord {
  mode: 'litellm' | 'mock_fallback';
  fallbackUsed: boolean;
  model: string;
  generatedAt: string;
  reviewerBrief: string;
  items: AiFollowUpEntry[];
}

export interface IntakeRequest {
  id: string;
  title: string;
  applicationName: string;
  businessUnit: string;
  category: TestCategory;
  priority: RequestPriority;
  targetReleaseDate: string;
  environment: string;
  status: RequestStatus;
  submitterId: string;
  submitterName: string;
  submitterEmail: string;
  reviewerId?: string;
  reviewerName?: string;
  reviewerNotes?: string;
  assigneeId?: string;
  assigneeName?: string;
  dueDate?: string;
  coordinationStatus?: CoordinationStatus;
  nextStep?: string;
  answers: Record<string, AnswerValue>;
  aiFollowUps?: AiFollowUpsRecord;
  executionReport?: ExecutionReport;
  activityLog: ActivityEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface PortalState {
  questions: IntakeQuestion[];
  settings: PortalSettings;
  tracks: TestTrack[];
  users: PortalUser[];
  requests: IntakeRequest[];
}

export type McpMode = 'synthetic_demo' | 'live_mcp';
export type McpDemoScenario = 'normal' | 'missing_data' | 'connection_error';
export type McpEffectiveState =
  | 'synthetic_demo'
  | 'not_configured'
  | 'disabled'
  | 'blocked_auth_required'
  | 'connected_live';

export interface McpConnection {
  id: string;
  name: string;
  connector: 'jira' | 'confluence';
  endpointUrl: string;
  secretEnvVar: string;
  allowedScopes: string[];
  enabledTools: string[];
  timeoutMs: number;
  enabled: boolean;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export type McpConnectionInput = Omit<McpConnection, 'id' | 'updatedAt' | 'updatedBy'> & {
  id?: string;
};

export interface McpReadOnlyToolDef {
  id: string;
  connector: 'jira' | 'confluence';
  label: string;
  description: string;
}

export interface McpSettings {
  enabled: boolean;
  mode: McpMode;
  autoRunOnAssign: boolean;
  jiraEnabled: boolean;
  confluenceEnabled: boolean;
  timeoutMs: number;
  allowedJiraProjects: string[];
  allowedConfluenceSpaces: string[];
  enabledTools: string[];
  demoScenario: McpDemoScenario;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface McpStatus extends McpSettings {
  effectiveState: McpEffectiveState;
  demoMode?: boolean;
  connectionCount?: number;
  activeConnectionCount?: number;
  env: {
    serverAuthConfigured: boolean;
    sourceAuthorizationConfigured: boolean;
    jira: {
      urlConfigured: boolean;
      endpointHost: string | null;
      tokenConfigured: boolean;
    };
    confluence: {
      urlConfigured: boolean;
      endpointHost: string | null;
      tokenConfigured: boolean;
    };
    secretVarStatus?: Record<string, boolean>;
    serverEnvVars: string[];
  };
  readOnlyToolsCatalog: McpReadOnlyToolDef[];
  sources: {
    credentials: 'server_env';
    endpoints: 'admin_settings' | 'server_env';
    agentConfig: 'admin_settings';
    authGate: 'server_policy';
  };
}

export interface KbJiraStory {
  key: string;
  project: string;
  title: string;
  status: string;
  owner: string;
  summary: string;
  acceptanceCriteria: string[];
  acceptanceCriteriaAvailable: boolean;
  sourceUrl: string | null;
}

export interface KbConfluencePage {
  id: string;
  space: string;
  title: string;
  updatedAt: string;
  excerpt: string;
  sourceUrl: string | null;
}

export interface KbToolTraceItem {
  tool: string;
  connector: 'jira' | 'confluence';
  status: 'ok' | 'empty' | 'error' | 'blocked';
  detail: string;
  durationMs: number;
}

export type KnowledgeBaseStatus =
  | 'ready_synthetic'
  | 'ready_live'
  | 'partial_missing_data'
  | 'connection_error'
  | 'not_configured'
  | 'auth_required';

export interface RequestKnowledgeBase {
  requestId: string;
  status: KnowledgeBaseStatus;
  dataSource: 'synthetic_demo' | 'live_mcp' | 'none';
  isSynthetic: boolean;
  generatedAt: string;
  headline: string;
  statusMessage: string;
  scopeDetails: {
    summary: string;
    bullets: { label: string; detail: string; sourceRef: string }[];
  };
  synthesisMode?: 'litellm' | 'deterministic_fallback' | 'none';
  synthesisModel?: string | null;
  synthesisNotice?: string | null;
  citedKeys?: string[];
  jiraStories: KbJiraStory[];
  confluencePages: KbConfluencePage[];
  missingData: string[];
  errors: string[];
  toolTrace: KbToolTraceItem[];
}

