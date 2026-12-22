# Architecture Decision Records (Architecture 3.0)

## ADR-301: Strangler Fig Incremental Adoption Over Big-Bang Rewrite
- **Status**: Accepted
- **Context**: Veritas NFT already has working Experience 2.0 UI workflows, SQLite WAL persistence, and a durable intelligence worker inside a modular Express monolith. Rewriting into 7 separate networked services inside a single sandbox environment would break live previews and risk regressions.
- **Decision**: Introduce versioned BFF boundaries (`/api/public/v1`, `/api/internal/v1`), shared contract/telemetry/security packages, and lazy-loaded frontend domain chunks directly alongside preserved legacy `/api/*` routes.
- **Consequences**: Zero downtime, 100% backward compatibility, clean future extraction path when PostgreSQL/Redis/RabbitMQ/K8s are provisioned.

## ADR-302: RFC 9457 Problem Details With Legacy `error` Field
- **Status**: Accepted
- **Context**: Existing UI code reads `json.error` on failed responses, while Architecture 3.0 standardizes on `application/problem+json`.
- **Decision**: Emit `type`, `title`, `status`, `detail`, `instance`, `correlationId`, and `traceId` alongside a mirroring `error` property.
- **Consequences**: Standards-compliant gateway/client error handling with zero breakage for Experience 2.0 clients.

## ADR-303: Zero Trust Header Hygiene & Fail-Closed Boundaries
- **Status**: Accepted
- **Context**: In gateway-fronted microservice architectures, trusting client-supplied `X-User-Id` or `X-Forwarded-Role` headers allows privilege escalation.
- **Decision**: Strip all untrusted client identity headers at both the NGINX gateway template and the Express app entry point. Derive identity exclusively from server-verified sessions and keep remote Jira/Confluence connectors fail-closed.
- **Consequences**: Eliminates header-spoofing risk; preserves safe preview behavior (no `X-Frame-Options: DENY` inside AI Studio preview iframe; configurable `frame-ancestors` CSP via env for production).

## ADR-304: Domain-Isolated PostgreSQL + pgvector Schemas
- **Status**: Accepted (Target Design)
- **Context**: Current SQLite-via-Python subprocess bridge adds ~40–100 ms per call and limits multi-replica writes.
- **Decision**: Define four isolated schemas (`core_business`, `integration`, `intelligence`, `ai_processing`) in `migrations/postgres/001_domain_schemas.sql` with least-privilege roles and `pgvector` support, accompanied by a read-only dry-run migration inspector.
- **Consequences**: Clear data ownership before physical service extraction; zero impact on live SQLite until external PostgreSQL is provisioned.

## ADR-305: Route-Level Lazy Loading Before Runtime Micro-Frontends
- **Status**: Accepted
- **Context**: Loading all role dashboards and Admin/Intelligence screens eagerly inflated the initial JS bundle to ~1.35 MB.
- **Decision**: Split each domain workspace into its own Vite dynamic chunk via `React.lazy` + `Suspense` wrapped in `DomainErrorBoundary`. Defer runtime Module Federation until multiple independent frontend teams deploy on separate cadences.
- **Consequences**: Immediately reduces initial payload for public intake visitors and isolates runtime errors per domain without micro-frontend deployment complexity.
