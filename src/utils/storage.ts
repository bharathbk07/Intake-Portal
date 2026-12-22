import { INITIAL_PORTAL_STATE } from '../data/seedData';
import { IntakeRequest, PortalState } from '../types/portal';

const STORAGE_KEY = 'veritas_nft_portal_state_v1';

export function loadPortalState(): PortalState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return INITIAL_PORTAL_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<PortalState>;
    if (
      !parsed ||
      !Array.isArray(parsed.questions) ||
      !Array.isArray(parsed.requests) ||
      !Array.isArray(parsed.users) ||
      !parsed.settings
    ) {
      return INITIAL_PORTAL_STATE;
    }
    return {
      questions: parsed.questions,
      tracks: Array.isArray(parsed.tracks) && parsed.tracks.length > 0
        ? parsed.tracks
        : INITIAL_PORTAL_STATE.tracks,
      requests: parsed.requests,
      users: parsed.users,
      settings: {
        ...INITIAL_PORTAL_STATE.settings,
        ...parsed.settings,
        enabledCategories: {
          ...INITIAL_PORTAL_STATE.settings.enabledCategories,
          ...(parsed.settings.enabledCategories || {}),
        },
      },
    };
  } catch {
    return INITIAL_PORTAL_STATE;
  }
}

export function savePortalState(state: PortalState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function resetPortalState(): PortalState {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return INITIAL_PORTAL_STATE;
}

export function generateRequestId(existing: IntakeRequest[]): string {
  const maxNum = existing.reduce((acc, req) => {
    const match = req.id.match(/NFT-\d{4}-(\d+)/);
    if (!match) return acc;
    const num = Number.parseInt(match[1], 10);
    return Number.isFinite(num) && num > acc ? num : acc;
  }, 108);
  const next = String(maxNum + 1).padStart(4, '0');
  return `NFT-2026-${next}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
