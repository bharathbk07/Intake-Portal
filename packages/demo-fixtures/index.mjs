/**
 * Veritas Experience Lab — Deterministic Synthetic Enterprise Portfolio Generator.
 * Fixed-seed PRNG (`mulberry32`) + relative timestamps so every visitor sandbox
 * starts consistent, fresh, realistic, and 100% free of enterprise data or real PII.
 */
import { DEMO_DATASET_PROFILES, DEMO_PERSONAS } from '../demo-contracts/index.mjs';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoOffsetDays(baseMs, days, hoursOffset = 0) {
  return new Date(baseMs + days * 86400000 + hoursOffset * 3600000).toISOString();
}

function dateOffsetDays(baseMs, days) {
  return new Date(baseMs + days * 86400000).toISOString().slice(0, 10);
}

const APP_BLUEPRINTS = [
  {
    id: 'app_claims_engine',
    apmId: 'APM-1042',
    name: 'Claims Processing Engine',
    businessDomain: 'Core Operations',
    businessCriticality: 'critical',
    ownerName: 'Priya Nair',
    ownerEmail: 'priya.nair@demo.veritas.local',
    engineeringTeam: 'Claims Core Platform',
    techStack: ['Java 21', 'Spring Boot', 'PostgreSQL', 'Kafka', 'Kubernetes', 'Redis'],
    environments: ['DEV', 'QA', 'PERF', 'STAGING', 'PROD'],
    description: 'High-throughput healthcare claims adjudication, rules validation, and settlement pipeline.',
    jiraProject: 'CLM',
    confluenceSpace: 'CLAIMS',
    p95Target: '250ms',
    rpsTarget: '4,200 TPS',
    availability: '99.95%',
    deps: ['app_customer_identity', 'app_enterprise_data_hub', 'app_notification_hub', 'app_doc_processing'],
  },
  {
    id: 'app_pharmacy_platform',
    apmId: 'APM-1088',
    name: 'Pharmacy Management Platform',
    businessDomain: 'Clinical Systems',
    businessCriticality: 'critical',
    ownerName: 'Jordan Reyes',
    ownerEmail: 'jordan.reyes@demo.veritas.local',
    engineeringTeam: 'Rx Fulfillment Squad',
    techStack: ['Node.js', 'TypeScript', 'PostgreSQL', 'RabbitMQ', 'OpenShift'],
    environments: ['DEV', 'QA', 'PERF', 'PROD'],
    description: 'Distributed prescription intake, drug interaction validation, and nightly batch fulfillment.',
    jiraProject: 'PHR',
    confluenceSpace: 'PHARMACY',
    p95Target: '300ms',
    rpsTarget: '1,800 TPS',
    availability: '99.95%',
    deps: ['app_claims_engine', 'app_customer_identity', 'app_notification_hub'],
  },
  {
    id: 'app_payment_gateway',
    apmId: 'APM-1104',
    name: 'Payment Gateway',
    businessDomain: 'Treasury & Billing',
    businessCriticality: 'critical',
    ownerName: 'Samuel Okafor',
    ownerEmail: 'samuel.okafor@demo.veritas.local',
    engineeringTeam: 'Ledger & Clearing',
    techStack: ['Go', 'gRPC', 'PostgreSQL', 'Redis Cluster', 'Envoy', 'OpenShift'],
    environments: ['DEV', 'QA', 'PERF', 'DR', 'PROD'],
    description: 'Low-latency card authorization, ACH clearing, and idempotent settlement engine.',
    jiraProject: 'PAY',
    confluenceSpace: 'PAYMENTS',
    p95Target: '120ms',
    rpsTarget: '6,500 TPS',
    availability: '99.99%',
    deps: ['app_api_management', 'app_customer_identity', 'app_notification_hub'],
  },
  {
    id: 'app_digital_commerce',
    apmId: 'APM-1129',
    name: 'Digital Commerce Platform',
    businessDomain: 'Member Experience',
    businessCriticality: 'high',
    ownerName: 'Hannah Kim',
    ownerEmail: 'hannah.kim@demo.veritas.local',
    engineeringTeam: 'Commerce Web & Mobile',
    techStack: ['React 19', 'Next.js', 'Node.js', 'GraphQL', 'Redis', 'Kubernetes'],
    environments: ['DEV', 'QA', 'PERF', 'PROD'],
    description: 'Customer-facing catalog, cart, enrollment checkout, and mobile storefront workloads.',
    jiraProject: 'COM',
    confluenceSpace: 'COMMERCE',
    p95Target: '380ms',
    rpsTarget: '3,100 TPS',
    availability: '99.9%',
    deps: ['app_payment_gateway', 'app_api_management', 'app_customer_identity'],
  },
  {
    id: 'app_enterprise_data_hub',
    apmId: 'APM-1152',
    name: 'Enterprise Data Hub',
    businessDomain: 'Data & Insights',
    businessCriticality: 'high',
    ownerName: 'Lucas Meyer',
    ownerEmail: 'lucas.meyer@demo.veritas.local',
    engineeringTeam: 'Streaming Data Engineering',
    techStack: ['Python', 'Apache Spark', 'Kafka', 'Snowflake', 'Airflow'],
    environments: ['DEV', 'QA', 'STAGE', 'PROD'],
    description: 'Event ingestion, CDC normalization, and curated enterprise data lakehouse pipelines.',
    jiraProject: 'EDH',
    confluenceSpace: 'DATAHUB',
    p95Target: '2,000ms (query)',
    rpsTarget: '12,000 events/s',
    availability: '99.9%',
    deps: ['app_reporting_analytics'],
  },
  {
    id: 'app_customer_identity',
    apmId: 'APM-1170',
    name: 'Customer Identity Platform',
    businessDomain: 'Security & Trust',
    businessCriticality: 'critical',
    ownerName: 'Amira Hassan',
    ownerEmail: 'amira.hassan@demo.veritas.local',
    engineeringTeam: 'IAM & Zero Trust',
    techStack: ['Go', 'OAuth 2.1', 'OIDC', 'PostgreSQL', 'Redis', 'Vault'],
    environments: ['DEV', 'QA', 'PERF', 'DR', 'PROD'],
    description: 'Unified authentication, MFA, fine-grained RBAC token issuance, and session revocation.',
    jiraProject: 'IAM',
    confluenceSpace: 'IDENTITY',
    p95Target: '90ms',
    rpsTarget: '9,000 TPS',
    availability: '99.99%',
    deps: ['app_notification_hub'],
  },
  {
    id: 'app_provider_portal',
    apmId: 'APM-1195',
    name: 'Provider Management Portal',
    businessDomain: 'Partner Network',
    businessCriticality: 'medium',
    ownerName: 'Owen Gallagher',
    ownerEmail: 'owen.gallagher@demo.veritas.local',
    engineeringTeam: 'Provider Workflows',
    techStack: ['React', 'Spring Boot', 'PostgreSQL', 'S3 Storage', 'OpenShift'],
    environments: ['DEV', 'QA', 'STAGING', 'PROD'],
    description: 'Credentialing, contract onboarding, and roster maintenance portal for external partners.',
    jiraProject: 'PRV',
    confluenceSpace: 'PROVIDER',
    p95Target: '450ms',
    rpsTarget: '950 TPS',
    availability: '99.5%',
    deps: ['app_customer_identity', 'app_doc_processing', 'app_api_management'],
  },
  {
    id: 'app_notification_hub',
    apmId: 'APM-1208',
    name: 'Notification Platform',
    businessDomain: 'Platform Services',
    businessCriticality: 'high',
    ownerName: 'Sofia Rossi',
    ownerEmail: 'sofia.rossi@demo.veritas.local',
    engineeringTeam: 'Messaging Reliability',
    techStack: ['Go', 'Kafka', 'PostgreSQL', 'Templates Engine', 'Kubernetes'],
    environments: ['DEV', 'QA', 'PERF', 'PROD'],
    description: 'Event-driven email, SMS, push, and webhook dispatch with retry and dead-letter queues.',
    jiraProject: 'NTF',
    confluenceSpace: 'NOTIFY',
    p95Target: '500ms (enqueue)',
    rpsTarget: '8,500 msg/s',
    availability: '99.95%',
    deps: [],
  },
  {
    id: 'app_api_management',
    apmId: 'APM-1231',
    name: 'API Management Platform',
    businessDomain: 'Platform Services',
    businessCriticality: 'critical',
    ownerName: 'Noah Lindqvist',
    ownerEmail: 'noah.lindqvist@demo.veritas.local',
    engineeringTeam: 'Edge Gateway Engineering',
    techStack: ['Envoy', 'Kong', 'Redis', 'Prometheus', 'OpenTelemetry'],
    environments: ['DEV', 'QA', 'PERF', 'DR', 'PROD'],
    description: 'Enterprise API gateway, rate limiting, mTLS enforcement, and traffic shaping control plane.',
    jiraProject: 'APIM',
    confluenceSpace: 'GATEWAY',
    p95Target: '25ms (overhead)',
    rpsTarget: '18,000 RPS',
    availability: '99.99%',
    deps: ['app_customer_identity'],
  },
  {
    id: 'app_reporting_analytics',
    apmId: 'APM-1255',
    name: 'Reporting and Analytics Platform',
    businessDomain: 'Data & Insights',
    businessCriticality: 'medium',
    ownerName: 'Chloe Bennett',
    ownerEmail: 'chloe.bennett@demo.veritas.local',
    engineeringTeam: 'BI & Regulatory Reporting',
    techStack: ['Python', 'FastAPI', 'ClickHouse', 'PostgreSQL', 'React'],
    environments: ['DEV', 'QA', 'STAGE', 'PROD'],
    description: 'Executive dashboards, SLA scorecards, and regulatory export generation workloads.',
    jiraProject: 'RPT',
    confluenceSpace: 'ANALYTICS',
    p95Target: '1,200ms',
    rpsTarget: '400 QPS',
    availability: '99.5%',
    deps: ['app_enterprise_data_hub'],
  },
  {
    id: 'app_doc_processing',
    apmId: 'APM-1280',
    name: 'Document Processing Platform',
    businessDomain: 'Core Operations',
    businessCriticality: 'high',
    ownerName: 'Rafael Morales',
    ownerEmail: 'rafael.morales@demo.veritas.local',
    engineeringTeam: 'Content Ingestion Squad',
    techStack: ['Python', 'RabbitMQ', 'OCR Worker', 'MinIO/S3', 'Kubernetes'],
    environments: ['DEV', 'QA', 'PERF', 'PROD'],
    description: 'Secure file ingestion, virus scanning, OCR extraction, and asynchronous indexing.',
    jiraProject: 'DOC',
    confluenceSpace: 'DOCPROC',
    p95Target: '3,500ms (async)',
    rpsTarget: '600 docs/min',
    availability: '99.9%',
    deps: ['app_enterprise_data_hub', 'app_notification_hub'],
  },
  {
    id: 'app_cx_portal',
    apmId: 'APM-1302',
    name: 'Customer Experience Portal',
    businessDomain: 'Member Experience',
    businessCriticality: 'high',
    ownerName: 'Tessa Brooks',
    ownerEmail: 'tessa.brooks@demo.veritas.local',
    engineeringTeam: 'Frontend Platform',
    techStack: ['React 19', 'TypeScript', 'Vite', 'BFF Node.js', 'CDN'],
    environments: ['DEV', 'QA', 'PERF', 'PROD'],
    description: 'Self-service member web experience with WCAG AA accessibility and Core Web Vitals targets.',
    jiraProject: 'CXP',
    confluenceSpace: 'CXPORTAL',
    p95Target: '1,800ms (LCP)',
    rpsTarget: '2,400 RPS',
    availability: '99.9%',
    deps: ['app_api_management', 'app_customer_identity', 'app_claims_engine'],
  },
];

