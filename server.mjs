import dotenv from 'dotenv';
import { isDemoMode } from './backend/auth/authService.mjs';
import { createApp } from './server/app.mjs';
import { PORT } from './server/config/constants.mjs';

dotenv.config();

async function startServer() {
  const app = await createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Veritas NFT server listening on http://0.0.0.0:${PORT} (demoMode=${isDemoMode()})`);
  });
}

startServer();
