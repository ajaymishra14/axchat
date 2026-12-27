import { z } from 'zod';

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

export const optionalEmailSchema = z
  .string()
  .trim()
  .transform((v) => (v === '' ? undefined : v.toLowerCase()))
  .optional()
  .refine((v) => !v || z.string().email().safeParse(v).success, {
    message: 'Enter a valid email address or leave it blank.',
  });

export const bioSchema = z.string().trim().max(280, 'Bio must be 280 characters or fewer.');

export const signUpSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  password: passwordSchema,
  recoveryEmail: optionalEmailSchema,
});

export const signInSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Enter your username or email address.')
    .refine(
      (val) => {
        const clean = val.replace(/^@/, '').toLowerCase();
        if (clean.includes('@')) {
          return z.string().email().safeParse(clean).success;
        }
        return USERNAME_REGEX.test(clean);
      },
      { message: 'Enter a valid @username or email address.' },
    ),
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
