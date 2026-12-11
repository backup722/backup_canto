import type { Request, RequestHandler } from "express";
import prisma from "../../config/database.js";
import { createPlaylistSyncRuns } from "./playlist-sync-run.repository.js";
import { environment } from "../../config/environment.js";
import { ApplicationError } from "../../errors/application.error.js";
import { createPlaylistSyncQueue, type PlaylistSyncJob } from "../../infrastructure/queue/playlist-sync-queue.js";
import { PlaylistSyncError } from "../../services/playlist-sync.error.js";
import { getRequiredParam } from "../../utils/request-params.js";
import { parsePlaylistId } from "../../utils/youtube-input.js";

const runs = createPlaylistSyncRuns(prisma);
let queue: ReturnType<typeof createPlaylistSyncQueue> | undefined;

export async function closePlaylistSyncQueue(): Promise<void> {
  await queue?.close();
}

async function withQueue<T>(run: (queue: ReturnType<typeof createPlaylistSyncQueue>) => Promise<T>) {
  try {
    if (queue?.initializationFailed) {
      void queue.close().catch(() => {});
      queue = undefined;
    }
    return await run(queue ??= createPlaylistSyncQueue(environment.redisUrl!));
  } catch {
    throw new PlaylistSyncError("PLAYLIST_SYNC_UNAVAILABLE", "Playlist sync queue is unavailable. Please retry.", 503);
  }
}

function requestScope(request: Request): PlaylistSyncJob {
  if (!request.userId) throw new ApplicationError("No User Found, Please Login", 401, true);
  if (!request.userPlaylistId) throw new ApplicationError("Playlist not found for this user", 404, true);
  return {
    userId: request.userId,
    userPlaylistId: request.userPlaylistId,
    youtubePlaylistId: getRequiredParam(request, "playlistId"),
  };
}

export const validateSyncJobPlaylist: RequestHandler = (request, _response, next) => {
  const playlistId = getRequiredParam(request, "playlistId");
  if (parsePlaylistId(playlistId) !== playlistId) throw new ApplicationError("Invalid playlist ID", 400, true);
  next();
};

export const enqueuePlaylistSync: RequestHandler = async (request, response) => {
  const input = requestScope(request);
  if (!environment.playlistSyncAdmissionEnabled) {
    throw new PlaylistSyncError("PLAYLIST_SYNC_UNAVAILABLE", "New playlist syncs are paused. Your saved playlists are still available.", 503);
  }
  if (request.body?.durable === true && !environment.playlistSyncRunsEnabled) {
    throw new PlaylistSyncError("PLAYLIST_SYNC_UNAVAILABLE", "Background playlist sync is unavailable. Please retry.", 503);
  }
  const jobId = environment.playlistSyncRunsEnabled
    ? await runs.admit(input)
    : await withQueue((queue) => queue.enqueue(input));
  if (!jobId) throw new ApplicationError("Playlist not found for this user", 404, true);
  response.setHeader("Cache-Control", "no-store");
  response.locals.receiptId = jobId;
  response.location(`${request.baseUrl}/playlist/${input.youtubePlaylistId}/sync-jobs/${jobId}`)
    .status(202).json({ success: true, error: false, data: { jobId } });
};

export const getPlaylistSyncJob: RequestHandler = async (request, response) => {
  const jobId = getRequiredParam(request, "jobId");
  const input = requestScope(request);
  response.setHeader("Cache-Control", "no-store");
  const job = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(jobId)
    ? (environment.playlistSyncRunsEnabled ? await runs.status(jobId, input) : await withQueue(async (queue) => {
        const state = await queue.status(jobId, input);
        return state && { state, retryAt: null };
      }))
    : null;
  if (!job) throw new ApplicationError("Playlist sync job not found", 404, true);
  response.locals.receiptId = jobId;
  response.json({ success: true, error: false, data: { jobId, state: job.state, ...(job.retryAt && { retryAt: job.retryAt }) } });
};
