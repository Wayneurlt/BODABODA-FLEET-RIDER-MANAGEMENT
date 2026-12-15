import { z } from 'zod';
import { email, optionalEmail, password, phone, requiredText } from './common';

export const appKind = z.enum(['owner', 'rider', 'admin']);

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your phone number or email'),
  password: z.string().min(1, 'Enter your password'),
  app: appKind,
});

export const registerOwnerSchema = z.object({
  fullName: requiredText(120, 'Full name'),
  phone,
  email: optionalEmail,
  password,
  organizationName: requiredText(120, 'Business name'),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: password,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Choose a password different from the current one',
    path: ['newPassword'],
  });

export const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your phone number or email'),
  app: appKind.optional(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, 'This reset link is invalid'),
  newPassword: password,
});

export const refreshSchema = z.object({ refreshToken: z.string().min(20).optional() });

export type LoginInput = z.input<typeof loginSchema>;
export type RegisterOwnerInput = z.input<typeof registerOwnerSchema>;
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;
export { email as emailSchema };
