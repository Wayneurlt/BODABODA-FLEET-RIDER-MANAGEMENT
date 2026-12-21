export * from './common';
export * from './auth';
export * from './fleet';
export * from './finance';
export * from './hr';
export * from './org';
export * from './self';
export * from './tracking';

import type { z } from 'zod';

/** Flatten a ZodError into `{ fieldPath: message }` for form display (first message per field). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
