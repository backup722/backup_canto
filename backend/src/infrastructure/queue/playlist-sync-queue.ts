import { randomUUID } from "node:crypto";
import { Queue, Worker } from "bullmq";

const queueName = "playlist-sync-v1";
const jobName = "sync";

export interface PlaylistSyncJob {
  userId: string;
  userPlaylistId: string;
  youtubePlaylistId: string;
}

export function createPlaylistSyncQueue(url: string) {
  const queue = new Queue<PlaylistSyncJob, null, typeof jobName>(queueName, {
    connection: { url, enableOfflineQueue: false, maxRetriesPerRequest: 0, commandTimeout: 3_000 },
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: { age: 86_400, count: 1_000 },
      removeOnFail: { age: 86_400, count: 1_000 },
    },
  });
  queue.on("error", () => console.error("[Playlist sync queue] Redis error"));
  const initialized = queue.waitUntilReady();
  let initializationFailed = false;
  void initialized.catch(() => { initializationFailed = true; });
  async function ready() {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        initialized,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Playlist sync queue connection timed out")), 3_000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async enqueue(input: PlaylistSyncJob): Promise<string> {
      await ready();
      const job = await queue.add(jobName, input, {
        jobId: randomUUID(),
        deduplication: { id: input.userPlaylistId },
      });
      if (!job.id) throw new Error("Playlist sync job ID missing");
      return job.id;
    },
    async status(id: string, requester: PlaylistSyncJob) {
      await ready();
      const job = await queue.getJob(id);
      if (!job || job.name !== jobName || job.data.userId !== requester.userId ||
        job.data.userPlaylistId !== requester.userPlaylistId ||
        job.data.youtubePlaylistId !== requester.youtubePlaylistId) return null;
      const state = await job.getState();
      if (state === "unknown") return null;
      if (state === "completed" || state === "failed") return state;
      return state === "active" ? "running" : "queued";
    },
    get initializationFailed() { return initializationFailed; },
    close: () => queue.close(),
  };
}

export function createPlaylistSyncWorker(url: string, sync: (input: PlaylistSyncJob) => Promise<unknown>) {
  const worker = new Worker<PlaylistSyncJob, null, typeof jobName>(queueName, async (job) => {
    if (job.name !== jobName || !job.data?.userId || !job.data.userPlaylistId || !job.data.youtubePlaylistId) {
      throw new Error("Invalid playlist sync job");
    }
    try {
      await sync(job.data);
    } catch {
      throw new Error("Playlist sync failed");
    }
    return null;
  }, { connection: { url, maxRetriesPerRequest: null }, concurrency: 1 });
  worker.on("error", () => console.error("[Playlist sync worker] Redis error"));
  worker.on("failed", (job) => console.error("[Playlist sync worker] Job failed:", job?.id ?? "unknown"));
  return worker;
}
