import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const PYTHON_SERVICE_PATH = path.join(ROOT_DIR, 'backend', 'db', 'db_service.py');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');
export const PORT = Number(process.env.PORT || 3000);

export const VALID_PRIORITIES = new Set(['P0 - Critical', 'P1 - High', 'P2 - Standard']);
export const VALID_COORD_STATUSES = new Set([
  'On Track',
  'Waiting on Team',
  'Environment Blocked',
  'Ready for Sign-Off',
]);
export const VALID_VERDICTS = new Set(['Pass', 'Conditional Pass', 'Fail']);
export const VALID_ROLES = new Set(['submitter', 'reviewer', 'team_member', 'admin']);
export const ALLOWED_REVIEWER_STATUSES = new Set([
  'submitted',
  'under_review',
  'changes_requested',
  'assigned',
  'in_progress',
  'completed',
  'rejected',
]);
export const ALLOWED_ASSIGNEE_STATUSES = new Set(['assigned', 'in_progress', 'completed']);
