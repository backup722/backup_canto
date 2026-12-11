import { createDurableDeliveryWorker } from "./durable-delivery-worker.js";
import type { createPlaylistSyncRuns } from "../../modules/videos/playlist-sync-run.repository.js";
import { playlistRetryDelay } from "../../services/playlist-sync-retry.service.js";
import type { RunAttempt } from "../../modules/videos/playlist-sync-checkpoint.repository.js";
import type { PlaylistSyncJob } from "./playlist-sync-queue.js";

export const playlistSyncRunQueue = "playlist-sync-v2";

export function createPlaylistSyncRunWorker(
  url: string,
  runs: ReturnType<typeof createPlaylistSyncRuns>,
  sync: (input: PlaylistSyncJob, run: RunAttempt) => Promise<unknown>,
) {
  return createDurableDeliveryWorker(url, playlistSyncRunQueue, runs.reserveDispatch, async id => {
    try {
      const claim = await runs.claim(id);
      if (!claim) return "skipped";
      const { attempt, youtubePlaylistId, retryCount, ...scope } = claim;
      if (!youtubePlaylistId) {
        return await runs.finish(id, attempt, "failed") ? "failed" : "stale";
      }
      try {
        await sync({ ...scope, youtubePlaylistId }, { id, attempt });
        return "completed";
      } catch (error) {
        const seconds = playlistRetryDelay(error, retryCount);
        if (seconds === null) {
          return await runs.finish(id, attempt, "failed") ? "failed" : "stale";
        }
        return await runs.defer(id, attempt, seconds) ? "deferred" : "stale";
      }
    } catch {
      throw new Error("Playlist sync delivery failed");
    }
  });
}
