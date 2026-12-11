import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { PlaylistSyncError, syncLeaseLost } from "./playlist-sync.error.js";

export const SYNC_LEASE_TTL_MS = 30_000;
export const SYNC_RENEW_INTERVAL_MS = 10_000;

async function bounded<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Redis sync command timed out")), 2_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export interface SyncLease {
  readonly key: string;
  readonly token: string;
}

const renewScript = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('PEXPIRE', KEYS[1], ARGV[2])
  end
  return 0
`;
const releaseScript = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0
`;

export function createSyncLeaseStore(client: Pick<Redis, "set" | "eval">, kind: "playlist" | "video" = "playlist") {
  return {
    async acquire(resourceId: string): Promise<SyncLease | null> {
      const lease = { key: `sync:${kind}:${resourceId}`, token: randomUUID() };
      try {
        const result = await bounded(client.set(lease.key, lease.token, "PX", SYNC_LEASE_TTL_MS, "NX"));
        return result === "OK" ? lease : null;
      } catch {
        throw new PlaylistSyncError("PLAYLIST_SYNC_UNAVAILABLE", "Playlist sync is temporarily unavailable.", 503);
      }
    },
    async assertOwned(lease: SyncLease): Promise<void> {
      let result: unknown;
      try {
        result = await bounded(client.eval(renewScript, 1, lease.key, lease.token, SYNC_LEASE_TTL_MS));
      } catch {
        throw new PlaylistSyncError("PLAYLIST_SYNC_UNAVAILABLE", "Playlist sync ownership could not be verified.", 503);
      }
      if (result !== 1) throw syncLeaseLost();
    },
    async release(lease: SyncLease): Promise<void> {
      await bounded(client.eval(releaseScript, 1, lease.key, lease.token));
    },
  };
}

export type SyncLeaseStore = ReturnType<typeof createSyncLeaseStore>;
