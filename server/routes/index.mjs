import { createQuestionsRouter } from './admin/questions.mjs';
import { createSettingsRouter } from './admin/settings.mjs';
import { createTracksRouter } from './admin/tracks.mjs';
import { createUsersRouter } from './admin/users.mjs';
import { createAuthRouter } from './auth.mjs';
import { createAiRouter } from './integrations/ai.mjs';
import { createMcpRouter } from './integrations/mcp.mjs';
import { createKnowledgeBaseRouter } from './knowledgeBase.mjs';
import { createPortalRouter } from './portal.mjs';
import { createPublicIntakeRouter } from './publicIntake.mjs';

export function registerRoutes(app, limiters) {
  app.use('/api/public/intake', createPublicIntakeRouter(limiters));
  app.use('/api', createAuthRouter(limiters));
  app.use('/api', createPortalRouter());
  app.use('/api/questions', createQuestionsRouter());
  app.use('/api/settings', createSettingsRouter());
  app.use('/api/tracks', createTracksRouter());
  app.use('/api/users', createUsersRouter());
  app.use('/api/ai', createAiRouter());
  app.use('/api/mcp', createMcpRouter());
  app.use('/api', createKnowledgeBaseRouter());
}
