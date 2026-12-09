import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { getReportSecretById, resetDemoReports, resetDemoUsers } from '../src/services/dataStore.js';

// Minimal valid image byte headers for magic-bytes validation tests
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01,
]);
const VALID_WEBP = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

describe('Phase 3: Lost & Found Reporting, Image Validation & Privacy', () => {
  const app = createApp();
  let userToken = '';
  let secondUserToken = '';

  beforeEach(async () => {
    resetDemoUsers();
    resetDemoReports({ empty: true });

    const loginRes = await request(app).post('/api/auth/demo/login').send({
      email: 'alex.student@campus.edu',
      password: 'DemoUser123!',
    });
    userToken = loginRes.body.token;

    const regRes = await request(app).post('/api/auth/demo/register').send({
      email: 'jordan.finder@campus.edu',
      password: 'StrongPassword123!',
      displayName: 'Jordan Lee',
    });
    secondUserToken = regRes.body.token;
  });

  it('requires authentication to create lost or found reports', async () => {
    const lostRes = await request(app).post('/api/reports/lost').send({
      itemName: 'Laptop Charger',
      category: 'Electronics',
      description: 'White 65W USB-C charger with braided cable.',
      color: 'White',
      locationText: 'Engineering Hall',
      eventDate: '2026-12-08',
      privateClues: 'Initials AR etched near plug',
    });
    expect(lostRes.status).toBe(401);

    const foundRes = await request(app).post('/api/reports/found').send({
      itemName: 'Silver Keys',
      category: 'Keys',
      description: 'Set of three silver keys found near bike rack.',
      color: 'Silver',
      locationText: 'North Quad',
      eventDate: '2026-12-08',
      custodyStatus: 'With Finder',
    });
    expect(foundRes.status).toBe(401);
  });

  it('creates a lost report with image, isolates privateClues, and strips PII from public APIs', async () => {
    const secretClue = 'Tiny blue sticker inside battery door and 4242 tag';

    const createRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${userToken}`)
      .field('itemName', 'Sony Wireless Headphones')
      .field('category', 'Electronics')
      .field('description', 'Matte black over-ear noise cancelling headphones in soft pouch.')
      .field('brand', 'Sony')
      .field('color', 'Black')
      .field('locationText', 'Science Library 3rd Floor')
      .field('latitude', '37.4275')
      .field('longitude', '-122.1697')
      .field('eventDate', '2026-12-08')
      .field('eventTime', '15:10')
      .field('privateClues', secretClue)
      .attach('image', VALID_PNG, { filename: 'headphones.png', contentType: 'image/png' });

    expect(createRes.status).toBe(201);
    const created = createRes.body.report;
    expect(created.type).toBe('lost');
    expect(created.hasPrivateClues).toBe(true);
    expect(created.imageUrl).toMatch(/^\/api\/images\/[0-9a-f-]{36}$/i);

    // Private clues, raw coordinates, and ownerUid must NOT be returned in public responses
    expect(created.privateClues).toBeUndefined();
    expect(created.coordinates).toBeUndefined();
    expect(created.ownerUid).toBeUndefined();

    // Verify private clues are stored separately in backend secrets
    const secretRecord = await getReportSecretById(created.reportId);
    expect(secretRecord).not.toBeNull();
    expect(secretRecord.privateClues).toBe(secretClue);

    // Browse as second user must never leak private clues
    const browseRes = await request(app)
      .get('/api/reports')
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(browseRes.status).toBe(200);
    expect(browseRes.body.reports).toHaveLength(1);
    expect(JSON.stringify(browseRes.body)).not.toContain(secretClue);
    expect(browseRes.body.reports[0].isOwner).toBe(false);

    // Image should be served securely with nosniff and CSP headers
    const imgRes = await request(app).get(created.imageUrl);
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers['content-type']).toBe('image/png');
    expect(imgRes.headers['x-content-type-options']).toBe('nosniff');
    expect(imgRes.headers['x-storage-mode']).toBe('demo');
  });

  it('creates a found report with custody status and hidden private finder details', async () => {
    const finderSecret = 'Inside zip pocket contains receipt from Campus Cafe #918';

    const createRes = await request(app)
      .post('/api/reports/found')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .field('itemName', 'Canvas Tote Bag')
      .field('category', 'Backpack / Bag')
      .field('description', 'Beige canvas tote bag left on bench near auditorium.')
      .field('color', 'Beige')
      .field('locationText', 'Main Auditorium Bench')
      .field('eventDate', '2026-12-08')
      .field('custodyStatus', 'Campus Security / Lost & Found Desk')
      .field('privateClues', finderSecret)
      .attach('image', VALID_JPEG, { filename: 'tote.jpg', contentType: 'image/jpeg' });

    expect(createRes.status).toBe(201);
    expect(createRes.body.report.type).toBe('found');
    expect(createRes.body.report.custodyStatus).toBe('Campus Security / Lost & Found Desk');
    expect(createRes.body.report.privateClues).toBeUndefined();

    const detailRes = await request(app).get(`/api/reports/${createRes.body.report.reportId}`);
    expect(detailRes.status).toBe(200);
    expect(JSON.stringify(detailRes.body)).not.toContain(finderSecret);
  });

  it('rejects unsupported file types, spoofed image bytes, and files over 5 MB', async () => {
    // 1. Disallowed MIME type
    const badMimeRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${userToken}`)
      .field('itemName', 'Leather Wallet')
      .field('category', 'Wallet / ID')
      .field('description', 'Brown leather bifold wallet lost near cafeteria.')
      .field('color', 'Brown')
      .field('locationText', 'Student Union Cafeteria')
      .field('eventDate', '2026-12-08')
      .field('privateClues', 'Contains library card ending 881')
      .attach('image', Buffer.from('<svg></svg>'), {
        filename: 'payload.svg',
        contentType: 'image/svg+xml',
      });
    expect(badMimeRes.status).toBe(400);
    expect(badMimeRes.body.error.code).toBe('INVALID_FILE_TYPE');

    // 2. Spoofed MIME header with invalid magic bytes
    const spoofedRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${userToken}`)
      .field('itemName', 'Leather Wallet')
      .field('category', 'Wallet / ID')
      .field('description', 'Brown leather bifold wallet lost near cafeteria.')
      .field('color', 'Brown')
      .field('locationText', 'Student Union Cafeteria')
      .field('eventDate', '2026-12-08')
      .field('privateClues', 'Contains library card ending 881')
      .attach('image', Buffer.from('NOT_A_REAL_JPEG_BINARY_PAYLOAD'), {
        filename: 'fake.jpg',
        contentType: 'image/jpeg',
      });
    expect(spoofedRes.status).toBe(400);
    expect(spoofedRes.body.error.code).toBe('INVALID_IMAGE_CONTENT');

    // 3. Oversized file (> 5 MB)
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1024, 0x00);
    VALID_PNG.copy(oversized, 0);
    const tooLargeRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${userToken}`)
      .field('itemName', 'Leather Wallet')
      .field('category', 'Wallet / ID')
      .field('description', 'Brown leather bifold wallet lost near cafeteria.')
      .field('color', 'Brown')
      .field('locationText', 'Student Union Cafeteria')
      .field('eventDate', '2026-12-08')
      .field('privateClues', 'Contains library card ending 881')
      .attach('image', oversized, { filename: 'huge.png', contentType: 'image/png' });
    expect(tooLargeRes.status).toBe(400);
    expect(tooLargeRes.body.error.code).toBe('FILE_TOO_LARGE');

    // 4. Valid WebP succeeds
    const webpRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${userToken}`)
      .field('itemName', 'Leather Wallet')
      .field('category', 'Wallet / ID')
      .field('description', 'Brown leather bifold wallet lost near cafeteria.')
      .field('color', 'Brown')
      .field('locationText', 'Student Union Cafeteria')
      .field('eventDate', '2026-12-08')
      .field('privateClues', 'Contains library card ending 881')
      .attach('image', VALID_WEBP, { filename: 'wallet.webp', contentType: 'image/webp' });
    expect(webpRes.status).toBe(201);
  });

  it('prevents other users from editing or deleting reports and cleans up images on delete', async () => {
    const createRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${userToken}`)
      .field('itemName', 'House Keys')
      .field('category', 'Keys')
      .field('description', 'Brass house keys with green rubber cap.')
      .field('color', 'Brass / Green')
      .field('locationText', 'West Gate')
      .field('eventDate', '2026-12-08')
      .field('privateClues', 'Key tag has apartment 4B written on back')
      .attach('image', VALID_PNG, { filename: 'keys.png', contentType: 'image/png' });

    const { reportId, imageUrl } = createRes.body.report;

    // Second user cannot update or delete first user's report
    const forbiddenPatch = await request(app)
      .patch(`/api/reports/${reportId}`)
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({ color: 'Red' });
    expect(forbiddenPatch.status).toBe(403);

    const forbiddenDelete = await request(app)
      .delete(`/api/reports/${reportId}`)
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(forbiddenDelete.status).toBe(403);

    // Invalid image ID / traversal attempt is rejected
    const badImg = await request(app).get('/api/images/not-a-valid-uuid');
    expect(badImg.status).toBe(400);

    // Owner can delete report, which removes secrets and image access
    const deleteRes = await request(app)
      .delete(`/api/reports/${reportId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(deleteRes.status).toBe(200);

    const afterDeleteImg = await request(app).get(imageUrl);
    expect(afterDeleteImg.status).toBe(404);
    expect(await getReportSecretById(reportId)).toBeNull();
  });

  it('filters reports by type, category, and mine=true', async () => {
    await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        itemName: 'Blue Water Bottle',
        category: 'Other',
        description: 'Insulated stainless steel bottle with dent at base.',
        color: 'Blue',
        locationText: 'Gymnasium',
        eventDate: '2026-12-08',
        privateClues: 'Sticker of Saturn on bottom',
      });

    await request(app)
      .post('/api/reports/found')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({
        itemName: 'Silver MacBook',
        category: 'Electronics',
        description: '14-inch silver laptop left in lecture room 101.',
        color: 'Silver',
        locationText: 'Lecture Room 101',
        eventDate: '2026-12-08',
        custodyStatus: 'Campus Security / Lost & Found Desk',
      });

    const foundOnly = await request(app).get('/api/reports?type=found&category=Electronics');
    expect(foundOnly.status).toBe(200);
    expect(foundOnly.body.reports).toHaveLength(1);
    expect(foundOnly.body.reports[0].itemName).toBe('Silver MacBook');

    const unauthMine = await request(app).get('/api/reports?mine=true');
    expect(unauthMine.status).toBe(401);

    const mineRes = await request(app)
      .get('/api/reports?mine=true')
      .set('Authorization', `Bearer ${userToken}`);
    expect(mineRes.status).toBe(200);
    expect(mineRes.body.reports).toHaveLength(1);
    expect(mineRes.body.reports[0].itemName).toBe('Blue Water Bottle');
  });
});
