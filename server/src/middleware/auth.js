import { config } from '../config/env.js';
import { getFirebaseAuth } from '../config/firebase.js';
import { verifyDemoToken } from '../services/demoTokens.js';
import { ensureUserProfile, getUserById } from '../services/dataStore.js';
import { AppError } from './errorHandler.js';

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required. Please sign in.', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError('Authentication token is missing.', 401, 'UNAUTHORIZED');
    }

    if (config.firebaseConfigured) {
      const firebaseAuth = getFirebaseAuth();
      const decoded = await firebaseAuth.verifyIdToken(token);
      const claimRole = decoded.admin === true ? 'admin' : 'user';
      const userProfile = await ensureUserProfile({
        uid: decoded.uid,
        email: decoded.email || '',
        displayName: decoded.name || '',
        role: claimRole,
        authProvider: 'firebase',
      });
      req.user = {
        uid: userProfile.uid,
        email: userProfile.email,
        displayName: userProfile.displayName,
        role: userProfile.role,
        authMode: 'firebase',
      };
      next();
      return;
    }

    if (!config.isDemoMode) {
      throw new AppError('Authentication provider is not configured.', 503, 'AUTH_UNAVAILABLE');
    }

    const claims = verifyDemoToken(token);
    if (!claims) {
      throw new AppError('Invalid or expired session token.', 401, 'INVALID_TOKEN');
    }

    // Always resolve role from server-side store; never trust client-provided roles.
    const userProfile = await getUserById(claims.uid);
    if (!userProfile) {
      throw new AppError('User account no longer exists.', 401, 'UNAUTHORIZED');
    }

    req.user = {
      uid: userProfile.uid,
      email: userProfile.email,
      displayName: userProfile.displayName,
      role: userProfile.role,
      authMode: 'demo',
    };
    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError('Invalid or expired authentication credentials.', 401, 'UNAUTHORIZED'));
  }
}

export async function optionalAuthenticate(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  await authenticate(req, _res, (err) => {
    if (err) {
      req.user = null;
    }
    next();
  });
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError('You do not have permission to access this resource.', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };
}