const SYNTHETIC_STAFF = [
  ...DEMO_PERSONAS.map((p) => ({
    id: p.userId,
    name: p.name,
    email: p.email,
    role: p.role,
    title: p.title.replace(' (Synthetic)', ''),
    specialties:
      p.role === 'team_member'
        ? ['performance', 'resilience', 'e2e']
        : p.role === 'reviewer'
          ? ['e2e', 'performance', 'resilience', 'security', 'cadf', 'client_implementation']
          : [],
    active: true,
    hasPassword: false,
  })),
  { id: 'demo-usr-tm-2', name: 'Devon Brooks', email: 'devon.brooks@demo.veritas.local', role: 'team_member', title: 'Security & Penetration Engineer', specialties: ['security', 'cadf'], active: true, hasPassword: false },
  { id: 'demo-usr-tm-3', name: 'Nadia Alvarez', email: 'nadia.alvarez@demo.veritas.local', role: 'team_member', title: 'E2E Quality Architect', specialties: ['e2e', 'client_implementation'], active: true, hasPassword: false },
  { id: 'demo-usr-tm-4', name: 'Liam Chen', email: 'liam.chen@demo.veritas.local', role: 'team_member', title: 'Chaos & Resilience Specialist', specialties: ['resilience', 'performance'], active: true, hasPassword: false },
  { id: 'demo-usr-tm-5', name: 'Avery Novak', email: 'avery.novak@demo.veritas.local', role: 'team_member', title: 'CADF Compliance Engineer', specialties: ['cadf', 'security'], active: true, hasPassword: false },
  { id: 'demo-usr-tm-6', name: 'Zoe Martinez', email: 'zoe.martinez@demo.veritas.local', role: 'team_member', title: 'Client Implementation Engineer', specialties: ['client_implementation', 'e2e'], active: true, hasPassword: false },
  { id: 'demo-usr-rev-2', name: 'Claire Sutton', email: 'claire.sutton@demo.veritas.local', role: 'reviewer', title: 'Release Quality Reviewer', specialties: ['e2e', 'cadf', 'client_implementation'], active: true, hasPassword: false },
  { id: 'demo-usr-sub-2', name: 'Ethan Foster', email: 'ethan.foster@demo.veritas.local', role: 'submitter', title: 'Product Lead · Payment Gateway', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-3', name: 'Grace Osei', email: 'grace.osei@demo.veritas.local', role: 'submitter', title: 'Delivery Manager · Pharmacy', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-4', name: 'Henry Park', email: 'henry.park@demo.veritas.local', role: 'submitter', title: 'Engineering Lead · Data Hub', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-5', name: 'Isla Wright', email: 'isla.wright@demo.veritas.local', role: 'submitter', title: 'Program Manager · Commerce', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-6', name: 'Julian Gomez', email: 'julian.gomez@demo.veritas.local', role: 'submitter', title: 'Release Coordinator · Provider', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-7', name: 'Kira Patel', email: 'kira.patel@demo.veritas.local', role: 'submitter', title: 'SRE Lead · Notification Hub', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-8', name: 'Leo Carter', email: 'leo.carter@demo.veritas.local', role: 'submitter', title: 'Platform PM · API Management', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-9', name: 'Mina Sato', email: 'mina.sato@demo.veritas.local', role: 'submitter', title: 'Analytics PM · Reporting', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-10', name: 'Nate Reed', email: 'nate.reed@demo.veritas.local', role: 'submitter', title: 'Docs Platform Lead', specialties: [], active: true, hasPassword: false },
  { id: 'demo-usr-sub-11', name: 'Olivia Hayes', email: 'olivia.hayes@demo.veritas.local', role: 'submitter', title: 'Member Experience Lead', specialties: [], active: true, hasPassword: false },
];

