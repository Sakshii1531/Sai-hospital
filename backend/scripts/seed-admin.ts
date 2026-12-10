/**
 * Creates the first admin account, or promotes an existing user with that email. It gets no role,
 * which makes it a Super Admin (every permission); it then creates roles and staff in the admin panel.
 *   npm run seed:admin
 * Reads SEED_ADMIN_NAME / SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD from the environment.
 * Safe to run repeatedly: it never changes an existing user's password.
 */
import { z } from 'zod';

import { env } from '../src/config/env.js';
import { emailSchema } from '../src/core/http/schemas.js';
import { connectDatabase, disconnectDatabase } from '../src/infra/database.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { UserModel } from '../src/modules/users/user.model.js';

const parsed = z
  .object({
    SEED_ADMIN_NAME: z.string().trim().min(2).default('Administrator'),
    SEED_ADMIN_EMAIL: emailSchema,
    SEED_ADMIN_PASSWORD: z.string().min(8, 'SEED_ADMIN_PASSWORD must be at least 8 characters').max(72),
  })
  .safeParse(process.env);

if (!parsed.success) {
  process.stderr.write(`Cannot seed admin:\n${z.prettifyError(parsed.error)}\n`);
  process.exit(1);
}

const { SEED_ADMIN_NAME: name, SEED_ADMIN_EMAIL: email, SEED_ADMIN_PASSWORD: password } = parsed.data;
const say = (message: string) => process.stdout.write(`${message}\n`);

await connectDatabase(env.MONGODB_URI);
try {
  const existing = await UserModel.findOne({ email });
  if (!existing) {
    await UserModel.create({ name, email, role: 'admin', passwordHash: await hashPassword(password) });
    say(`Admin created: ${email}`);
  } else if (existing.role !== 'admin' || !existing.isActive) {
    existing.role = 'admin';
    existing.isActive = true;
    await existing.save();
    say(`Existing user ${email} promoted to admin (password unchanged)`);
  } else {
    say(`Admin ${email} already exists (password unchanged)`);
  }
} finally {
  await disconnectDatabase();
}
