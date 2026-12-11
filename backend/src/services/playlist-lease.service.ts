import { PlaylistSyncError } from "./playlist-sync.error.js";
import { SYNC_RENEW_INTERVAL_MS, type SyncLeaseStore } from "./sync-lock.service.js";

export const SYNC_DEADLINE_MS = 90_000;

export async function abortable<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let listener: (() => void) | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise<never>((_resolve, reject) => {
        listener = () => reject(signal.reason);
        signal.addEventListener("abort", listener, { once: true });
      }),
    ]);
  } finally {
    if (listener) signal.removeEventListener("abort", listener);
  }
}

export async function withPlaylistLease<T>(
  deps: { leases: SyncLeaseStore; deadlineMs?: number; renewalIntervalMs?: number },
  youtubePlaylistId: string,
  work: (assertCurrent: () => Promise<void>, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const lease = await deps.leases.acquire(youtubePlaylistId);
  if (!lease) throw new PlaylistSyncError("PLAYLIST_SYNC_BUSY", "This playlist is being fetched. Please wait.", 409);
  const abort = new AbortController();
  const expiresAt = Date.now() + (deps.deadlineMs ?? SYNC_DEADLINE_MS);
  const deadline = setTimeout(() => abort.abort(new PlaylistSyncError(
    "PLAYLIST_SYNC_TIMEOUT", "Playlist sync took too long. Please retry.", 504,
  )), deps.deadlineMs ?? SYNC_DEADLINE_MS);
  deadline.unref();
  let stopped = false;
  let renewing: Promise<void> | undefined;
  const renewal = setInterval(() => {
    if (stopped || renewing || abort.signal.aborted) return;
    renewing = deps.leases.assertOwned(lease)
      .catch((error: unknown) => { abort.abort(error); })
      .finally(() => { renewing = undefined; });
  }, deps.renewalIntervalMs ?? SYNC_RENEW_INTERVAL_MS);
  renewal.unref();

  const assertCurrent = async () => {
    abort.signal.throwIfAborted();
    if (Date.now() >= expiresAt) {
      throw new PlaylistSyncError("PLAYLIST_SYNC_TIMEOUT", "Playlist sync took too long. Please retry.", 504);
    }
    await deps.leases.assertOwned(lease);
    abort.signal.throwIfAborted();
  };

  try {
    return await work(assertCurrent, abort.signal);
  } catch (error) {
    if (abort.signal.aborted) throw abort.signal.reason;
    throw error;
  } finally {
    stopped = true;
    clearInterval(renewal);
    clearTimeout(deadline);
    if (renewing) await renewing;
    try { await deps.leases.release(lease); }
    catch { console.warn("[Playlist sync] Lease release failed; expiry will clean it up."); }
  }
}
