export type AdminTab =
  | 'overview'
  | 'tracks'
  | 'form_builder'
  | 'portal_settings'
  | 'integrations'
  | 'intelligence'
  | 'users';

export const ADMIN_PAGE_META: Record<
  AdminTab,
  { title: string; subtitle: string; navLabel: string }
> = {
  overview: {
    title: 'System Overview',
    subtitle: 'Request volume across testing tracks and full portal queue visibility.',
    navLabel: 'System Overview',
  },
  tracks: {
    title: 'Testing Tracks',
    subtitle: 'Add, edit, reorder, enable, or remove testing tracks used across the portal.',
    navLabel: 'Testing Tracks',
  },
  form_builder: {
    title: 'Form Builder',
    subtitle: 'Manage intake questions, ordering, branching rules, and live form previews.',
    navLabel: 'Form Builder',
  },
  portal_settings: {
    title: 'Portal Settings',
    subtitle: 'Configure portal branding, announcement banner, availability, and SLA targets.',
    navLabel: 'Portal Settings',
  },
  integrations: {
    title: 'AI & MCP Integrations',
    subtitle: 'Configure LiteLLM follow-up runtime settings and Jira/Confluence MCP connections.',
    navLabel: 'AI & MCP Integrations',
  },
  intelligence: {
    title: 'Intelligence Engine',
    subtitle: 'Manage durable discovery jobs, daily scheduling, AI data policy, evaluation suite, and adapter readiness.',
    navLabel: 'Intelligence Engine',
  },
  users: {
    title: 'Users & Roles',
    subtitle: 'Provision internal staff accounts, manage access status, and set passwords.',
    navLabel: 'Users & Roles',
  },
};