const DEFAULT_FALLBACK_TRACKS = [
  { id: 'e2e', label: 'End-to-End Quality Engineering', shortLabel: 'E2E Quality Eng.', description: 'Cross-service quality gates, automation engineering, and release acceptance validation.', isPrimary: true, enabled: true, order: 1 },
  { id: 'performance', label: 'Performance Engineering', shortLabel: 'Performance Eng.', description: 'Capacity modeling, load harnesses, profiling, bottleneck tuning, and SLO validation.', isPrimary: true, enabled: true, order: 2 },
  { id: 'resilience', label: 'Resilience & Chaos Engineering', shortLabel: 'Resilience', description: 'RTO/RPO objectives, fault injection, failover drills, and blast-radius guardrails.', isPrimary: true, enabled: true, order: 3 },
  { id: 'security', label: 'Security & Penetration Audit', shortLabel: 'Security', description: 'Attack surface reviews, OAuth/RBAC tenant isolation, and remediation verification.', isPrimary: false, enabled: true, order: 4 },
  { id: 'cadf', label: 'CADF Testing & Engineering', shortLabel: 'CADF', description: 'CADF adapter engineering, audit event instrumentation, and compliance verification.', isPrimary: true, enabled: true, order: 5 },
  { id: 'client_implementation', label: 'Client Implementation Testing & Engineering', shortLabel: 'Client Impl.', description: 'Partner onboarding harness, contract validation, and client readiness engineering.', isPrimary: false, enabled: true, order: 6 },
];

const PRIORITIES = ['P0 - Critical', 'P1 - High', 'P2 - Standard'];
const STATUSES = ['submitted', 'under_review', 'changes_requested', 'assigned', 'in_progress', 'completed', 'rejected'];
const COORD_STATUSES = ['On Track', 'Waiting on Team', 'Environment Blocked', 'Ready for Sign-Off'];

