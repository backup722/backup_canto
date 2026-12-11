import { observability } from "../observability/runtime.js";
import cron from "node-cron";
import prisma from "../config/database.js";
import { deleteExpiredClipReceipts } from "../modules/clips/clip.repository.js";

const ttlDays = 10;
const ttlMs = ttlDays * 24 * 60 * 60 * 1000;

async function cleanupDeletedPlaylists(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - ttlMs);

    const deletedPlaylists = await prisma.userPlaylist.deleteMany({
      where: {
        isDeleted: true,
        deletedAt: { lt: cutoff },
      },
    });

    if (deletedPlaylists.count > 0) {
      observability.logger.info({ event: "playlist.cleanup", count: deletedPlaylists.count, ttlDays });
    }
  } catch {
    observability.logger.error({ event: "playlist.cleanup.failed" });
  }
}

async function runCleanup(): Promise<void> {
  await cleanupDeletedPlaylists();
  try {
    const { count } = await deleteExpiredClipReceipts(prisma);
    if (count > 0) observability.logger.info({ event: "clips.receipt_cleanup", count });
  } catch {
    observability.logger.error({ event: "clips.receipt_cleanup.failed" });
  }
}

export function startCleanupCron() {
  let running: Promise<void> | undefined;
  const task = cron.schedule("0 * * * *", () => running = runCleanup(), { noOverlap: true });
  observability.logger.info({ event: "playlist.cleanup.scheduled", ttlDays });
  return async () => {
    await task.stop();
    await running;
  };
}
