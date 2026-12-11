import type { PrismaClient } from "@prisma/client";
import { createDurableDeliveryWorker } from "../../infrastructure/queue/durable-delivery-worker.js";
import { playlistRetryDelay } from "../../services/playlist-sync-retry.service.js";
import { syncLeaseLost } from "../../services/playlist-sync.error.js";
import type { SyncLease, SyncLeaseStore } from "../../services/sync-lock.service.js";
import type { YouTubeVideo } from "../../services/youtube.service.js";
import { createStandaloneVideoRuns } from "./standalone-video-run.repository.js";
import { attachFreshStandaloneVideo, saveStandaloneVideo } from "./video.repository.js";

export const standaloneVideoQueue = "standalone-video-v1";

export function createStandaloneVideoWorker(
  url: string,
  db: PrismaClient,
  leases: SyncLeaseStore,
  fetchVideo: (id: string) => Promise<YouTubeVideo | null>,
) {
  const runs = createStandaloneVideoRuns(db);
  return createDurableDeliveryWorker(url, standaloneVideoQueue, runs.reserveDispatch, async id => {
    const run = await runs.claim(id);
    if (!run) return "skipped";
    const { attempt, userId, youtubeVideoId } = run;
    let lease: SyncLease | null = null;
    async function complete(video?: YouTubeVideo) {
      return db.$transaction(async tx => {
        const saved = video
          ? await saveStandaloneVideo(tx, userId, video)
          : await attachFreshStandaloneVideo(tx, userId, youtubeVideoId);
        if (!saved) return false;
        if (!await createStandaloneVideoRuns(tx).finish(id, attempt, "completed")) throw syncLeaseLost();
        return true;
      });
    }

    try {
      lease = await leases.acquire(youtubeVideoId);
      if (!lease) {
        return await runs.defer(id, attempt, 2, false) ? "deferred" : "stale";
      }
      if (await complete()) return "completed";
      const video = await fetchVideo(youtubeVideoId);
      if (!video) {
        return await runs.finish(id, attempt, "failed") ? "failed" : "stale";
      }
      await leases.assertOwned(lease);
      await complete(video);
      return "completed";
    } catch (error) {
      const delay = playlistRetryDelay(error, run.retryCount);
      if (delay === null) {
        return await runs.finish(id, attempt, "failed") ? "failed" : "stale";
      }
      return await runs.defer(id, attempt, delay) ? "deferred" : "stale";
    } finally {
      if (lease) await leases.release(lease).catch(() => {});
    }
  });
}