function buildMockDocuments(bp, baseMs, docsCount, scenarioId, rand) {
  const docs = [];
  const docTemplates = [
    { sys: 'confluence', cls: ['architecture'], title: `${bp.name} — System Architecture Blueprint`, body: `Architecture overview for ${bp.name} (${bp.apmId}). Stack: ${bp.techStack.join(', ')}. Downstream dependencies: ${bp.deps.length > 0 ? bp.deps.join(', ') : 'none'}. Target availability ${bp.availability}, p95 latency ${bp.p95Target}, peak throughput ${bp.rpsTarget}. Deployed across ${bp.environments.join(', ')}.` },
    { sys: 'confluence', cls: ['nfr'], title: `${bp.name} — Non-Functional Requirements Baseline`, body: `NFR baseline for ${bp.name}: p95 latency <= ${bp.p95Target}, throughput >= ${bp.rpsTarget}, availability ${bp.availability}. Recovery time objective (RTO) 15 minutes; recovery point objective (RPO) 5 minutes. Strict OAuth/OIDC token verification and audit event logging required.` },
    { sys: 'jira', cls: ['defect', 'performance'], title: `${bp.jiraProject}-412 — Peak Load Latency Spike Analysis`, body: `Observed p99 spike of ${scenarioId === 'perf_bottleneck' && bp.id === 'app_payment_gateway' ? '1,840ms under 5,200 TPS (pool saturation at 98%)' : '420ms during burst window'}. Affected component: primary PostgreSQL connection pool and downstream cache miss path. Recommendation: tune Hikari/pg pool max, add read-replica routing, and enable circuit breaker.` },
    { sys: 'confluence', cls: ['test_report'], title: `${bp.name} — Quarterly Load & Soak Test Report`, body: `Latest 4-hour soak validation executed on PERF environment. Steady-state error rate 0.08%${scenarioId === 'perf_bottleneck' && bp.id === 'app_payment_gateway' ? ' (spikes to 2.4% above 4,800 TPS)' : ''}. CPU utilization peaked at 64%; memory remained stable with zero leak signature.` },
    { sys: 'jira', cls: ['incident', 'resilience'], title: `${bp.jiraProject}-389 — Multi-AZ Failover & Degradation Review`, body: `Failover drill summary for ${bp.name}. Automatic pod rescheduling completed in 42 seconds. ${scenarioId === 'resilience_incident' && bp.id === 'app_digital_commerce' ? 'Checkout fallback queue stalled for 6m 20s due to missing retry jitter.' : 'Health probes prevented cascading errors.'}` },
    { sys: 'confluence', cls: ['api_spec'], title: `${bp.name} — API Contracts & Integration Runbook`, body: `REST & event contracts for ${bp.name}. Enforces RFC 9457 error details, W3C traceparent propagation, Idempotency-Key support on write operations, and rate-limited public boundaries.` },
    { sys: 'jira', cls: ['security'], title: `${bp.jiraProject}-501 — RBAC & Tenant Isolation Verification`, body: `Verification checklist for ${bp.name} security boundary. Restricted evidence doc. Validates server-side token checks, header hygiene, and zero cross-tenant leakage.` },
    { sys: 'confluence', cls: ['onboarding'], title: `${bp.name} — Engineering Onboarding & Release Gates`, body: `Onboarding guide covering CI quality gates, synthetic test data preparation, observability dashboards, and CADF/release sign-off checklists for ${bp.engineeringTeam}.` },
  ];

  const isStale = scenarioId === 'stale_knowledge' && bp.id === 'app_enterprise_data_hub';
  const isConflict = scenarioId === 'conflicting_requirements' && bp.id === 'app_api_management';

  for (let i = 0; i < docsCount; i += 1) {
    const tpl = docTemplates[i % docTemplates.length];
    const ageDays = isStale ? -(45 + i * 3) : -(Math.floor(rand() * 28) + 1);
    const restricted = scenarioId === 'zero_trust_security' && tpl.cls.includes('security');
    let body = tpl.body;
    if (isConflict && i === 1) {
      body += ' CONFLICT: Confluence NFR states peak target 18,000 RPS and p95 25ms, whereas Jira APIM-611 cites 28,000 RPS and p95 15ms.';
    }
    const extId = tpl.sys === 'jira' ? `${bp.jiraProject}-${400 + i}` : `${bp.confluenceSpace}-DOC-${100 + i}`;
    docs.push({
      id: `doc_${bp.id}_${i + 1}`,
      sourceSystem: tpl.sys,
      externalDocId: extId,
      scopeKey: tpl.sys === 'jira' ? bp.jiraProject : bp.confluenceSpace,
      sourceUrl: `https://demo-source.veritas.local/${tpl.sys}/${extId}`,
      title: i >= docTemplates.length ? `${tpl.title} (Archive v${Math.floor(i / docTemplates.length) + 1})` : tpl.title,
      content: body,
      excerpt: body.slice(0, 180),
      sourceVersion: `v${1 + (i % 3)}`,
      classifications: tpl.cls,
      status: restricted ? 'active' : 'active',
      restricted,
      lastSyncedAt: isoOffsetDays(baseMs, ageDays),
      sourceModifiedAt: isoOffsetDays(baseMs, ageDays - 1),
      qualityFlags: isStale ? ['stale'] : [],
      applicationIds: [bp.id],
    });
  }
  return docs;
}

