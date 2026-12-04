import { z } from 'zod';

import { emailSchema } from '../../core/http/schemas.js';
import { UserSchema } from '../users/index.js';

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  // bcrypt only uses the first 72 bytes
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(72),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const AuthResultSchema = z.object({
  user: UserSchema,
  accessToken: z.string(),
});
