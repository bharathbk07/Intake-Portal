import heroIntelligence from '../../assets/images/veritas_hero_intelligence_1797967590433.jpg';
import trackPerformance from '../../assets/images/veritas_track_performance_1797967590959.jpg';
import trackResilience from '../../assets/images/veritas_track_resilience_1797967593384.jpg';
import trackSecurity from '../../assets/images/veritas_track_security_1797967592800.jpg';
import trackE2e from '../../assets/images/veritas_track_e2e_1797967593034.jpg';
import trackCadf from '../../assets/images/veritas_track_cadf_1797968891786.jpg';
import trackClientImpl from '../../assets/images/veritas_track_client_impl_1797968894082.jpg';
import authPortal from '../../assets/images/veritas_auth_portal_1797968894304.jpg';
import emptyKnowledge from '../../assets/images/veritas_empty_knowledge_1797967593861.jpg';
import emptyArchitecture from '../../assets/images/veritas_empty_architecture_1797968893937.jpg';
import emptySyncJobs from '../../assets/images/veritas_empty_sync_jobs_1797968895443.jpg';
import emptyNfrs from '../../assets/images/veritas_empty_nfrs_1797968895472.jpg';
import intakeBasics from '../../assets/images/veritas_intake_basics_1797969124073.jpg';
import intakeScope from '../../assets/images/veritas_intake_scope_1797969126419.jpg';
import intakeRequirements from '../../assets/images/veritas_intake_requirements_1797969126425.jpg';
import intakeReadiness from '../../assets/images/veritas_intake_readiness_1797969127141.jpg';
import intelHub from '../../assets/images/veritas_intel_hub_1797969126374.jpg';
import integrationsBridge from '../../assets/images/veritas_integrations_bridge_1797969129025.jpg';

export const VERITAS_ASSETS = {
  heroIntelligence,
  trackPerformance,
  trackResilience,
  trackSecurity,
  trackE2e,
  trackCadf,
  trackClientImpl,
  authPortal,
  emptyKnowledge,
  emptyArchitecture,
  emptySyncJobs,
  emptyNfrs,
  intakeBasics,
  intakeScope,
  intakeRequirements,
  intakeReadiness,
  intelHub,
  integrationsBridge,
  svg: {
    submissionSuccess: '/assets/illustrations/empty-states/submission-success.svg',
    noRequests: '/assets/illustrations/empty-states/no-requests.svg',
    syncAuthRequired: '/assets/illustrations/empty-states/sync-auth-required.svg',
    emptyGaps: '/assets/illustrations/empty-states/empty-gaps.svg',
    emptyDocuments: '/assets/illustrations/empty-states/empty-documents.svg',
    emptyVersions: '/assets/illustrations/empty-states/empty-versions.svg',
    emptySyncHistory: '/assets/illustrations/empty-states/empty-sync-history.svg',
    emptyTeamTasks: '/assets/illustrations/empty-states/empty-team-tasks.svg',
    defaultTrack: '/assets/illustrations/empty-states/default-track.svg',
    aiFollowups: '/assets/intake/ai-followups.svg',
    jiraSource: '/assets/integrations/jira-source.svg',
    confluenceSource: '/assets/integrations/confluence-source.svg',
    workloadProfiles: '/assets/engineering/workload-profiles.svg',
    registryEmpty: '/assets/application-intelligence/registry-empty.svg',
    pausedIntake: '/assets/feedback/paused-intake.svg',
    pipelineStrip: '/assets/workflows/pipeline-strip.svg',
  },
} as const;

export function getTrackVisual(trackKey: string, label?: string): string {
  const key = trackKey.trim().toLowerCase();
  if (key === 'performance') return VERITAS_ASSETS.trackPerformance;
  if (key === 'resilience') return VERITAS_ASSETS.trackResilience;
  if (key === 'security') return VERITAS_ASSETS.trackSecurity;
  if (key === 'cadf') return VERITAS_ASSETS.trackCadf;
  if (key === 'client_implementation') return VERITAS_ASSETS.trackClientImpl;
  if (key === 'e2e') return VERITAS_ASSETS.trackE2e;

  const hay = `${key} ${label || ''}`.toLowerCase();
  if (hay.includes('cadf')) return VERITAS_ASSETS.trackCadf;
  if (hay.includes('sec') || hay.includes('auth') || hay.includes('pen') || hay.includes('vuln')) {
    return VERITAS_ASSETS.trackSecurity;
  }
  if (hay.includes('client') || hay.includes('impl') || hay.includes('onboard')) {
    return VERITAS_ASSETS.trackClientImpl;
  }
  if (hay.includes('resil') || hay.includes('chaos') || hay.includes('fail') || hay.includes('dr')) {
    return VERITAS_ASSETS.trackResilience;
  }
  if (hay.includes('perf') || hay.includes('load') || hay.includes('stress')) {
    return VERITAS_ASSETS.trackPerformance;
  }
  if (hay.includes('e2e') || hay.includes('end-to-end') || hay.includes('end to end') || hay.includes('quality') || hay.includes('func')) {
    return VERITAS_ASSETS.trackE2e;
  }
  if (hay.includes('audit') || hay.includes('compl')) return VERITAS_ASSETS.trackCadf;
  return VERITAS_ASSETS.svg.defaultTrack;
}
