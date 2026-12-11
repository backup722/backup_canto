import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { LocalAuthUser } from '../../middleware/clerk-authentication.js';
import { lockAuthIdentity } from './auth-identity-lock.js';

const profileSchema = z.object({
  id: z.string().regex(/^user_[A-Za-z0-9_-]{1,250}$/),
  banned: z.literal(false), locked: z.literal(false), deprovisioned: z.literal(false),
  primaryEmailAddressId: z.string().min(1),
  emailAddresses: z.array(z.object({
    id: z.string(), emailAddress: z.string().email().max(254),
    verification: z.object({ status: z.string() }).nullable(),
  })).max(100),
  firstName: z.string().max(256).nullable(), lastName: z.string().max(256).nullable(),
});
const localUserSelect = { id: true, name: true, email: true, avatar: true, isEmailVerified: true } as const;

export async function provisionClerkUser(database: PrismaClient, issuer: string, subject: string, profile: unknown): Promise<LocalAuthUser | null> {
  const parsed = profileSchema.safeParse(profile);
  if (!parsed.success || parsed.data.id !== subject) return null;
  const primary = parsed.data.emailAddresses.filter(email => email.id === parsed.data.primaryEmailAddressId);
  if (primary.length !== 1 || primary[0]!.verification?.status !== 'verified') return null;
  const email = primary[0]!.emailAddress.toLowerCase();
  const name = [parsed.data.firstName, parsed.data.lastName].filter(Boolean).join(' ').trim().slice(0, 100) || 'Learner';
  try {
    return await database.$transaction(async tx => {
      await lockAuthIdentity(tx, issuer, subject);
      const deleted = await tx.authIdentityTombstone.findUnique({ where: { issuer_subject: { issuer, subject } } });
      if (deleted) return null;
      const identity = await tx.authIdentity.findUnique({ where: { issuer_subject: { issuer, subject } },
        select: { enabled: true, user: { select: localUserSelect } } });
      if (identity) return identity.enabled ? identity.user : null;
      const collisions = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM users WHERE lower(email) = ${email} LIMIT 1`;
      if (collisions.length) return null;
      return tx.user.create({ data: { name, email, passwordHash: null, isEmailVerified: true,
        authIdentities: { create: { issuer, subject } } }, select: localUserSelect });
    }, { maxWait: 5000, timeout: 10000, isolationLevel: 'ReadCommitted' });
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2002') return null;
    throw error;
  }
}
