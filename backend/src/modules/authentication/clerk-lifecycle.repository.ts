import type { PrismaClient } from '@prisma/client';
import { lockAuthIdentity } from './auth-identity-lock.js';

export interface LifecycleEvent {
  issuer: string; eventId: string; payloadHash: string; subject: string;
  type: 'user.created' | 'user.updated' | 'user.deleted';
}
export interface LifecycleRepository { apply(event: LifecycleEvent): Promise<'applied' | 'duplicate'> }
export class LifecycleEventConflict extends Error { constructor() { super('Webhook event identifier conflict'); } }

export function createClerkLifecycleRepository(database: PrismaClient): LifecycleRepository {
  return {
    async apply(event) {
      return database.$transaction(async tx => {
        await lockAuthIdentity(tx, event.issuer, event.subject);
        const inserted = await tx.$queryRaw<Array<{ eventId: string }>>`
          INSERT INTO auth_lifecycle_events (issuer, "eventId", "payloadHash", subject, "eventType")
          VALUES (${event.issuer}, ${event.eventId}, ${event.payloadHash}, ${event.subject}, ${event.type})
          ON CONFLICT (issuer, "eventId") DO NOTHING RETURNING "eventId"`;
        if (!inserted.length) {
          const rows = await tx.$queryRaw<Array<{ payloadHash: string }>>`
            SELECT "payloadHash" FROM auth_lifecycle_events WHERE issuer=${event.issuer} AND "eventId"=${event.eventId}`;
          if (rows[0]?.payloadHash !== event.payloadHash) throw new LifecycleEventConflict();
          return 'duplicate';
        }
        if (event.type === 'user.deleted') {
          await tx.$executeRaw`
            INSERT INTO auth_identity_tombstones (issuer, subject, "sourceEventId")
            VALUES (${event.issuer}, ${event.subject}, ${event.eventId})
            ON CONFLICT (issuer, subject) DO NOTHING`;
          await tx.$executeRaw`
            UPDATE auth_identities SET enabled=false, "updatedAt"=CURRENT_TIMESTAMP
            WHERE issuer=${event.issuer} AND subject=${event.subject}`;
        }
        return 'applied';
      }, { maxWait: 5000, timeout: 10000, isolationLevel: 'ReadCommitted' });
    },
  };
}
