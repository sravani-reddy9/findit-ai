import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';

describe('Phase 1: Server Health & Security Baseline', () => {
  const app = createApp();

  it('returns healthy status and service metadata from GET /api/health', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('findit-ai-server');
    expect(['demo', 'live']).toContain(res.body.mode);
    expect(res.body.services).toHaveProperty('geminiConfigured');
    expect(res.body.services).toHaveProperty('firebaseConfigured');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('returns structured 404 JSON for unknown API routes', async () => {
    const res = await request(app).get('/api/non-existent-route');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toContain('/api/non-existent-route');
  });

  it('activates explicit demo mode when external credentials are missing', () => {
    const cfg = getConfig({
      PORT: '9090',
      ENABLE_DEMO_MODE: 'true',
    });

    expect(cfg.port).toBe(9090);
    expect(cfg.geminiConfigured).toBe(false);
    expect(cfg.firebaseConfigured).toBe(false);
    expect(cfg.isDemoMode).toBe(true);
  });

  it('activates live mode only when both Gemini and Firebase credentials exist', () => {
    const cfg = getConfig({
      GEMINI_API_KEY: 'test-key',
      FIREBASE_PROJECT_ID: 'proj',
      FIREBASE_CLIENT_EMAIL: 'svc@proj.iam.gserviceaccount.com',
      FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----',
      ENABLE_DEMO_MODE: 'true',
    });

    expect(cfg.geminiConfigured).toBe(true);
    expect(cfg.firebaseConfigured).toBe(true);
    expect(cfg.isDemoMode).toBe(false);
  });
});