function buildApplicationIntelligence(bp, docs, baseMs, scenarioId, appMap) {
  const isBottleneck = scenarioId === 'perf_bottleneck' && bp.id === 'app_payment_gateway';
  const isMissing = scenarioId === 'missing_nfrs' && bp.id === 'app_provider_portal';
  const isConflict = scenarioId === 'conflicting_requirements' && bp.id === 'app_api_management';
  const isStale = scenarioId === 'stale_knowledge' && bp.id === 'app_enterprise_data_hub';
  const isIncident = scenarioId === 'resilience_incident' && bp.id === 'app_digital_commerce';

  const firstDoc = docs[0];
  const nfrDoc = docs[1] || firstDoc;
  const defectDoc = docs[2] || firstDoc;
  const reportDoc = docs[3] || firstDoc;

  const cite = (d, section = 'Overview') => ({
    documentId: d.id,
    externalDocId: d.externalDocId,
    sourceSystem: d.sourceSystem,
    sourceVersion: d.sourceVersion,
    sectionRef: section,
    excerpt: d.excerpt,
    sourceUrl: d.sourceUrl,
    validated: true,
    validationNote: 'Validated against synthetic sandbox source.',
  });

  const facts = [
    {
      id: `fact_${bp.id}_purpose`,
      category: 'overview',
      factKey: 'business_purpose',
      value: { text: bp.description },
      evidenceStatus: 'corroborated',
      originType: 'source_fact',
      reviewStatus: 'unreviewed',
      citations: [cite(firstDoc, 'Purpose')],
    },
    {
      id: `fact_${bp.id}_stack`,
      category: 'tech_stack',
      factKey: 'runtime_stack',
      value: { items: bp.techStack },
      evidenceStatus: 'directly_supported',
      originType: 'source_fact',
      reviewStatus: 'accepted',
      citations: [cite(firstDoc, 'Stack')],
    },
    {
      id: `fact_${bp.id}_nfr_p95`,
      category: 'nfr',
      factKey: 'p95_latency_target',
      value: { target: bp.p95Target, throughput: bp.rpsTarget, availability: bp.availability },
      evidenceStatus: isMissing ? 'missing' : isConflict ? 'conflicting' : isStale ? 'outdated' : 'directly_supported',
      originType: 'source_fact',
      reviewStatus: 'unreviewed',
      citations: [cite(nfrDoc, 'SLO Targets')],
    },
    {
      id: `fact_${bp.id}_risk`,
      category: 'risk',
      factKey: isBottleneck ? 'db_pool_saturation' : isIncident ? 'fallback_queue_stall' : 'burst_headroom',
      value: {
        summary: isBottleneck
          ? 'Connection pool reached 98% utilization at 5,200 TPS causing p99 spike to 1,840ms.'
          : isIncident
            ? 'Failover retry storm delayed checkout queue recovery by 6m 20s.'
            : `Soak testing on ${bp.name} stayed within SLO with 0.08% error rate.`,
      },
      evidenceStatus: isBottleneck || isIncident ? 'corroborated' : 'directly_supported',
      originType: 'ai_interpretation',
      reviewStatus: 'unreviewed',
      citations: [cite(defectDoc, 'Findings'), cite(reportDoc, 'Metrics')],
    },
    {
      id: `fact_${bp.id}_rec`,
      category: 'recommendation',
      factKey: 'next_engineering_action',
      value: {
        text: isBottleneck
          ? 'Increase PostgreSQL pool bounds, route reads to replica, and re-run 6,500 TPS stress gate.'
          : isMissing
            ? 'Request explicit peak TPS, RTO/RPO, and p95 latency targets from release owner before test scripting.'
            : isIncident
              ? 'Add exponential backoff with jitter on checkout fallback worker and schedule AZ failover re-drill.'
              : `Maintain automated regression and quarterly soak schedule for ${bp.name}.`,
      },
      evidenceStatus: 'inferred',
      originType: 'ai_recommendation',
      reviewStatus: 'unreviewed',
      citations: [cite(reportDoc, 'Recommendations')],
    },
  ];

  const relationships = [
    {
      id: `rel_${bp.id}_gw`,
      fromNodeId: 'gateway',
      fromLabel: 'API Gateway',
      fromType: 'gateway',
      toNodeId: bp.id,
      toLabel: bp.name,
      toType: 'service',
      protocol: 'HTTPS / mTLS',
      direction: 'inbound',
      relationshipStatus: 'documented',
      evidenceDocIds: [firstDoc.id],
    },
    ...bp.deps.map((depId, idx) => {
      const target = appMap.get(depId);
      return {
        id: `rel_${bp.id}_${idx}`,
        fromNodeId: bp.id,
        fromLabel: bp.name,
        fromType: 'service',
        toNodeId: depId,
        toLabel: target ? target.name : depId,
        toType: depId.includes('data_hub') || depId.includes('notification') ? 'messaging' : 'service',
        protocol: depId.includes('notification') ? 'Kafka Async' : 'gRPC / REST',
        direction: 'outbound',
        relationshipStatus: 'documented',
        evidenceDocIds: [firstDoc.id, nfrDoc.id],
      };
    }),
  ];

  const conflicts = isConflict
    ? [
        {
          id: `conf_${bp.id}_1`,
          topic: 'Peak Throughput & Latency SLO',
          category: 'nfr',
          description: 'Jira epic APIM-611 specifies higher peak TPS and tighter p95 latency than Confluence baseline.',
          resolutionStatus: 'open',
          positions: [
            { source: `${bp.confluenceSpace}-DOC-101`, claim: '18,000 RPS peak, p95 <= 25ms' },
            { source: `${bp.jiraProject}-611`, claim: '28,000 RPS peak, p95 <= 15ms' },
          ],
        },
      ]
    : [];

  const gaps = isMissing
    ? [
        {
          id: `gap_${bp.id}_1`,
          category: 'nfr',
          severity: 'high',
          title: 'Peak concurrency & throughput target missing',
          description: 'No approved peak TPS or concurrent-user envelope found in Confluence NFR baseline.',
          suggestedAction: 'Complete Demo AI follow-up clarification with the release owner.',
          resolved: false,
        },
        {
          id: `gap_${bp.id}_2`,
          category: 'resilience',
          severity: 'medium',
          title: 'RTO / RPO disaster recovery SLA undefined',
          description: 'Disaster recovery objectives are not linked to an approved runbook.',
          suggestedAction: 'Confirm failover objectives before chaos testing.',
          resolved: false,
        },
      ]
    : isBottleneck
      ? [
          {
            id: `gap_${bp.id}_pool`,
            category: 'performance',
            severity: 'critical',
            title: 'Connection pool saturation mitigation pending',
            description: 'Read-replica routing not yet verified under sustained 6,500 TPS burst.',
            suggestedAction: 'Validate pooled connection ceiling in PERF environment.',
            resolved: false,
          },
        ]
      : [];

  const coveragePct = isMissing ? 42 : isStale ? 64 : isBottleneck ? 78 : 94;
  return {
    applicationId: bp.id,
    dataSource: 'synthetic_demo',
    isSynthetic: true,
    latestVersion: isStale ? 1 : 3,
    profile: {
      summary: `${bp.description} (Demo AI — simulated responses backed by ${docs.length} synthetic source documents.)`,
      summaryOrigin: 'ai_interpretation',
      synthesisModel: 'veritas-demo-ai-deterministic-v1',
      businessCapabilities: [bp.businessDomain, 'Automated Quality Gate', 'Observability & SLO Tracking'],
      techStack: bp.techStack,
      environments: bp.environments,
      dataSource: 'synthetic_demo',
      isSynthetic: true,
      freshnessStatus: isStale ? 'stale' : 'fresh',
      publishedAt: isoOffsetDays(baseMs, isStale ? -45 : -1),
    },
    coverage: {
      overallScore: coveragePct,
      documentsIndexed: docs.length,
      jiraDocs: docs.filter((d) => d.sourceSystem === 'jira').length,
      confluenceDocs: docs.filter((d) => d.sourceSystem === 'confluence').length,
      categoriesCovered: isMissing ? 3 : 6,
      categoriesTotal: 6,
    },
    freshness: {
      status: isStale ? 'stale' : 'fresh',
      lastSyncedAt: isoOffsetDays(baseMs, isStale ? -45 : -1),
      ageHours: isStale ? 1080 : 18,
      thresholdHours: 36,
    },
    facts,
    relationships,
    conflicts,
    gaps,
    versions: [
      { version: 1, publishedAt: isoOffsetDays(baseMs, -45), dataSource: 'synthetic_demo', isSynthetic: true, changeSummary: { changedDocs: Math.max(2, docs.length - 3), rejectedClaims: 0 } },
      ...(isStale
        ? []
        : [
            { version: 2, publishedAt: isoOffsetDays(baseMs, -14), dataSource: 'synthetic_demo', isSynthetic: true, changeSummary: { changedDocs: 2, rejectedClaims: 0 } },
            { version: 3, publishedAt: isoOffsetDays(baseMs, -1), dataSource: 'synthetic_demo', isSynthetic: true, changeSummary: { changedDocs: 1, rejectedClaims: 0 } },
          ]),
    ],
  };
}

