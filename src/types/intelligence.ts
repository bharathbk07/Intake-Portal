export interface ApplicationAlias {
  id: string;
  alias: string;
}

export interface ApplicationSource {
  id: string;
  sourceSystem: 'jira' | 'confluence';
  connectionId: string | null;
  scopeKey: string;
  scopeLabel: string;
  filterQuery: string;
  approved: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationRequestLink {
  requestId: string;
  matchMethod: string;
  matchScore: number;
  confirmationStatus: 'confirmed' | 'pending_review' | 'rejected';
  confirmedBy: string | null;
  confirmedAt: string | null;
}

export interface ApplicationJobSummary {
  id: string;
  status: string;
  currentStage: string;
  triggerType: string;
  createdAt: string;
  completedAt: string | null;
}

export interface ApplicationRecord {
  id: string;
  apmId: string | null;
  name: string;
  businessDomain: string;
  description: string;
  businessCriticality: 'critical' | 'high' | 'medium' | 'low';
  ownerName: string;
  ownerEmail: string;
  engineeringTeam: string;
  environments: string[];
  techStack: string[];
  repoRefs: string[];
  approvedDocLinks: string[];
  lifecycleStatus: 'active' | 'pending_confirmation' | 'deprecated' | 'archived';
  allowedRoles: string[];
  allowedUserIds: string[];
  isDemoFixture: boolean;
  aliases: ApplicationAlias[];
  sources: ApplicationSource[];
  requestLinks: ApplicationRequestLink[];
  requestCount: number;
  jiraSourceCount: number;
  confluenceSourceCount: number;
  jiraDocCount: number;
  confluenceDocCount: number;
  riskCount: number;
  gapCount: number;
  profileVersion: number;
  coverage: IntelligenceCoverage;
  freshness: { lastSyncedAt?: string; state?: string; documentCount?: number };
  lastSyncedAt: string | null;
  profileDataSource: string;
  profileIsSynthetic: boolean;
  latestJob: ApplicationJobSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntelligenceCoverage {
  overallPercent?: number;
  populatedDomains?: number;
  totalDomains?: number;
  documentCount?: number;
  jiraCount?: number;
  confluenceCount?: number;
  byDomain?: Record<string, number>;
}

export interface KnowledgeCitation {
  id?: string;
  documentId: string | null;
  externalDocId: string;
  sourceSystem: string;
  sourceVersion: string;
  sectionRef: string;
  excerpt: string;
  sourceUrl: string | null;
  validated: boolean;
  validationNote: string;
}

export interface KnowledgeFact {
  id: string;
  category: string;
  factKey: string;
  value: Record<string, any>;
  evidenceStatus: 'documented' | 'inferred' | 'conflicting' | 'unverified' | 'missing';
  originType: 'source_fact' | 'ai_interpretation' | 'ai_recommendation' | 'human_confirmed';
  validationStatus: string;
  reviewStatus: string;
  modelId: string | null;
  extractedAt: string;
  citations: KnowledgeCitation[];
}

export interface ArchitectureRelationship {
  id: string;
  fromNodeId: string;
  fromLabel: string;
  fromType: string;
  toNodeId: string;
  toLabel: string;
  toType: string;
  protocol: string;
  direction: 'inbound' | 'outbound';
  relationshipStatus: 'documented' | 'inferred';
  evidenceDocIds: string[];
}

export interface KnowledgeConflictPosition {
  sourceSystem: string;
  externalDocId: string;
  sourceVersion: string;
  sourceUrl: string | null;
  target: string;
  statement: string;
  environment: string;
}

export interface KnowledgeConflict {
  id: string;
  topic: string;
  category: string;
  description: string;
  positions: KnowledgeConflictPosition[];
  resolutionStatus: string;
  createdAt: string;
}

export interface KnowledgeGap {
  id: string;
  category: string;
  severity: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  suggestedAction: string;
  resolved: boolean;
  createdAt: string;
}

export interface ApplicationIntelligencePayload {
  profile: Record<string, any> | null;
  profileVersion: number;
  coverage: IntelligenceCoverage;
  freshness: { lastSyncedAt?: string; state?: string; documentCount?: number };
  dataSource: string;
  isSynthetic: boolean;
  publishedAt: string | null;
  facts: KnowledgeFact[];
  relationships: ArchitectureRelationship[];
  conflicts: KnowledgeConflict[];
  gaps: KnowledgeGap[];
}

export interface SourceDocumentSummary {
  id: string;
  sourceSystem: 'jira' | 'confluence';
  externalDocId: string;
  scopeKey: string;
  sourceUrl: string | null;
  title: string;
  excerpt: string;
  contentType: string;
  sourceVersion: string;
  contentHash: string;
  sourceModifiedAt: string | null;
  retrievedAt: string;
  lastSyncedAt: string;
  status: string;
  processingStatus: string;
  qualityFlags: string[];
  classifications: string[];
  versionCount: number;
  isDemoFixture: boolean;
}

export interface ProfileVersionEntry {
  id: string;
  version: number;
  coverage: IntelligenceCoverage;
  changeSummary: Record<string, any>;
  jobId: string | null;
  dataSource: string;
  isSynthetic: boolean;
  publishedAt: string;
}

export interface SyncJobRecord {
  id: string;
  applicationId: string | null;
  requestIds: string[];
  triggerType: string;
  status: string;
  currentStage: string;
  dedupeKey: string | null;
  attemptCount: number;
  maxAttempts: number;
  progress: Record<string, any>;
  errorClassification: string | null;
  errorMessage: string | null;
  correlationId: string | null;
  requestedBy: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
  events?: Array<{ id: string; stage: string; level: string; message: string; createdAt: string }>;
}

export interface RequestIntelligenceRecommendation {
  id: string;
  title: string;
  rationale: string;
  priority: 'high' | 'medium' | 'low';
  originType: string;
  evidenceRefs: string[];
}

export interface RequestIntelligencePayload {
  intelligence: {
    requestId: string;
    applicationId: string | null;
    profileVersion: number;
    analysis: {
      applicationName: string;
      sharedApplicationSummary: string;
      impactedComponents: Array<{ label: string; type: string; protocol: string; relationshipStatus: string }>;
      relevantNfrs: Array<{ metric: string; target: string; environment: string; recordType: string; evidenceStatus: string; citations: KnowledgeCitation[] }>;
      historicalIncidents: Array<{ title: string; statement: string; citations: KnowledgeCitation[] }>;
      missingRequirements: Array<{ title: string; severity: string; suggestedAction: string }>;
      risks: Array<{ title: string; severity: string; description: string }>;
      recommendations: Record<string, RequestIntelligenceRecommendation[]>;
      disciplines: string[];
      dataSource: string;
      isSynthetic: boolean;
    };
    generatedAt?: string;
    updatedAt?: string;
  } | null;
  applicationLinks: Array<{
    applicationId: string;
    matchMethod: string;
    matchScore: number;
    confirmationStatus: string;
    confirmedBy: string | null;
    confirmedAt: string | null;
  }>;
  reviews: Array<{
    id: string;
    targetType: string;
    targetId: string;
    decision: string;
    comment: string;
    reviewerName: string;
    reviewerRole: string;
    createdAt: string;
  }>;
}

export interface IntelligenceSettings {
  pipelineEnabled: boolean;
  schedulerEnabled: boolean;
  scheduleHour: number;
  scheduleMinute: number;
  scheduleTimezone: string;
  maxConcurrentJobs: number;
  maxRetries: number;
  retryBackoffBaseMs: number;
  jobTimeoutMs: number;
  leaseDurationMs: number;
  maxDocsPerSync: number;
  maxDocBytes: number;
  maxAttachmentBytes: number;
  attachmentsEnabled: boolean;
  chunkTokenBudget: number;
  chunkOverlapTokens: number;
  retentionDays: number;
  freshnessThresholdHours: number;
  anonJobsPerAppWindowMinutes: number;
  anonMaxJobsPerHour: number;
  perSourceRequestBudget: number;
  embeddingProvider: string;
  embeddingModel: string;
  embeddingDimensions: number;
  tokenBudgetPerJob: number;
  aiCostLimitUsdPerDay: number;
  stageModels: Record<string, string>;
  approvedAiDataPolicy: string;
  lastScheduledRunDate: string | null;
  updatedAt: string;
  updatedBy: string;
}

export interface IntelligenceDashboardMetrics {
  activeJobs: number;
  queuedJobs: number;
  completedJobs: number;
  partialJobs: number;
  failedJobs: number;
  authBlockedJobs: number;
  outboxPending: number;
  totalApplications: number;
  applicationsWithKnowledge: number;
  activeDocuments: number;
  indexedChunks: number;
  activeFacts: number;
  openGaps: number;
  openConflicts: number;
  aiCalls: number;
  aiTotalTokens: number;
  aiEstimatedCostUsd: number;
  aiAvgLatencyMs: number;
  citationFailures: number;
  unsupportedClaims: number;
  jobsByStatus: Record<string, number>;
}

export interface EvaluationRunRecord {
  id: string;
  suiteName: string;
  runBy: string;
  totalCases: number;
  passedCases: number;
  metrics: Record<string, any>;
  cases: Array<{ id: string; label: string; passed: boolean; detail: string }>;
  createdAt: string;
}

export interface StorageAdapterStatus {
  id: string;
  name: string;
  layer: string;
  status: string;
  configured: boolean;
  requiredDependency?: string;
  notes: string;
}

export interface AuditEventRecord {
  id: string;
  actorName: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: string;
  detail: string;
  createdAt: string;
}
