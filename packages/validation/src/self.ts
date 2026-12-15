import { z } from 'zod';
import { optionalEmail, optionalText, phone } from './common';

/** Fields a rider may change about themselves (USER_ROLES §3). */
export const updateOwnProfileSchema = z
  .object({
    phone,
    email: optionalEmail,
    emergencyContactName: z.string().trim().min(1).max(120),
    emergencyContactPhone: phone,
    emergencyContactRelation: optionalText(60),
    residentialArea: optionalText(120),
  })
  .partial();
