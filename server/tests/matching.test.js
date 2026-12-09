import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetDemoReports, resetDemoUsers } from '../src/services/dataStore.js';
import { analyzeReportImage } from '../src/agents/imageAnalysisAgent.js';
import {
  buildPublicSummaryForComparison,
  compareReportsDemo,
  compareReportsSemantic,
} from '../src/agents/semanticComparison.js';
import { computeWeightedMatchScore, scoreLocation } from '../src/agents/matchingEngine.js';

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe('Phase 4: AI Image Analysis, Caching & Weighted Matching Engine', () => {
  const app = createApp();
  let studentToken = '';
  let finderToken = '';
  let bystanderToken = '';
  let adminToken = '';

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
  });

  it('distinguishes genuine Gemini image analysis from Demo Mode and caches by imageHash', async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        objectType: 'Backpack',
        suggestedCategory: 'Backpack / Bag',
        mainColors: ['Black'],
        brandOrLogo: 'Unidentified',
        shape: 'Rectangular soft pack',
        material: 'Nylon',
        distinctiveFeatures: ['small red keychain on zipper'],
        imageClarity: 'clear',
        visualSummary: 'Black nylon backpack with a small red keychain attached.',
      }),
    });

    const fakeGeminiClient = { models: { generateContent: mockGenerateContent } };

    // 1. Live Gemini call (cache miss)
    const firstCall = await analyzeReportImage(
      {
        imageBuffer: VALID_PNG,
        mimeType: 'image/png',
        imageHash: 'hash-gemini-001',
        reportContext: { itemName: 'Backpack', category: 'Backpack / Bag', color: 'Black' },
      },
      { geminiClient: fakeGeminiClient }
    );

    expect(firstCall.source).toBe('gemini');
    expect(firstCall.isSimulated).toBe(false);
    expect(firstCall.cacheHit).toBe(false);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    // 2. Second call with same hash must hit cache without calling Gemini again
    const secondCall = await analyzeReportImage(
      {
        imageBuffer: VALID_PNG,
        mimeType: 'image/png',
        imageHash: 'hash-gemini-001',
        reportContext: { itemName: 'Backpack', category: 'Backpack / Bag', color: 'Black' },
      },
      { geminiClient: fakeGeminiClient }
    );

    expect(secondCall.source).toBe('gemini');
    expect(secondCall.isSimulated).toBe(false);
    expect(secondCall.cacheHit).toBe(true);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    // 3. Demo Mode call (no Gemini client) must clearly mark isSimulated: true
    const demoCall = await analyzeReportImage({
      imageBuffer: VALID_PNG,
      mimeType: 'image/png',
      imageHash: 'hash-demo-002',
      reportContext: {
        itemName: 'Black backpack',
        category: 'Backpack / Bag',
        color: 'Black',
        description: 'Black backpack with red keychain.',
      },
    });

    expect(demoCall.source).toBe('demo');
    expect(demoCall.isSimulated).toBe(true);
  });

  it('handles Gemini API errors and malformed JSON gracefully without fabricating Gemini results', async () => {
    const failingClient = {
      models: {
        generateContent: vi.fn().mockRejectedValue(new Error('429 Quota Exceeded')),
      },
    };

    const result = await analyzeReportImage(
      {
        imageBuffer: VALID_PNG,
        mimeType: 'image/png',
        imageHash: 'hash-fail-003',
        reportContext: { category: 'Electronics' },
      },
      { geminiClient: failingClient }
    );

    expect(result.analysisStatus).toBe('failed');
    expect(result.source).toBe('gemini_error');
    expect(result.isSimulated).toBe(false);

    // Malformed JSON also handled safely in semantic comparison
    const badJsonClient = {
      models: {
        generateContent: vi.fn().mockResolvedValue({ text: '{not-valid-json' }),
      },
    };
    const fallbackComparison = await compareReportsSemantic(
      {
        type: 'lost',
        itemName: 'Black backpack',
        category: 'Backpack / Bag',
        description: 'Black backpack with a small red keychain.',
        color: 'Black',
        locationText: 'College Library',
      },
      {
        type: 'found',
        itemName: 'Dark school bag',
        category: 'Backpack / Bag',
        description: 'Dark school bag with a red accessory attached.',
        color: 'Dark Grey',
        locationText: 'Library Steps',
      },
      { geminiClient: badJsonClient }
    );

    expect(fallbackComparison.source).toBe('fallback_deterministic');
    expect(fallbackComparison.isSimulated).toBe(true);
  });

  it('understands semantic synonyms and never exposes privateClues to AI comparison', () => {
    const lost = {
      type: 'lost',
      itemName: 'Black backpack',
      category: 'Backpack / Bag',
      description: 'Black backpack with a small red keychain.',
      color: 'Black',
      locationText: 'College Library',
      privateClues: 'SECRET_NOTEBOOK_AND_ID_999',
    };
    const found = {
      type: 'found',
      itemName: 'Dark school bag',
      category: 'Backpack / Bag',
      description: 'Dark school bag with a red accessory attached.',
      color: 'Dark',
      locationText: 'College Library Entrance',
      privateClues: 'SECRET_FINDER_NOTE_777',
    };

    const publicSummary = buildPublicSummaryForComparison(lost);
    expect(JSON.stringify(publicSummary)).not.toContain('SECRET_NOTEBOOK_AND_ID_999');
    expect(publicSummary.privateClues).toBeUndefined();

    const comparison = compareReportsDemo(lost, found);
    expect(comparison.descriptionSimilarity).toBeGreaterThanOrEqual(55);
  });

  it('computes weighted scores accurately, rejects same-type reports, and scores only available evidence', () => {
    const lost = {
      reportId: 'l1',
      type: 'lost',
      ownerUid: 'u1',
      itemName: 'Black backpack',
      category: 'Backpack / Bag',
      description: 'Black backpack with red keychain',
      color: 'Black',
      brand: '',
      locationText: 'Main Library',
      coordinates: null,
      eventDate: '2026-12-08',
      eventTime: '10:00',
    };

    expect(() =>
      computeWeightedMatchScore({
        lostReport: lost,
        foundReport: { ...lost, reportId: 'l2' },
        semanticResult: { descriptionSimilarity: 100, imageVisualSimilarity: null },
      })
    ).toThrow(/same type/i);

    const foundNoImageNoGps = {
      reportId: 'f1',
      type: 'found',
      ownerUid: 'u2',
      itemName: 'Dark school bag',
      category: 'Backpack / Bag',
      description: 'Dark school bag with red accessory',
      color: 'Dark',
      brand: '',
      locationText: 'Main Library Desk',
      coordinates: null,
      eventDate: '2026-12-08',
      eventTime: '12:00',
    };

    const scoreNoImage = computeWeightedMatchScore({
      lostReport: lost,
      foundReport: foundNoImageNoGps,
      semanticResult: {
        descriptionSimilarity: 90,
        imageVisualSimilarity: null,
        matchingPoints: ['Semantic match'],
        differences: [],
        source: 'demo',
        isSimulated: true,
      },
    });

    // Missing images provide no image evidence; the available evidence is normalized.
    expect(scoreNoImage.breakdown.image.available).toBe(false);
    expect(scoreNoImage.breakdown.image.score).toBe(0);
    expect(scoreNoImage.breakdown.image.effectiveWeight).toBe(0);
    expect(scoreNoImage.breakdown.location.basis).toBe('text_approximate');
    expect(scoreNoImage.breakdown.location.score).toBeLessThanOrEqual(75);
    expect(scoreNoImage.confidenceScore).toBeGreaterThanOrEqual(55);
    expect(scoreNoImage.confidenceScore).toBeLessThanOrEqual(100);
  });

  it('matches the same backpack across floors but rejects unrelated items at the same location', async () => {
    const lostRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        itemName: 'Black Backpack',
        category: 'Backpack / Bag',
        description: 'Black backpack with a padded laptop sleeve and side water bottle pocket.',
        brand: 'North Face Borealis',
        color: 'Black',
        locationText: 'College Library 2nd Floor',
        eventDate: '2026-12-08',
        eventTime: '13:00',
        privateClues: 'Blue calculus notebook in the inside pocket',
      });

    expect(lostRes.status).toBe(201);

    const unrelatedFound = await request(app)
      .post('/api/reports/found')
      .set('Authorization', `Bearer ${finderToken}`)
      .send({
        itemName: 'Red Leather Wallet',
        category: 'Wallet / ID',
        description: 'Red leather wallet with several cards inside.',
        brand: '',
        color: 'Red',
        locationText: 'College Library 1st Floor',
        eventDate: '2026-12-08',
        eventTime: '14:00',
        custodyStatus: 'Library Front Desk',
      });

    expect(unrelatedFound.status).toBe(201);
    expect(unrelatedFound.body.investigation.matchesFound).toBe(0);

    const unrelatedLost = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        itemName: 'Blue Running Shoes',
        category: 'Clothing',
        description: 'Blue running shoes with white soles and mesh uppers.',
        brand: '',
        color: 'Blue',
        locationText: 'College Library 2nd Floor',
        eventDate: '2026-12-08',
        eventTime: '12:00',
        privateClues: 'A green lace on the left shoe',
      });

    expect(unrelatedLost.status).toBe(201);
    expect(unrelatedLost.body.investigation.matchesFound).toBe(0);

    const similarFound = await request(app)
      .post('/api/reports/found')
      .set('Authorization', `Bearer ${finderToken}`)
      .send({
        itemName: 'Black Backpack',
        category: 'Backpack / Bag',
        description: 'Found a black backpack with padded laptop sleeve and side bottle pocket.',
        brand: 'The North Face Borealis',
        color: 'Black',
        locationText: 'College Library 1st Floor',
        eventDate: '2026-12-08',
        eventTime: '15:00',
        custodyStatus: 'Library Front Desk',
      });

    expect(similarFound.status).toBe(201);
    expect(similarFound.body.investigation.candidatesEvaluated).toBe(2);
    expect(similarFound.body.investigation.matchesFound).toBe(1);
    const matchesRes = await request(app)
      .get('/api/matches')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(matchesRes.body.matches).toHaveLength(1);
    expect(matchesRes.body.matches[0].lostReportId).toBe(lostRes.body.report.reportId);
    expect(matchesRes.body.matches[0].foundReportId).toBe(
      similarFound.body.report.reportId
    );
    expect(matchesRes.body.matches[0].breakdown.location.score).toBe(75);
    expect(matchesRes.body.matches[0].differences.join(' ')).toMatch(
      /different floors.*minor location difference/i
    );
  });

  it('automatically triggers matching on report creation, prevents duplicates, and enforces match authorization', async () => {
    // 1. Student reports lost black backpack with image
    const lostRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .field('itemName', 'Black backpack')
      .field('category', 'Backpack / Bag')
      .field('description', 'Black backpack with a small red keychain clipped to front pocket.')
      .field('color', 'Black')
      .field('locationText', 'College Library 2nd Floor')
      .field('latitude', '37.4275')
      .field('longitude', '-122.1697')
      .field('eventDate', '2026-12-08')
      .field('eventTime', '13:00')
      .field('privateClues', 'OWNER_SECRET_BLUE_CALCULATOR_INSIDE')
      .attach('image', VALID_PNG, { filename: 'lost-bag.png', contentType: 'image/png' });

    expect(lostRes.status).toBe(201);
    expect(lostRes.body.report.imageHash).toBeUndefined();
    expect(lostRes.body.report.aiAnalysis.isSimulated).toBe(true);
    expect(lostRes.body.investigation.matchesFound).toBe(0);

    // 2. Finder reports found dark school bag nearby with image -> automatic match should trigger!
    const foundRes = await request(app)
      .post('/api/reports/found')
      .set('Authorization', `Bearer ${finderToken}`)
      .field('itemName', 'Dark school bag')
      .field('category', 'Backpack / Bag')
      .field('description', 'Dark school bag with a red accessory attached near front zipper.')
      .field('color', 'Dark Black')
      .field('locationText', 'College Library Front Steps')
      .field('latitude', '37.4278')
      .field('longitude', '-122.1699')
      .field('eventDate', '2026-12-08')
      .field('eventTime', '15:30')
      .field('custodyStatus', 'Library Front Desk')
      .field('privateClues', 'FINDER_SECRET_TAG_44')
      .attach('image', VALID_PNG, { filename: 'found-bag.png', contentType: 'image/png' });

    expect(foundRes.status).toBe(201);
    expect(foundRes.body.investigation.matchesFound).toBe(1);

    // 3. Re-running investigation repeatedly must NOT create duplicate matches
    const rerun1 = await request(app)
      .post(`/api/matches/investigate/${lostRes.body.report.reportId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(rerun1.status).toBe(200);
    expect(rerun1.body.matchesFound).toBe(1);

    const studentMatches = await request(app)
      .get('/api/matches')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentMatches.status).toBe(200);
    expect(studentMatches.body.total).toBe(1);

    const match = studentMatches.body.matches[0];
    expect(match.isOwnershipVerified).toBe(false);
    expect(match.confidenceScore).toBeGreaterThanOrEqual(55);
    expect(JSON.stringify(match)).not.toContain('OWNER_SECRET_BLUE_CALCULATOR_INSIDE');
    expect(JSON.stringify(match)).not.toContain('FINDER_SECRET_TAG_44');

    // 4. Uninvolved bystander cannot read this match or trigger investigation on student's report
    const bystanderMatches = await request(app)
      .get('/api/matches')
      .set('Authorization', `Bearer ${bystanderToken}`);
    expect(bystanderMatches.status).toBe(200);
    expect(bystanderMatches.body.total).toBe(0);

    const forbiddenMatchRead = await request(app)
      .get(`/api/matches/${match.matchId}`)
      .set('Authorization', `Bearer ${bystanderToken}`);
    expect(forbiddenMatchRead.status).toBe(403);

    const forbiddenInvestigate = await request(app)
      .post(`/api/matches/investigate/${lostRes.body.report.reportId}`)
      .set('Authorization', `Bearer ${bystanderToken}`);
    expect(forbiddenInvestigate.status).toBe(403);

    // 5. Only admin can update matching weights & threshold
    const userConfigPatch = await request(app)
      .patch('/api/matches/config')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ minMatchThreshold: 70 });
    expect(userConfigPatch.status).toBe(403);

    const adminConfigPatch = await request(app)
      .patch('/api/matches/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ minMatchThreshold: 65 });
    expect(adminConfigPatch.status).toBe(200);
    expect(adminConfigPatch.body.config.minMatchThreshold).toBe(65);
  });
});
