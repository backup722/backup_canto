import type { Prisma } from '@prisma/client';

export async function lockAuthIdentity(tx: Prisma.TransactionClient, issuer: string, subject: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([issuer, subject])}, 0))`;
}
