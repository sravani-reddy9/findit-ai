import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetDemoReports, resetDemoUsers } from '../src/services/dataStore.js';

describe('Phase 5: Ownership Verification, Notifications, Recovery & Admin Review', () => {
  const app = createApp();
  let studentToken = '';
  let finderToken = '';
  let bystanderToken = '';
  let adminToken = '';
  let matchId = '';

  const SECRET_CLUE_TEXT = 'Small crimson rocket keychain and blue calculus notebook inside';

  beforeEach(async () => {
    resetDemoUsers();
    resetDemoReports({ empty: true });

    const studentLogin = await request(app).post('/api/auth/demo/login').send({
      email: 'alex.student@campus.edu',
      password: 'DemoUser123!',
    });
    studentToken = studentLogin.body.token;

    const finderReg = await request(app).post('/api/auth/demo/register').send({
      email: 'finder@campus.edu',
      password: 'StrongPassword123!',
      displayName: 'Sam Finder',
    });
    finderToken = finderReg.body.token;

    const bystanderReg = await request(app).post('/api/auth/demo/register').send({
      email: 'bystander@campus.edu',
      password: 'StrongPassword123!',
      displayName: 'Casey Bystander',
    });
    bystanderToken = bystanderReg.body.token;

    const adminLogin = await request(app).post('/api/auth/demo/login').send({
      email: 'admin@findit.ai',
      password: 'DemoAdmin123!',
    });
    adminToken = adminLogin.body.token;

    // Create matching Lost & Found pair to trigger investigation + verification + notifications
    await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        itemName: 'Black backpack',
        category: 'Backpack / Bag',
        description: 'Black backpack with a small accessory near the front pocket.',
        color: 'Black',
        locationText: 'College Library 2nd Floor',
        latitude: 37.4275,
        longitude: -122.1697,
        eventDate: '2026-12-08',
        eventTime: '13:00',
        privateClues: SECRET_CLUE_TEXT,
      });

    await request(app)
      .post('/api/reports/found')
      .set('Authorization', `Bearer ${finderToken}`)
      .send({
        itemName: 'Dark school bag',
        category: 'Backpack / Bag',
        description: 'Dark school bag with a small accessory clipped to zipper.',
        color: 'Dark Black',
        locationText: 'College Library Front Steps',
        latitude: 37.4277,
        longitude: -122.1699,
        eventDate: '2026-12-08',
        eventTime: '15:00',
        custodyStatus: 'Library Front Desk',
        privateClues: 'Crimson rocket keychain and spiral calculus notebook',
      });

    const matchesRes = await request(app)
      .get('/api/matches')
      .set('Authorization', `Bearer ${studentToken}`);
    matchId = matchesRes.body.matches[0].matchId;
  });

  it('never auto-confirms ownership, hides private clues & questions from finder, and blocks non-claimants', async () => {
    const matchRes = await request(app)
      .get(`/api/matches/${matchId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(matchRes.body.match.isOwnershipVerified).toBe(false);

    // Finder view must NOT contain questions, answers, or privateClues
    const finderVer = await request(app)
      .get(`/api/verifications/match/${matchId}`)
      .set('Authorization', `Bearer ${finderToken}`);
    expect(finderVer.status).toBe(200);
    expect(finderVer.body.verification.viewerRole).toBe('finder');
    expect(finderVer.body.verification.questions).toBeUndefined();
    expect(JSON.stringify(finderVer.body)).not.toContain('rocket');
    expect(JSON.stringify(finderVer.body)).not.toContain('calculus');

    // Claimant view contains questions without leaking secret words
    const claimantVer = await request(app)
      .get(`/api/verifications/match/${matchId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(claimantVer.status).toBe(200);
    expect(claimantVer.body.verification.viewerRole).toBe('claimant');
    expect(claimantVer.body.verification.questions.length).toBeGreaterThanOrEqual(2);
    expect(claimantVer.body.verification.privateEvaluationBasis).toBeUndefined();
    expect(JSON.stringify(claimantVer.body)).not.toContain('rocket');
    expect(JSON.stringify(claimantVer.body)).not.toContain('calculus');

    // Finder and bystander cannot submit verification answers
    const finderSubmit = await request(app)
      .post(`/api/verifications/${matchId}/submit`)
      .set('Authorization', `Bearer ${finderToken}`)
      .send({ answers: { q1: 'red rocket keychain' } });
    expect(finderSubmit.status).toBe(403);

    const bystanderSubmit = await request(app)
      .post(`/api/verifications/${matchId}/submit`)
      .set('Authorization', `Bearer ${bystanderToken}`)
      .send({ answers: { q1: 'red rocket keychain' } });
    expect(bystanderSubmit.status).toBe(403);
  });

  it('verifies ownership when accurate private clues are supplied and unlocks recovery coordination', async () => {
    // Recovery cannot skip straight to handover before verification
    const prematureHandover = await request(app)
      .patch(`/api/recoveries/${matchId}/status`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ status: 'handover_coordination', handoverLocation: 'Library Desk' });
    expect(prematureHandover.status).toBe(400);
    expect(prematureHandover.body.error.code).toBe('VERIFICATION_REQUIRED');

    // Claimant fetches questions and submits accurate private answers
    const verRes = await request(app)
      .get(`/api/verifications/match/${matchId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    const answers = {};
    verRes.body.verification.questions.forEach((q) => {
      answers[q.id] = 'It has a small red crimson rocket keychain and a blue calculus notebook inside.';
    });

    const submitRes = await request(app)
      .post(`/api/verifications/${matchId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ answers });

    expect(submitRes.status).toBe(200);
    expect(submitRes.body.verification.status).toBe('verified');

    const updatedMatch = await request(app)
      .get(`/api/matches/${matchId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(updatedMatch.body.match.isOwnershipVerified).toBe(true);

    // Block phone number PII in handover coordination
    const piiBlocked = await request(app)
      .patch(`/api/recoveries/${matchId}/status`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        status: 'handover_coordination',
        handoverLocation: 'Call me at 555-123-4567 outside dorm',
      });
    expect(piiBlocked.status).toBe(400);
    expect(piiBlocked.body.error.code).toBe('PII_NOT_ALLOWED');

    // Valid safe public handover coordination -> item_returned -> recovery_completed
    const step1 = await request(app)
      .patch(`/api/recoveries/${matchId}/status`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        status: 'handover_coordination',
        handoverLocation: 'Main Library Front Desk',
        handoverTime: 'Tomorrow 2:00 PM',
      });
    expect(step1.status).toBe(200);
    expect(step1.body.recovery.currentStatus).toBe('handover_coordination');

    const msgRes = await request(app)
      .post(`/api/recoveries/${matchId}/messages`)
      .set('Authorization', `Bearer ${finderToken}`)
      .send({ text: 'I left the bag with the librarian at the desk.' });
    expect(msgRes.status).toBe(201);
    expect(msgRes.body.recovery.messages).toHaveLength(1);

    const step2 = await request(app)
      .patch(`/api/recoveries/${matchId}/status`)
      .set('Authorization', `Bearer ${finderToken}`)
      .send({ status: 'item_returned' });
    expect(step2.status).toBe(200);
    expect(step2.body.recovery.currentStatus).toBe('item_returned');

    // Finder alone cannot mark final recovery_completed; owner confirmation required
    const finderComplete = await request(app)
      .patch(`/api/recoveries/${matchId}/status`)
      .set('Authorization', `Bearer ${finderToken}`)
      .send({ status: 'recovery_completed' });
    expect(finderComplete.status).toBe(403);

    const ownerComplete = await request(app)
      .patch(`/api/recoveries/${matchId}/status`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ status: 'recovery_completed' });
    expect(ownerComplete.status).toBe(200);
    expect(ownerComplete.body.recovery.currentStatus).toBe('recovery_completed');
    expect(ownerComplete.body.recovery.timeline.length).toBeGreaterThanOrEqual(6);
  });

  it('enforces 3-attempt limit and rejects repeated insufficient answers', async () => {
    const verRes = await request(app)
      .get(`/api/verifications/match/${matchId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    const wrongAnswers = {};
    verRes.body.verification.questions.forEach((q) => {
      wrongAnswers[q.id] = 'Just a black backpack near the library.';
    });

    for (let i = 1; i <= 2; i += 1) {
      const attempt = await request(app)
        .post(`/api/verifications/${matchId}/submit`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ answers: wrongAnswers });
      expect(attempt.status).toBe(200);
      expect(attempt.body.verification.status).toBe('in_progress');
    }

    const thirdAttempt = await request(app)
      .post(`/api/verifications/${matchId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ answers: wrongAnswers });
    expect(thirdAttempt.status).toBe(200);
    expect(thirdAttempt.body.verification.status).toBe('rejected');

    const fourthBlocked = await request(app)
      .post(`/api/verifications/${matchId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ answers: wrongAnswers });
    expect(fourthBlocked.status).toBe(400);
  });

  it('routes inconclusive attempts to admin manual review and logs admin decision without exposing privateClues', async () => {
    const verRes = await request(app)
      .get(`/api/verifications/match/${matchId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    // Partial clue answer -> inconclusive score (45-69) -> needs_manual_review
    const partialAnswers = {};
    verRes.body.verification.questions.forEach((q) => {
      partialAnswers[q.id] = 'It had a small keychain and a notebook inside.';
    });

    const submitRes = await request(app)
      .post(`/api/verifications/${matchId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ answers: partialAnswers });

    expect(submitRes.status).toBe(200);
    expect(submitRes.body.verification.status).toBe('needs_manual_review');

    // Standard user blocked from admin review endpoints
    const forbiddenAdmin = await request(app)
      .get('/api/admin/verifications')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(forbiddenAdmin.status).toBe(403);

    // Admin inspects queue without privateClues exposed
    const adminQueue = await request(app)
      .get('/api/admin/verifications')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminQueue.status).toBe(200);
    expect(adminQueue.body.verifications).toHaveLength(1);
    expect(JSON.stringify(adminQueue.body)).not.toContain(SECRET_CLUE_TEXT);

    const verificationId = adminQueue.body.verifications[0].verificationId;
    const approveRes = await request(app)
      .post(`/api/admin/verifications/${verificationId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'approve',
        note: 'Verified student ID at campus desk',
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.verification.status).toBe('verified');

    const auditRes = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.logs).toHaveLength(1);
    expect(auditRes.body.logs[0].action).toBe('verification_approve');
  });

  it('prevents duplicate notifications and enforces notification ownership', async () => {
    const studentNotifsBefore = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${studentToken}`);
    const countBefore = studentNotifsBefore.body.total;
    expect(countBefore).toBeGreaterThanOrEqual(1);

    // Re-running investigation must NOT create duplicate match_found / verification_requested alerts
    const lostReports = await request(app)
      .get('/api/reports?mine=true')
      .set('Authorization', `Bearer ${studentToken}`);
    const lostId = lostReports.body.reports[0].reportId;

    await request(app)
      .post(`/api/matches/investigate/${lostId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    const studentNotifsAfter = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentNotifsAfter.body.total).toBe(countBefore);

    const notifId = studentNotifsAfter.body.notifications[0].notificationId;

    // Another user cannot mark student's notification read
    const forbiddenRead = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${finderToken}`);
    expect(forbiddenRead.status).toBe(403);

    // Owner can mark read
    const markRead = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(markRead.status).toBe(200);
    expect(markRead.body.notification.read).toBe(true);
  });
});
