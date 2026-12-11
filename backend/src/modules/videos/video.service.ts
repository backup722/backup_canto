import { createStandaloneVideoRuns } from "./standalone-video-run.repository.js";
import { parseVideoId } from "../../utils/youtube-input.js";
import { ApplicationError } from "../../errors/application.error.js";
import prisma from "../../config/database.js";
import { redis } from "../../infrastructure/redis/redis.client.js";
import { createSyncLeaseStore } from "../../services/sync-lock.service.js";
import { createGlobalPlaylistSync, SYNC_FRESHNESS_MS } from "../../services/global-playlist-sync.service.js";
import { createPlaylistSyncRepository } from "./playlist-sync.repository.js";
import { fetchAllPlaylistVideos, fetchPlaylistPage, fetchPlaylistPageDetails, fetchVideo } from "../../services/youtube.service.js";
import { createPlaylistCheckpointStore, prepareCheckpoint, type RunAttempt } from "./playlist-sync-checkpoint.repository.js";
import { createPlaylistSyncRuns } from "./playlist-sync-run.repository.js";
import { fetchCheckpointedPlaylist } from "../../services/playlist-sync-checkpoint.service.js";
import { syncLeaseLost } from "../../services/playlist-sync.error.js";
import type { PlaylistSyncJob } from "../../infrastructure/queue/playlist-sync-queue.js";
import { toStandaloneVideoResponse, toVideoResponse } from "./video.mapper.js";
import * as repository from "./video.repository.js";
import type { VideoResponse } from "./video.types.js";

export async function admitStandaloneVideo(userId: string, videoUrl: string) {
  const id = parseVideoId(videoUrl);
  if (!id) throw new ApplicationError("Invalid YouTube video URL", 400, true);
  const runs = createStandaloneVideoRuns(prisma);
  const existing = await runs.findOpen(userId, id);
  if (existing) return { receiptId: existing };
  const fresh = await prisma.$transaction(tx => repository.attachFreshStandaloneVideo(tx, userId, id));
  if (fresh) return { video: toStandaloneVideoResponse(fresh) };
  return { receiptId: await runs.admit(userId, id) };
}

export async function getStandaloneVideoReceipt(userId: string, id: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) return null;
  return createStandaloneVideoRuns(prisma).status(id, userId);
}

export async function addStandaloneVideo(input: { userId: string; videoUrl: string }): Promise<VideoResponse> {
  const youtubeVideoId = parseVideoId(input.videoUrl);
  if (!youtubeVideoId) throw new ApplicationError("Invalid YouTube video URL", 400, true);
  const fresh = await prisma.$transaction(tx => repository.attachFreshStandaloneVideo(tx, input.userId, youtubeVideoId));
  if (fresh) return toStandaloneVideoResponse(fresh);
  const video = await fetchVideo(youtubeVideoId);

  if (!video) {
    throw new ApplicationError("Video not found", 404, true);
  }

  const userVideo = await repository.upsertStandaloneVideo(input.userId, video);
  return toStandaloneVideoResponse(userVideo);
}

export async function listStandaloneVideos(userId: string): Promise<VideoResponse[]> {
  const videos = await repository.listStandaloneVideos(userId);
  return videos.map(toStandaloneVideoResponse);
}

export async function toggleStandaloneVideoCompleted(input: {
  userId: string;
  youtubeVideoId: string;
  isCompleted?: boolean;
}): Promise<boolean> {
  const state = await repository.updateStandaloneVideoCompleted(input.userId, input.youtubeVideoId, input.isCompleted);
  if (state === undefined) throw new ApplicationError("Video not found", 404, true);
  return state;
}

export const syncGlobalPlaylist = createGlobalPlaylistSync({
  repository: createPlaylistSyncRepository(prisma),
  leases: createSyncLeaseStore(redis),
  fetchVideos: fetchAllPlaylistVideos,
});

export function syncCheckpointedPlaylist(input: PlaylistSyncJob, run: RunAttempt) {
  return createGlobalPlaylistSync({
    leases: createSyncLeaseStore(redis),
    repository: createPlaylistSyncRepository(prisma, {
      prepare: (tx, publishedAt) => prepareCheckpoint(tx, run, publishedAt),
      async complete(tx) {
        if (!await createPlaylistSyncRuns(tx).finish(run.id, run.attempt, "completed")) throw syncLeaseLost();
      },
    }),
    fetchVideos: fetchCheckpointedPlaylist({
      store: createPlaylistCheckpointStore(prisma, run),
      list: fetchPlaylistPage,
      details: fetchPlaylistPageDetails,
    }),
  })(input);
}

export async function syncPlaylistVideos(input: {
  userId: string;
  youtubePlaylistId: string;
}) {
  const result = await syncGlobalPlaylist(input);
  return {
    videosList: result.videos.map(toVideoResponse),
    sync: {
      status: result.status,
      lastSyncedAt: result.lastSyncedAt.toISOString(),
      nextSyncAt: new Date(result.lastSyncedAt.getTime() + SYNC_FRESHNESS_MS).toISOString(),
    },
  };
}

export async function listPlaylistVideos(userPlaylistId: string): Promise<VideoResponse[]> {
  const videos = await repository.listVisiblePlaylistVideos(userPlaylistId);
  return videos.map(toVideoResponse);
}

export async function toggleVideoCompleted(input: {
  userId: string;
  youtubePlaylistId: string;
  youtubeVideoId: string;
  isCompleted?: boolean;
}): Promise<boolean> {
  if (typeof input.isCompleted === "boolean") {
    const result = await repository.setVideoCompleted({ ...input, isCompleted: input.isCompleted });
    if (result.count === 0) {
      throw new ApplicationError("Video not found or does not belong to the user", 404, true);
    }
    return input.isCompleted;
  }

  const video = await repository.findUserPlaylistVideo(input);

  if (!video) {
    throw new ApplicationError("Video not found or does not belong to the user", 404, true);
  }

  await repository.setVideoCompleted({
    ...input,
    isCompleted: !video.isCompleted,
  });
  return !video.isCompleted;
}

export async function setVideoExcluded(input: {
  userId: string; youtubePlaylistId: string; youtubeVideoId: string; isExcluded: boolean;
}): Promise<boolean> {
  const result = await repository.setVideoExcluded(input);
  if (!result.count) throw new ApplicationError("Video not found for this user and playlist", 404, true);
  return input.isExcluded;
}
