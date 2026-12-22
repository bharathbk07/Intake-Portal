import {
  ApplicationIntelligencePayload,
  ApplicationRecord,
  AuditEventRecord,
  EvaluationRunRecord,
  IntelligenceDashboardMetrics,
  IntelligenceSettings,
  ProfileVersionEntry,
  RequestIntelligencePayload,
  SourceDocumentSummary,
  StorageAdapterStatus,
  SyncJobRecord,
} from '../types/intelligence';
import { requestJson } from './api';

export const intelligenceApi = {
  listApplications: (search = '') =>
    requestJson<{ applications: ApplicationRecord[] }>(
      `/api/applications${search ? `?search=${encodeURIComponent(search)}` : ''}`,
    ),

  createApplication: (payload: Omit<Partial<ApplicationRecord>, 'aliases'> & { name: string; aliases?: string[] }) =>
    requestJson<{ application: ApplicationRecord }>('/api/applications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getApplication: (id: string) =>
    requestJson<{ application: ApplicationRecord }>(`/api/applications/${encodeURIComponent(id)}`),

  updateApplication: (id: string, payload: Partial<ApplicationRecord>) =>
    requestJson<{ application: ApplicationRecord }>(`/api/applications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  addAlias: (id: string, alias: string) =>
    requestJson<{ application: ApplicationRecord }>(`/api/applications/${encodeURIComponent(id)}/aliases`, {
      method: 'POST',
      body: JSON.stringify({ alias }),
    }),

  upsertSource: (
    id: string,
    payload: {
      sourceSystem: 'jira' | 'confluence';
      scopeKey: string;
      scopeLabel?: string;
      filterQuery?: string;
      approved?: boolean;
      enabled?: boolean;
    },
  ) =>
    requestJson<{ application: ApplicationRecord }>(`/api/applications/${encodeURIComponent(id)}/sources`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getApplicationIntelligence: (id: string) =>
    requestJson<ApplicationIntelligencePayload>(`/api/applications/${encodeURIComponent(id)}/intelligence`),

  getApplicationSources: (
    id: string,
    filters?: { sourceSystem?: string; classification?: string; search?: string },
  ) => {
    const params = new URLSearchParams();
    if (filters?.sourceSystem) params.set('sourceSystem', filters.sourceSystem);
    if (filters?.classification) params.set('classification', filters.classification);
    if (filters?.search) params.set('search', filters.search);
    const qs = params.toString();
    return requestJson<{ documents: SourceDocumentSummary[] }>(
      `/api/applications/${encodeURIComponent(id)}/sources${qs ? `?${qs}` : ''}`,
    );
  },

  getApplicationVersions: (id: string) =>
    requestJson<{ versions: ProfileVersionEntry[] }>(`/api/applications/${encodeURIComponent(id)}/versions`),

  getApplicationSyncHistory: (id: string) =>
    requestJson<{ jobs: SyncJobRecord[] }>(`/api/applications/${encodeURIComponent(id)}/sync-history`),

  refreshApplication: (id: string) =>
    requestJson<{ deduplicated: boolean; job: SyncJobRecord }>(
      `/api/applications/${encodeURIComponent(id)}/refresh`,
      { method: 'POST' },
    ),

  reprocessApplication: (id: string) =>
    requestJson<{ deduplicated: boolean; job: SyncJobRecord }>(
      `/api/applications/${encodeURIComponent(id)}/reprocess`,
      { method: 'POST' },
    ),

  getRequestIntelligence: (requestId: string) =>
    requestJson<RequestIntelligencePayload>(`/api/requests/${encodeURIComponent(requestId)}/intelligence`),

  refreshRequestIntelligence: (requestId: string) =>
    requestJson<RequestIntelligencePayload>(`/api/requests/${encodeURIComponent(requestId)}/intelligence/refresh`, {
      method: 'POST',
    }),

  submitReview: (
    requestId: string,
    payload: {
      targetType: string;
      targetId: string;
      applicationId?: string | null;
      decision: 'accepted' | 'rejected' | 'corrected' | 'needs_info';
      comment?: string;
    },
  ) =>
    requestJson<{ review: { id: string; createdAt: string } }>(
      `/api/requests/${encodeURIComponent(requestId)}/intelligence/reviews`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  getAdminSettings: () =>
    requestJson<{ settings: IntelligenceSettings; embeddingStatus: Record<string, any> }>(
      '/api/admin/intelligence/settings',
    ),

  updateAdminSettings: (payload: Partial<IntelligenceSettings>) =>
    requestJson<{ settings: IntelligenceSettings; embeddingStatus: Record<string, any> }>(
      '/api/admin/intelligence/settings',
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),

  getAdminMetrics: () =>
    requestJson<{
      metrics: IntelligenceDashboardMetrics;
      embeddingStatus: Record<string, any>;
      schedulerMode: string;
    }>('/api/admin/intelligence/metrics'),

  listAdminJobs: (status = '') =>
    requestJson<{ jobs: SyncJobRecord[] }>(
      `/api/admin/intelligence/jobs${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),

  retryJob: (jobId: string) =>
    requestJson<{ job: SyncJobRecord }>(`/api/admin/intelligence/jobs/${encodeURIComponent(jobId)}/retry`, {
      method: 'POST',
    }),

  cancelJob: (jobId: string) =>
    requestJson<{ job: SyncJobRecord }>(`/api/admin/intelligence/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    }),

  runScheduler: () =>
    requestJson<{ triggered: boolean; jobsEnqueued?: number; reason?: string }>(
      '/api/admin/intelligence/run-scheduler',
      { method: 'POST' },
    ),

  listEvaluations: () =>
    requestJson<{ evaluations: EvaluationRunRecord[] }>('/api/admin/intelligence/evaluations'),

  runEvaluation: () =>
    requestJson<{ evaluation: EvaluationRunRecord }>('/api/admin/intelligence/evaluate', {
      method: 'POST',
    }),

  getAdaptersStatus: () =>
    requestJson<{ adapters: StorageAdapterStatus[]; embeddingStatus: Record<string, any> }>(
      '/api/admin/intelligence/adapters',
    ),

  listAuditEvents: () =>
    requestJson<{ events: AuditEventRecord[] }>('/api/admin/intelligence/audit'),
};
