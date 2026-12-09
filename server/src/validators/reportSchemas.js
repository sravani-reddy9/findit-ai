import { z } from 'zod';

export const REPORT_CATEGORIES = [
  'Backpack / Bag',
  'Electronics',
  'Keys',
  'Wallet / ID',
  'Accessories',
  'Books / Notes',
  'Clothing',
  'Other',
];

export const CUSTODY_STATUSES = [
  'With Finder',
  'Campus Security / Lost & Found Desk',
  'Library Front Desk',
  'Transit / Building Office',
  'Other Safe Custody',
];

const optionalTrimmed = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : ''));

const optionalCoord = (min, max, label) =>
  z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((val) => {
      if (val === '' || val === null || val === undefined) return null;
      const num = typeof val === 'number' ? val : Number(val);
      return num;
    })
    .refine((val) => val === null || (Number.isFinite(val) && val >= min && val <= max), {
      message: `${label} must be a valid coordinate between ${min} and ${max}.`,
    });

const baseReportFields = {
  itemName: z
    .string()
    .trim()
    .min(2, 'Item name must be at least 2 characters.')
    .max(120, 'Item name must be under 120 characters.'),
  category: z.enum(REPORT_CATEGORIES, {
    errorMap: () => ({ message: 'Please select a valid item category.' }),
  }),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters.')
    .max(1500, 'Description must be under 1500 characters.'),
  brand: optionalTrimmed(80),
  color: z
    .string()
    .trim()
    .min(2, 'Color is required (at least 2 characters).')
    .max(50, 'Color must be under 50 characters.'),
  locationText: z
    .string()
    .trim()
    .min(2, 'Approximate location is required.')
    .max(200, 'Location must be under 200 characters.'),
  latitude: optionalCoord(-90, 90, 'Latitude'),
  longitude: optionalCoord(-180, 180, 'Longitude'),
  eventDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.'),
  eventTime: z
    .string()
    .trim()
    .regex(/^(\d{2}:\d{2})?$/, 'Time must be in HH:MM format.')
    .optional()
    .default(''),
  identifyingFeatures: optionalTrimmed(500),
};

export const createLostReportSchema = z
  .object({
    ...baseReportFields,
    privateClues: z
      .string()
      .trim()
      .min(5, 'Please provide private ownership clues (at least 5 characters) for secure verification.')
      .max(1000, 'Private clues must be under 1000 characters.'),
  })
  .strict();

export const createFoundReportSchema = z
  .object({
    ...baseReportFields,
    custodyStatus: z.enum(CUSTODY_STATUSES, {
      errorMap: () => ({ message: 'Please select a valid custody status.' }),
    }),
    privateClues: optionalTrimmed(1000),
  })
  .strict();

export const updateReportSchema = z
  .object({
    itemName: baseReportFields.itemName.optional(),
    category: baseReportFields.category.optional(),
    description: baseReportFields.description.optional(),
    brand: baseReportFields.brand,
    color: baseReportFields.color.optional(),
    locationText: baseReportFields.locationText.optional(),
    latitude: baseReportFields.latitude,
    longitude: baseReportFields.longitude,
    eventDate: baseReportFields.eventDate.optional(),
    eventTime: baseReportFields.eventTime,
    identifyingFeatures: baseReportFields.identifyingFeatures,
    custodyStatus: z.enum(CUSTODY_STATUSES).optional(),
    privateClues: z.string().trim().max(1000).optional(),
  })
  .strict();
