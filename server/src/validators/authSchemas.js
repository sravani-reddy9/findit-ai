import { z } from 'zod';

export const demoRegisterSchema = z
  .object({
    email: z.string().trim().email('Please enter a valid email address.'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .max(128, 'Password must be under 128 characters.'),
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters.')
      .max(80, 'Display name must be under 80 characters.'),
  })
  .strict();

export const demoLoginSchema = z
  .object({
    email: z.string().trim().email('Please enter a valid email address.'),
    password: z.string().min(1, 'Password is required.'),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters.')
      .max(80, 'Display name must be under 80 characters.')
      .optional(),
    phone: z.string().trim().max(30, 'Phone number is too long.').optional(),
    locationPreference: z.string().trim().max(120, 'Preferred location is too long.').optional(),
    bio: z.string().trim().max(300, 'Bio must be under 300 characters.').optional(),
  })
  .strict();
