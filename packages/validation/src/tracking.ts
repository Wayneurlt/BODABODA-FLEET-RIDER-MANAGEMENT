import { z } from 'zod';
import { dateOnly, id, isoInstant } from './common';

/** One position from the rider's phone. Bad fixes (very inaccurate) are dropped by the API. */
export const locationPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(100_000).nullish(),
  speedKmh: z.number().min(0).max(400).nullish(),
  recordedAt: isoInstant,
});

/** The phone sends what it collected since the last send (about once a minute). */
export const locationBatchSchema = z.object({
  points: z.array(locationPointSchema).min(1).max(500),
});

export const locationConsentSchema = z.object({ consent: z.boolean() });

export const trackingSettingsSchema = z.object({
  enabled: z.boolean(),
  zone: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      radiusKm: z.number().min(0.5, 'At least 0.5 km').max(500, 'At most 500 km'),
    })
    .nullable(),
  idleAlertHours: z.number().int().min(1, 'At least 1 hour').max(24, 'At most 24 hours').nullable(),
});

export const trackingHistoryQuery = z
  .object({
    date: dateOnly,
    riderId: id.optional(),
    motorbikeId: id.optional(),
  })
  .refine((q) => !!q.riderId !== !!q.motorbikeId, { message: 'Choose a rider or a motorbike', path: ['riderId'] });

export type LocationPointInput = z.input<typeof locationPointSchema>;
export type TrackingSettingsInput = z.input<typeof trackingSettingsSchema>;
