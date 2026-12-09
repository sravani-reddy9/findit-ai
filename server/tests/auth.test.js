import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetDemoUsers } from '../src/services/dataStore.js';

describe('Phase 2: Authentication, Profiles & RBAC', () => {
  const app = createApp();

  beforeEach(() => {
    resetDemoUsers();
  });

  it('registers a new user with standard user role and omits passwordHash', async () => {
    const res = await request(app).post('/api/auth/demo/register').send({
      email: 'new.student@campus.edu',
      password: 'StrongPassword123!',
      displayName: 'Maya Chen',
    });

    expect(res.status).toBe(201);
    expect(res.body.authMode).toBe('demo');
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('new.student@campus.edu');
    expect(res.body.user.role).toBe('user');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects role escalation attempts during registration and profile updates', async () => {
    const regEscalation = await request(app).post('/api/auth/demo/register').send({
      email: 'attacker@campus.edu',
      password: 'StrongPassword123!',
      displayName: 'Attacker',
      role: 'admin',
    });

    expect(regEscalation.status).toBe(400);
    expect(regEscalation.body.error.code).toBe('VALIDATION_ERROR');

    const loginRes = await request(app).post('/api/auth/demo/login').send({
      email: 'alex.student@campus.edu',
      password: 'DemoUser123!',
    });
    expect(loginRes.status).toBe(200);

    const profileEscalation = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .send({
        displayName: 'Alex Updated',
        role: 'admin',
      });

    expect(profileEscalation.status).toBe(400);
    expect(profileEscalation.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks unauthenticated and tampered tokens on /api/auth/me', async () => {
    const noAuth = await request(app).get('/api/auth/me');
    expect(noAuth.status).toBe(401);

    const badAuth = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer tampered.token.signature');
    expect(badAuth.status).toBe(401);
  });

  it('allows authenticated users to retrieve and update their own profile', async () => {
    const loginRes = await request(app).post('/api/auth/demo/login').send({
      email: 'alex.student@campus.edu',
      password: 'DemoUser123!',
    });
    const token = loginRes.body.token;

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('alex.student@campus.edu');

    const updateRes = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        displayName: 'Alex R.',
        locationPreference: 'Engineering Quad',
        bio: 'Usually near the main library',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.user.displayName).toBe('Alex R.');
    expect(updateRes.body.user.locationPreference).toBe('Engineering Quad');
    expect(updateRes.body.user.role).toBe('user');
  });

  it('enforces admin RBAC on /api/auth/admin/check', async () => {
    const studentLogin = await request(app).post('/api/auth/demo/login').send({
      email: 'alex.student@campus.edu',
      password: 'DemoUser123!',
    });

    const forbidden = await request(app)
      .get('/api/auth/admin/check')
      .set('Authorization', `Bearer ${studentLogin.body.token}`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const adminLogin = await request(app).post('/api/auth/demo/login').send({
      email: 'admin@findit.ai',
      password: 'DemoAdmin123!',
    });

    const allowed = await request(app)
      .get('/api/auth/admin/check')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.authorized).toBe(true);
    expect(allowed.body.totalUsers).toBeGreaterThanOrEqual(2);
  });
});
