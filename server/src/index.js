import { createApp } from './app.js';
import { config } from './config/env.js';

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(
    `[FINDIT AI] Server listening on port ${config.port} (mode=${config.isDemoMode ? 'demo' : 'live'}, env=${config.nodeEnv})`
  );
});

function shutdown(signal) {
  console.log(`[FINDIT AI] Received ${signal}. Shutting down gracefully...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
