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

/**
 * Two ways back in: the link from a reset e-mail (token), or the 6-digit code from a reset text
 * together with the phone number or e-mail it was asked for (identifier + code).
 */
export const resetPasswordSchema = z
  .object({
    token: z.string().trim().optional(),
    identifier: z.string().trim().optional(),
    code: z.string().trim().optional(),
    newPassword: password,
  })
  .superRefine((v, ctx) => {
    if (v.token) {
      if (v.token.length < 20) ctx.addIssue({ code: 'custom', path: ['token'], message: 'This reset link is invalid' });
      return;
    }
    if (!v.identifier) ctx.addIssue({ code: 'custom', path: ['identifier'], message: 'Enter your phone number or email' });
    if (!/^\d{6}$/.test(v.code ?? '')) ctx.addIssue({ code: 'custom', path: ['code'], message: 'Enter the 6-digit code from the text message' });
  });

export const refreshSchema = z.object({ refreshToken: z.string().min(20).optional() });

export type LoginInput = z.input<typeof loginSchema>;
export type RegisterOwnerInput = z.input<typeof registerOwnerSchema>;
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;
export { email as emailSchema };
