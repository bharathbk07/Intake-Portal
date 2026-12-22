import { createDemoBffRouter } from '../../gateways/demo-bff/index.mjs';
import { createInternalBffRouter } from '../../gateways/internal-bff/index.mjs';
import { createPublicBffRouter } from '../../gateways/public-bff/index.mjs';
import { createQuestionsRouter } from './admin/questions.mjs';
import { createSettingsRouter } from './admin/settings.mjs';
import { createTracksRouter } from './admin/tracks.mjs';
import { createUsersRouter } from './admin/users.mjs';
import { createAuthRouter } from './auth.mjs';
import { createAiRouter } from './integrations/ai.mjs';
import { createMcpRouter } from './integrations/mcp.mjs';
import { createKnowledgeBaseRouter } from './knowledgeBase.mjs';
import { createIntelligenceRouter } from './intelligence.mjs';
import { createPortalRouter } from './portal.mjs';
import { createPublicIntakeRouter } from './publicIntake.mjs';

export function registerRoutes(app, limiters) {
  // Architecture 3.0 BFF Boundaries (Strangler Fig v1)
  app.use('/api/demo/v1', createDemoBffRouter(limiters));
  app.use('/api/public/v1', createPublicBffRouter(limiters));
  app.use('/api/internal/v1', createInternalBffRouter());

  // Preserved legacy routes for full backward compatibility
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
  app.use('/api', createIntelligenceRouter());
}
