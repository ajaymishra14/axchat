import { z } from 'zod';
import { validatePasswordHints } from './auth-helpers';

export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    USERNAME_REGEX,
    'Username must be 3–24 characters using only lowercase letters, numbers, or underscores.',
  );

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Display name is required.')
  .max(60, 'Display name must be 60 characters or fewer.');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be 128 characters or fewer.')
  .regex(/[A-Za-z]/, 'Password must include at least one letter.')
  .regex(/[0-9]/, 'Password must include at least one number.');

export const bioSchema = z.string().trim().max(280, 'Bio must be 280 characters or fewer.');

export const signUpSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  confirmPassword: z.string(),
  passwordHints: z
    .tuple([
      z.string().trim().max(160, 'Each password hint must be 160 characters or fewer.'),
      z.string().trim().max(160, 'Each password hint must be 160 characters or fewer.'),
      z.string().trim().max(160, 'Each password hint must be 160 characters or fewer.'),
    ])
    .default(['', '', '']),
}).superRefine((data, ctx) => {
  if (data.password !== data.confirmPassword) {
    ctx.addIssue({
      code: 'custom',
      message: 'Passwords do not match.',
      path: ['confirmPassword'],
    });
  }
  const hintError = validatePasswordHints(data.passwordHints, data.password);
  if (hintError) {
    ctx.addIssue({ code: 'custom', message: hintError, path: ['passwordHints'] });
  }
});

export const signInSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, 'Password is required.'),
});

export const profileUpdateSchema = z.object({
  display_name: displayNameSchema,
  bio: bioSchema,
});

export const passwordChangeSchema = z
  .object({
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });
