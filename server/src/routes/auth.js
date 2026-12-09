import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/env.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { sensitiveRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  createDemoUser,
  getUserAuthRecordByEmail,
  getUserById,
  listAllUsers,
  sanitizeUserProfile,
  updateUserProfile,
} from '../services/dataStore.js';
import { hashPassword, signDemoToken, verifyPassword } from '../services/demoTokens.js';
import { demoLoginSchema, demoRegisterSchema, updateProfileSchema } from '../validators/authSchemas.js';

export const authRouter = Router();

function formatZodError(error) {
  return error.issues.map((issue) => issue.message).join(' ');
}

authRouter.post('/demo/register', sensitiveRateLimiter, async (req, res, next) => {
  try {
    if (config.firebaseConfigured || !config.isDemoMode) {
      throw new AppError(
        'Demo registration is disabled when Firebase Authentication is active.',
        400,
        'DEMO_AUTH_DISABLED'
      );
    }

    const parsed = demoRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
    }

    const existing = await getUserAuthRecordByEmail(parsed.data.email);
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const uid = `demo-${uuidv4()}`;
    const passwordHash = hashPassword(parsed.data.password);
    const user = await createDemoUser({
      uid,
      email: parsed.data.email,
      displayName: parsed.data.displayName,
      passwordHash,
    });

    const token = signDemoToken({ uid: user.uid, email: user.email });
    res.status(201).json({
      token,
      user,
      authMode: 'demo',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/demo/login', sensitiveRateLimiter, async (req, res, next) => {
  try {
    if (config.firebaseConfigured || !config.isDemoMode) {
      throw new AppError(
        'Demo login is disabled when Firebase Authentication is active.',
        400,
        'DEMO_AUTH_DISABLED'
      );
    }

    const parsed = demoLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
    }

    const userRecord = await getUserAuthRecordByEmail(parsed.data.email);
    if (!userRecord || !verifyPassword(parsed.data.password, userRecord.passwordHash)) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const user = sanitizeUserProfile(userRecord);
    const token = signDemoToken({ uid: user.uid, email: user.email });

    res.status(200).json({
      token,
      user,
      authMode: 'demo',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  res.status(200).json({ status: 'logged_out' });
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const profile = await getUserById(req.user.uid);
    if (!profile) {
      throw new AppError('User profile not found.', 404, 'PROFILE_NOT_FOUND');
    }
    res.status(200).json({
      user: profile,
      authMode: req.user.authMode,
    });
  } catch (err) {
    next(err);
  }
});

async function handleProfileUpdate(req, res, next) {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
    }

    const updated = await updateUserProfile(req.user.uid, parsed.data);
    if (!updated) {
      throw new AppError('User profile not found.', 404, 'PROFILE_NOT_FOUND');
    }

    res.status(200).json({
      user: updated,
    });
  } catch (err) {
    next(err);
  }
}

authRouter.patch('/profile', authenticate, handleProfileUpdate);
authRouter.put('/profile', authenticate, handleProfileUpdate);

authRouter.get('/admin/check', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const users = await listAllUsers();
    res.status(200).json({
      authorized: true,
      admin: req.user,
      totalUsers: users.length,
      users,
    });
  } catch (err) {
    next(err);
  }
});