export function generateDemoSandboxData({
  profile = 'standard',
  scenarioId = 'healthy',
  seed = 20261223,
  baseNowMs = Date.now(),
  templateSettings = null,
  templateTracks = null,
  templateQuestions = null,
} = {}) {
  const rand = mulberry32(seed);
  const prof = DEMO_DATASET_PROFILES[profile] || DEMO_DATASET_PROFILES.standard;
  const tracks = Array.isArray(templateTracks) && templateTracks.length > 0
    ? JSON.parse(JSON.stringify(templateTracks))
    : JSON.parse(JSON.stringify(DEFAULT_FALLBACK_TRACKS));
  const questions = Array.isArray(templateQuestions)
    ? JSON.parse(JSON.stringify(templateQuestions))
    : [];

  const settings = {
    portalName: templateSettings?.portalName || 'Veritas NFT',
    portalTagline: templateSettings?.portalTagline || 'Enterprise Non-Functional Testing & Engineering Intake',
    submissionsOpen: true,
    pausedMessage: templateSettings?.pausedMessage || 'Submissions are temporarily paused.',
    announcementBanner:
      'Veritas Experience Lab — Explore. Experience. Understand. All records, Jira/Confluence evidence, and AI insights in this sandbox are synthetic.',
    enabledCategories: Object.fromEntries(tracks.map((t) => [t.id, t.enabled !== false])),
    triageSlaHours: templateSettings?.triageSlaHours ?? 24,
    standardLeadTimeDays: templateSettings?.standardLeadTimeDays ?? 10,
    showSlaGuidance: templateSettings?.showSlaGuidance ?? true,
    requireArchitectureLink: templateSettings?.requireArchitectureLink ?? true,
  };

  const selectedBps = APP_BLUEPRINTS.slice(0, prof.appCount);
  const appMap = new Map(selectedBps.map((b) => [b.id, b]));
  const teamMembers = SYNTHETIC_STAFF.filter((u) => u.role === 'team_member');
  const submitters = SYNTHETIC_STAFF.filter((u) => u.role === 'submitter');

  const applications = [];
  const sourceDocumentsByApp = {};
  const intelligenceByApp = {};
  const syncJobs = [];

  for (let idx = 0; idx < selectedBps.length; idx += 1) {
    const bp = selectedBps[idx];
    const docs = buildMockDocuments(bp, baseNowMs, prof.docsPerApp, scenarioId, rand);
    sourceDocumentsByApp[bp.id] = docs;
    const intel = buildApplicationIntelligence(bp, docs, baseNowMs, scenarioId, appMap);
    intelligenceByApp[bp.id] = intel;

    applications.push({
      id: bp.id,
      apmId: bp.apmId,
      name: bp.name,
      businessDomain: bp.businessDomain,
      description: bp.description,
      businessCriticality: bp.businessCriticality,
      ownerName: bp.ownerName,
      ownerEmail: bp.ownerEmail,
      engineeringTeam: bp.engineeringTeam,
      environments: bp.environments,
      techStack: bp.techStack,
      repoRefs: [`https://demo-git.veritas.local/org/${bp.id}`],
      approvedDocLinks: [docs[0].sourceUrl],
      lifecycleStatus: 'active',
      allowedRoles: ['admin', 'reviewer', 'team_member'],
      allowedUserIds: [],
      aliases: [bp.apmId, bp.name.split(' ')[0]],
      sources: [
        { id: `src_${bp.id}_j`, sourceSystem: 'jira', scopeKey: bp.jiraProject, scopeLabel: `${bp.name} Jira`, filterQuery: `project = ${bp.jiraProject}`, approved: true, enabled: true },
        { id: `src_${bp.id}_c`, sourceSystem: 'confluence', scopeKey: bp.confluenceSpace, scopeLabel: `${bp.name} Docs`, filterQuery: `space = ${bp.confluenceSpace}`, approved: true, enabled: true },
      ],
      requestLinks: [],
      profileSummary: {
        latestVersion: intel.latestVersion,
        freshnessStatus: intel.freshness.status,
        coverageScore: intel.coverage.overallScore,
        openConflicts: intel.conflicts.length,
        openGaps: intel.gaps.length,
        lastSyncedAt: intel.freshness.lastSyncedAt,
      },
      isDemoFixture: true,
      createdAt: isoOffsetDays(baseNowMs, -90),
      updatedAt: intel.freshness.lastSyncedAt,
    });

    const isFailedJob = scenarioId === 'failed_pipeline' && bp.id === 'app_notification_hub';
    syncJobs.push({
      id: `job_demo_${bp.id}_1`,
      applicationId: bp.id,
      applicationName: bp.name,
      triggerType: isFailedJob ? 'manual_refresh' : idx % 3 === 0 ? 'scheduled_daily' : 'intake',
      status: isFailedJob ? 'partially_completed' : 'completed',
      currentStage: isFailedJob ? 'collect' : 'publish',
      attemptCount: isFailedJob ? 2 : 1,
      maxAttempts: 3,
      progress: {
        changedDocs: docs.length,
        skippedUnchanged: 2,
        deletedCount: 0,
        totalActiveDocs: docs.length,
        factsPublished: intel.facts.length,
        conflictsDetected: intel.conflicts.length,
        gapsDetected: intel.gaps.length,
        profileVersion: intel.latestVersion,
        sourceErrors: isFailedJob ? [{ system: 'jira', error: 'Simulated Jira timeout (HTTP 504). Confluence succeeded.' }] : [],
      },
      errorMessage: isFailedJob ? 'Jira connector timed out (simulated); Confluence documents indexed successfully.' : null,
      correlationId: `demo-corr-${bp.id}`,
      requestedBy: isFailedJob ? 'Marcus Thorne' : 'daily_scheduler',
      createdAt: isoOffsetDays(baseNowMs, -(idx + 1), -2),
      startedAt: isoOffsetDays(baseNowMs, -(idx + 1), -1),
      completedAt: isoOffsetDays(baseNowMs, -(idx + 1)),
      updatedAt: isoOffsetDays(baseNowMs, -(idx + 1)),
      events: [
        { stage: 'discover', level: 'info', message: `Resolved '${bp.name}' (${bp.apmId}).`, createdAt: isoOffsetDays(baseNowMs, -(idx + 1), -1) },
        { stage: 'collect', level: isFailedJob ? 'warn' : 'info', message: isFailedJob ? 'Jira timed out; Confluence collected cleanly.' : `Collected ${docs.length} synthetic source document(s).`, createdAt: isoOffsetDays(baseNowMs, -(idx + 1), -1) },
        { stage: 'publish', level: 'info', message: `Published v${intel.latestVersion} knowledge profile.`, createdAt: isoOffsetDays(baseNowMs, -(idx + 1)) },
      ],
    });
  }

  // Generate realistic engineering requests across all 6 tracks & all statuses
  const requests = [];
  for (let i = 0; i < prof.requestCount; i += 1) {
    const bp = selectedBps[i % selectedBps.length];
    const track = tracks[i % tracks.length];
    let status = STATUSES[i % STATUSES.length];
    let priority = PRIORITIES[i % PRIORITIES.length];
    const sub = submitters[i % submitters.length];
    const tm = teamMembers[i % teamMembers.length];

    // Guarantee primary personas always have rich active items
    if (i < 4) status = 'submitted';
    else if (i === 4 || i === 5) status = 'assigned';
    else if (i === 6 || i === 7) status = 'in_progress';
    else if (i === 8) status = 'changes_requested';

    if (scenarioId === 'perf_bottleneck' && i === 0) {
      status = 'in_progress';
      priority = 'P0 - Critical';
    }
    if (scenarioId === 'onboarding' && i === 0) {
      status = 'submitted';
    }

    const assigned = ['assigned', 'in_progress', 'completed'].includes(status);
    const createdDaysAgo = Math.floor(rand() * 35) + 1;
    const reqId = `DEMO-2026-${String(1001 + i).padStart(4, '0')}`;
    const assigneeObj = assigned ? (i < 8 ? teamMembers[0] : tm) : null;

    const reqRecord = {
      id: reqId,
      title: `${bp.name} — ${track.shortLabel} ${['Release Gate', 'Peak Validation', 'Baseline Audit', 'Readiness Review'][i % 4]}`,
      applicationName: bp.name,
      businessUnit: bp.businessDomain,
      category: track.id,
      priority,
      targetReleaseDate: dateOffsetDays(baseNowMs, 10 + (i % 25)),
      environment: bp.environments[Math.min(2, bp.environments.length - 1)],
      status,
      submitterId: i % 5 === 0 ? DEMO_PERSONAS[0].userId : sub.id,
      submitterName: i % 5 === 0 ? DEMO_PERSONAS[0].name : sub.name,
      submitterEmail: i % 5 === 0 ? DEMO_PERSONAS[0].email : sub.email,
      reviewerId: status !== 'submitted' ? DEMO_PERSONAS[1].userId : undefined,
      reviewerName: status !== 'submitted' ? DEMO_PERSONAS[1].name : undefined,
      reviewerNotes:
        status === 'changes_requested'
          ? 'Please attach peak concurrency assumptions and confirm upstream rate limits.'
          : status === 'assigned' || status === 'in_progress'
            ? 'Prioritized for upcoming release window. Coordinate with platform SRE team.'
            : undefined,
      assigneeId: assigneeObj?.id,
      assigneeName: assigneeObj?.name,
      dueDate: assigned ? dateOffsetDays(baseNowMs, 5 + (i % 10)) : undefined,
      coordinationStatus: assigned ? COORD_STATUSES[i % COORD_STATUSES.length] : undefined,
      nextStep: assigned ? 'Validate NFR evidence and execute scoped test harness in PERF.' : undefined,
      answers: {
        q_overview: `${track.label} engagement for ${bp.name} (${bp.apmId}) covering ${bp.techStack.slice(0, 3).join(', ')}.`,
        q_target_rps: bp.rpsTarget,
        q_target_latency: bp.p95Target,
      },
      aiFollowUps: {
        mode: 'mock_fallback',
        fallbackUsed: true,
        model: 'veritas-demo-ai-deterministic-v1',
        generatedAt: isoOffsetDays(baseNowMs, -createdDaysAgo),
        reviewerBrief: `Demo AI — simulated responses: Flagged ${bp.businessCriticality} criticality and dependency count (${bp.deps.length}) for ${bp.name}.`,
        items: [
          {
            id: 'ai_q1',
            label: `Confirm peak burst multiplier beyond ${bp.rpsTarget} for ${bp.name}?`,
            reason: 'Ensures load model covers seasonal spikes.',
            answer: '2.0x peak envelope validated in PERF runbook.',
          },
          {
            id: 'ai_q2',
            label: 'Are rollback triggers verified for downstream failures?',
            reason: `Protects ${bp.deps.length} dependent services.`,
            answer: 'Circuit breaker & automated rollback alert enabled.',
          },
        ],
      },
      executionReport:
        status === 'completed'
          ? {
              verdict: i % 4 === 0 ? 'Conditional Pass' : 'Pass',
              summary: `Completed ${track.shortLabel} assessment for ${bp.name}. Evidence correlated with ${bp.jiraProject} and ${bp.confluenceSpace}.`,
              observedMetrics: `p95 latency: ${bp.p95Target} · error rate: 0.08% · throughput: ${bp.rpsTarget}`,
              recommendations: 'Keep synthetic regression gate wired into release pipeline.',
              findings: { critical: 0, high: i % 4 === 0 ? 1 : 0, medium: 2, low: 3 },
              updatedAt: isoOffsetDays(baseNowMs, -Math.max(1, createdDaysAgo - 2)),
              updatedBy: assigneeObj?.name || 'Elena Vance',
            }
          : undefined,
      activityLog: [
        {
          id: `act_${reqId}_1`,
          actorName: i % 5 === 0 ? DEMO_PERSONAS[0].name : sub.name,
          actorRole: 'submitter',
          action: 'Submitted intake request in Experience Lab sandbox',
          timestamp: isoOffsetDays(baseNowMs, -createdDaysAgo),
        },
        ...(assigned
          ? [
              {
                id: `act_${reqId}_2`,
                actorName: DEMO_PERSONAS[1].name,
                actorRole: 'reviewer',
                action: `Approved & assigned to ${assigneeObj?.name}`,
                timestamp: isoOffsetDays(baseNowMs, -Math.max(1, createdDaysAgo - 1)),
              },
            ]
          : []),
      ],
      createdAt: isoOffsetDays(baseNowMs, -createdDaysAgo),
      updatedAt: isoOffsetDays(baseNowMs, -Math.max(0, createdDaysAgo - 1)),
    };

    requests.push(reqRecord);
    const appObj = applications.find((a) => a.id === bp.id);
    if (appObj && appObj.requestLinks.length < 8) {
      appObj.requestLinks.push({
        requestId: reqId,
        requestTitle: reqRecord.title,
        status: reqRecord.status,
        matchMethod: 'exact_name',
        matchScore: 1,
        confirmationStatus: 'confirmed',
      });
    }
  }

  const auditEvents = [
    { id: 'aud_demo_1', actorName: 'system_demo_seed', actorRole: 'system', action: 'sandbox_seeded', resourceType: 'demo_sandbox', resourceId: `${profile}:${scenarioId}`, outcome: 'ok', detail: `Seeded ${applications.length} synthetic applications and ${requests.length} engineering requests.`, createdAt: isoOffsetDays(baseNowMs, 0) },
    { id: 'aud_demo_2', actorName: 'daily_scheduler', actorRole: 'system', action: 'scheduler_tick', resourceType: 'intelligence_scheduler', resourceId: dateOffsetDays(baseNowMs, -1), outcome: 'ok', detail: `Processed ${syncJobs.length} mock Jira/Confluence sync job(s).`, createdAt: isoOffsetDays(baseNowMs, -1) },
  ];

  const requestKnowledgeBases = {};
  for (const r of requests.slice(0, 12)) {
    const bp = selectedBps.find((b) => b.name === r.applicationName) || selectedBps[0];
    const docs = sourceDocumentsByApp[bp.id] || [];
    requestKnowledgeBases[r.id] = {
      requestId: r.id,
      applicationName: bp.name,
      mode: 'synthetic_demo',
      isSynthetic: true,
      generatedAt: isoOffsetDays(baseNowMs, -1),
      summary: `Demo AI — simulated responses: Correlated ${docs.length} synthetic Jira & Confluence records for ${bp.name}.`,
      sources: docs.slice(0, 4).map((d) => ({
        system: d.sourceSystem,
        id: d.externalDocId,
        title: d.title,
        url: d.sourceUrl,
        excerpt: d.excerpt,
      })),
    };
  }

  return {
    profile: prof.id,
    scenarioId,
    seed,
    virtualClockOffsetDays: 0,
    settings,
    tracks,
    questions,
    users: SYNTHETIC_STAFF,
    requests,
    applications,
    sourceDocumentsByApp,
    intelligenceByApp,
    syncJobs,
    requestKnowledgeBases,
    auditEvents,
    evaluations: [
      {
        id: 'eval_demo_1',
        suiteName: 'Experience Lab Citation & Grounding Suite',
        runBy: 'Marcus Thorne',
        totalCases: 12,
        passedCases: 12,
        metrics: { citationAccuracy: 1.0, schemaValidRate: 1.0, note: 'Simulated deterministic fixture evaluation.' },
        createdAt: isoOffsetDays(baseNowMs, -2),
      },
    ],
    intelligenceSettings: {
      pipelineEnabled: true,
      schedulerEnabled: true,
      scheduleHour: 2,
      scheduleMinute: 0,
      scheduleTimezone: 'UTC',
      maxConcurrentJobs: 2,
      maxRetries: 3,
      retryBackoffBaseMs: 2000,
      jobTimeoutMs: 60000,
      leaseDurationMs: 30000,
      maxDocsPerSync: 200,
      maxDocBytes: 524288,
      maxAttachmentBytes: 2097152,
      attachmentsEnabled: false,
      chunkTokenBudget: 450,
      chunkOverlapTokens: 60,
      retentionDays: 90,
      freshnessThresholdHours: 36,
      anonJobsPerAppWindowMinutes: 15,
      anonMaxJobsPerHour: 20,
      perSourceRequestBudget: 100,
      embeddingProvider: 'demo_deterministic',
      embeddingModel: 'veritas-demo-embed-v1',
      embeddingDimensions: 1536,
      tokenBudgetPerJob: 24000,
      aiCostLimitUsdPerday: 0,
      stageModels: {},
      approvedAiDataPolicy: 'demo_synthetic_only',
    },
    litellmSettings: {
      enabled: true,
      model: 'veritas-demo-ai-deterministic-v1',
      timeoutMs: 8000,
      mockFallbackEnabled: true,
      maxQuestions: 4,
      updatedAt: isoOffsetDays(baseNowMs, -1),
      updatedBy: 'Demo Adapter',
    },
    mcpSettings: {
      enabled: true,
      mode: 'synthetic_demo',
      autoRunOnAssign: true,
      jiraEnabled: true,
      confluenceEnabled: true,
      timeoutMs: 5000,
      allowedJiraProjects: selectedBps.map((b) => b.jiraProject),
      allowedConfluenceSpaces: selectedBps.map((b) => b.confluenceSpace),
      enabledTools: ['jira_search', 'jira_get_issue', 'confluence_search', 'confluence_get_page'],
      demoScenario: scenarioId === 'failed_pipeline' ? 'partial_failure' : 'normal',
      updatedAt: isoOffsetDays(baseNowMs, -1),
      updatedBy: 'Demo Adapter',
    },
    mcpConnections: [
      { id: 'demo_conn_jira', name: 'Mock Jira Cloud (Sandbox)', connector: 'jira', endpointUrl: 'demo://mock-jira.local', secretEnvVar: 'DEMO_NO_SECRET', allowedScopes: selectedBps.map((b) => b.jiraProject), enabledTools: ['jira_search', 'jira_get_issue'], timeoutMs: 5000, enabled: true },
      { id: 'demo_conn_conf', name: 'Mock Confluence (Sandbox)', connector: 'confluence', endpointUrl: 'demo://mock-confluence.local', secretEnvVar: 'DEMO_NO_SECRET', allowedScopes: selectedBps.map((b) => b.confluenceSpace), enabledTools: ['confluence_search', 'confluence_get_page'], timeoutMs: 5000, enabled: true },
    ],
  };
}
