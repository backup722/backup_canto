import { once } from "node:events";
import { observability } from "../observability/runtime.js";
import prisma from "../config/database.js";
import { environment } from "../config/environment.js";
import { startCleanupCron } from "../cron/cleanup-deleted-playlists.js";
import { redis } from "../infrastructure/redis/redis.client.js";
import { closePlaylistSyncQueue } from "../modules/videos/playlist-sync-job.controller.js";
import { closeYouTubeQuotaStore } from "../services/quota/youtube-quota.manager.js";
import { createApp } from "./app.js";
import { createHttpDrain, installShutdown, settleShutdown } from "./shutdown.js";

export async function startServer(): Promise<void> {
  await prisma.$connect();
  observability.logger.info({ event: "server.database.ready" });

  let stopping = false;
  const server = createApp(() => stopping).listen(environment.port);
  await once(server, "listening");
  const stopCleanup = startCleanupCron();
  const drain = createHttpDrain(server);
  installShutdown("api", environment.shutdownTimeoutMs, async () => {
    stopping = true;
    try {
      await settleShutdown([drain, stopCleanup]);
    } finally {
      await settleShutdown([
        closePlaylistSyncQueue,
        closeYouTubeQuotaStore,
        () => redis.disconnect(),
        () => prisma.$disconnect(),
        () => observability.shutdown(),
      ]);
    }
  });
  observability.logger.info({ event: "server.listening", port: environment.port });
}
