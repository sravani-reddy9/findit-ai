import { Router } from 'express';
import { config } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'findit-ai-server',
    version: '1.0.0',
    mode: config.isDemoMode ? 'demo' : 'live',
    authMode: config.firebaseConfigured ? 'firebase' : 'demo',
    timestamp: new Date().toISOString(),
    services: {
      geminiConfigured: config.geminiConfigured,
      firebaseConfigured: config.firebaseConfigured,
    },
  });
});
