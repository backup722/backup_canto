import { createStandaloneVideoWorker } from "./modules/videos/standalone-video-worker.js";
import { createSyncLeaseStore } from "./services/sync-lock.service.js";
import { fetchVideo } from "./services/youtube.service.js";
import { observability } from "./observability/runtime.js";
import { environment } from "./config/environment.js";
import { installShutdown, settleShutdown } from "./app/shutdown.js";
import { closeYouTubeQuotaStore } from "./services/quota/youtube-quota.manager.js";
import { createPlaylistSyncRunWorker } from "./infrastructure/queue/playlist-sync-run-worker.js";
import { createPlaylistSyncRuns } from "./modules/videos/playlist-sync-run.repository.js";
import { createPlaylistSyncWorker } from "./infrastructure/queue/playlist-sync-queue.js";

if ((!environment.playlistSyncQueueEnabled && !environment.standaloneVideoWorkerEnabled) || !environment.redisUrl || !environment.youtubeApiKey || !environment.databaseUrl) {
  throw new Error("The worker requires an enabled queue, REDIS_URL, DATABASE_URL and YOUTUBE_API_KEY");
}

const [{ default: prisma }, { redis }, { syncGlobalPlaylist, syncCheckpointedPlaylist }] = await Promise.all([
  import("./config/database.js"),
  import("./infrastructure/redis/redis.client.js"),
  import("./modules/videos/video.service.js"),
]);
const workers: { close(): Promise<void> }[] = [];
if (environment.playlistSyncQueueEnabled) workers.push(environment.playlistSyncRunsEnabled
  ? createPlaylistSyncRunWorker(environment.redisUrl, createPlaylistSyncRuns(prisma), syncCheckpointedPlaylist)
  : createPlaylistSyncWorker(environment.redisUrl, syncGlobalPlaylist));
if (environment.standaloneVideoWorkerEnabled) {
  workers.push(createStandaloneVideoWorker(environment.redisUrl, prisma, createSyncLeaseStore(redis, "video"), fetchVideo));
}

installShutdown("worker", environment.shutdownTimeoutMs, async () => {
  try {
    await settleShutdown(workers.map(worker => () => worker.close()));
  } finally {
    await settleShutdown([
      closeYouTubeQuotaStore,
      () => redis.disconnect(),
      () => prisma.$disconnect(),
      () => observability.shutdown(),
    ]);
  }
});
