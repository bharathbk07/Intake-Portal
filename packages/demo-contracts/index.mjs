/**
 * Veritas Experience Lab — Shared Demo Contracts & Approved Personas.
 * Strictly maps personas to REAL implemented backend roles:
 *   submitter | reviewer | team_member | admin
 * (Manager/Executive personas are intentionally NOT fabricated as backend roles;
 *  leadership journeys are delivered via Guided Tours & Presentation Mode.)
 */

export const DEMO_TOKEN_PREFIX = 'vlab_';
export const DEMO_ISSUER = 'veritas-experience-lab';
export const DEMO_AUDIENCE = 'veritas-demo-bff';
export const DEMO_DEFAULT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
export const DEMO_MAX_SANDBOXES = 200;

export const DEMO_DATASET_PROFILES = Object.freeze({
  minimal: { id: 'minimal', label: 'Minimal', appCount: 4, requestCount: 16, docsPerApp: 4 },
  standard: { id: 'standard', label: 'Standard', appCount: 12, requestCount: 60, docsPerApp: 8 },
  showcase: { id: 'showcase', label: 'Showcase', appCount: 12, requestCount: 72, docsPerApp: 12 },
  large: { id: 'large', label: 'Large-Scale', appCount: 12, requestCount: 100, docsPerApp: 18 },
});

export const DEMO_PERSONAS = Object.freeze([
  {
    id: 'submitter',
    role: 'submitter',
    userId: 'demo-usr-submitter',
    name: 'Maya Lin',
    email: 'maya.lin@demo.veritas.local',
    title: 'Release Manager · Meridian Health (Synthetic)',
    displayName: 'External Requester',
    shortLabel: 'Requester',
    description: 'Submit structured NFT & engineering requests with conditional branching and simulated AI follow-ups.',
    capabilities: [
      'Select testing & engineering tracks',
      'Use Fill Sample Answers autofill',
      'Answer conditional & Demo AI follow-up questions',
      'Track submitted requests inside your sandbox',
    ],
    suggestedJourney: 'Fill & submit a Claims Processing request, then switch to NFT Reviewer to triage it.',
    accent: '#2563EB',
  },
  {
    id: 'reviewer',
    role: 'reviewer',
    userId: 'demo-usr-reviewer',
    name: 'David Patel',
    email: 'david.patel@demo.veritas.local',
    title: 'Principal Quality Architect (Synthetic)',
    displayName: 'NFT Reviewer',
    shortLabel: 'Reviewer',
    description: 'Triage incoming requests, inspect workload risks & branching rules, and assign engineers.',
    capabilities: [
      'View list, Kanban board, and table queues',
      'Prioritize, request changes, or assign engineers',
      'Explore Question Branching Map',
      'Inspect Application Intelligence & evidence',
    ],
    suggestedJourney: 'Open a submitted request, review evidence, and assign it to Elena Vance.',
    accent: '#0D9488',
  },
  {
    id: 'team_member',
    role: 'team_member',
    userId: 'demo-usr-engineer',
    name: 'Elena Vance',
    email: 'elena.vance@demo.veritas.local',
    title: 'Senior Performance & Reliability Engineer (Synthetic)',
    displayName: 'Team Member / Perf Engineer',
    shortLabel: 'Engineer',
    description: 'Execute assigned testing & engineering tasks, inspect NFRs & architecture, and record verdicts.',
    capabilities: [
      'Manage assigned tasks & coordination status',
      'Inspect interactive architecture topology & dependencies',
      'Review Jira/Confluence evidence & NFR gaps',
      'Submit Pass / Conditional Pass / Fail reports',
    ],
    suggestedJourney: 'Run an Intelligence sync, inspect Claims Processing bottlenecks, and save findings.',
    accent: '#7C3AED',
  },
  {
    id: 'admin',
    role: 'admin',
    userId: 'demo-usr-admin',
    name: 'Marcus Thorne',
    email: 'marcus.thorne@demo.veritas.local',
    title: 'Platform Engineering Administrator (Synthetic)',
    displayName: 'Administrator',
    shortLabel: 'Admin',
    description: 'Configure tracks, questionnaire rules, portal settings, simulated integrations, and synthetic users.',
    capabilities: [
      'Manage testing tracks & Form Builder safely',
      'Inspect mock Jira/Confluence & Demo AI health',
      'Trigger simulated intelligence sync & evaluations',
      'Review sandbox audit history & synthetic users',
    ],
    suggestedJourney: 'Inspect the Intelligence Engine control centre and test a simulated pipeline run.',
    accent: '#D97706',
  },
]);

export const DEMO_PERSONA_BY_ID = new Map(DEMO_PERSONAS.map((p) => [p.id, p]));
export const ALLOWED_DEMO_ROLES = new Set(DEMO_PERSONAS.map((p) => p.role));
