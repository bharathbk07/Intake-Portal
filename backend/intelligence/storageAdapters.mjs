// Production storage, vector, queue, and observability adapter descriptors.
// Explicitly reports unconfigured external infrastructure so nothing is misrepresented as operational.

export function getProductionAdaptersStatus(settings = {}) {
  return [
    {
      id: 'sqlite_dev_qa',
      name: 'SQLite (WAL Mode) Local Store',
      layer: 'persistence',
      status: 'operational',
      configured: true,
      notes: 'Active development/QA store holding registry, raw documents, chunks, facts, profiles, jobs, outbox, and audit events.',
    },
    {
      id: 'postgresql',
      name: 'PostgreSQL Adapter',
      layer: 'persistence',
      status: process.env.DATABASE_URL ? 'configured_requires_driver' : 'not_configured',
      configured: Boolean(process.env.DATABASE_URL),
      requiredDependency: 'pg (Node.js) or psycopg (Python) — requires approval',
      notes: 'Recommended for multi-replica production deployments with concurrent workers.',
    },
    {
      id: 'pgvector',
      name: 'pgvector Semantic Index Adapter',
      layer: 'vector_index',
      status: 'not_configured',
      configured: false,
      requiredDependency: 'PostgreSQL pgvector extension + approved embedding provider',
      notes: `Current embedding setting: ${settings.embeddingProvider || 'none'}. Keyword fallback is active with zero fake embeddings.`,
    },
    {
      id: 'redis_queue',
      name: 'Redis / Dedicated Worker Broker',
      layer: 'orchestration',
      status: process.env.REDIS_URL ? 'configured_requires_driver' : 'not_configured',
      configured: Boolean(process.env.REDIS_URL),
      requiredDependency: 'bullmq / ioredis OR Celery + Redis — requires approval',
      notes: 'Current environment uses the persistent SQLite lease-based job queue and transactional outbox.',
    },
    {
      id: 'object_storage',
      name: 'S3 / GCS Object Storage (Attachments & Snapshots)',
      layer: 'storage',
      status: 'not_configured',
      configured: false,
      requiredDependency: 'Approved bucket credentials + malware scanner for attachments',
      notes: 'Attachment ingestion is disabled by default until approved parsers and storage are configured.',
    },
    {
      id: 'direct_rest_connectors',
      name: 'Direct Read-Only Jira / Confluence REST Adapters',
      layer: 'connectors',
      status: 'blocked_auth_required',
      configured: false,
      requiredDependency: 'Approved read-only service identity + OAuth/per-user ACL mapping',
      notes: 'MCP adapter is active with fail-closed source authorization gate.',
    },
    {
      id: 'observability_exporters',
      name: 'OpenTelemetry / Prometheus / Langfuse Exporters',
      layer: 'observability',
      status: 'not_configured',
      configured: false,
      requiredDependency: '@opentelemetry/sdk-node, langfuse (optional) — requires approval',
      notes: 'Structured DB metrics, correlation IDs, AI executions, and audit logs are recorded locally in SQLite.',
    },
  ];
}
