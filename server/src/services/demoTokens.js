import crypto from 'node:crypto';

// Ephemeral per-process fallback secret if DEMO_TOKEN_SECRET is not set.
// In live Firebase mode, Firebase ID tokens are verified via firebase-admin instead.
const runtimeFallbackSecret = crypto.randomBytes(32).toString('hex');

function getSecret() {
  return process.env.DEMO_TOKEN_SECRET || runtimeFallbackSecret;
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  const derivedHex = crypto.scryptSync(password, salt, 64).toString('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = Buffer.from(derivedHex, 'hex');
  if (expectedBuf.length !== derivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

export function signDemoToken(payload, ttlSeconds = 60 * 60 * 12) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    uid: payload.uid,
    email: payload.email,
    iat: now,
    exp: now + ttlSeconds,
  };
  const headerPart = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'DEMO' }));
  const payloadPart = base64UrlEncode(JSON.stringify(claims));
  const signingInput = `${headerPart}.${payloadPart}`;
  const signature = crypto.createHmac('sha256', getSecret()).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

export function verifyDemoToken(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [headerPart, payloadPart, providedSig] = parts;
  const signingInput = `${headerPart}.${payloadPart}`;
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(signingInput).digest('base64url');

  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const claims = JSON.parse(base64UrlDecode(payloadPart));
    const now = Math.floor(Date.now() / 1000);
    if (!claims.uid || typeof claims.exp !== 'number' || claims.exp < now) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}
