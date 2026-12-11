import prisma from "../../config/database.js";
import { redis } from "../../infrastructure/redis/redis.client.js";
import { createSyncLeaseStore } from "../../services/sync-lock.service.js";
import { createPlaylistImport } from "../../services/playlist-import.service.js";
import { createPlaylistImportRepository } from "./playlist-import.repository.js";
import { createPlaylistRecoveryRepository } from "./playlist-recovery.repository.js";
import { ApplicationError } from "../../errors/application.error.js";
import { fetchPlaylistDetails } from "../../services/youtube.service.js";
import { getPlaylistId } from "../../utils/get-playlist-id.js";
import { toPlaylistDetails, toPlaylistSummary } from "./playlist.mapper.js";
import * as repository from "./playlist.repository.js";
import type { PlaylistDetails, PlaylistSummary } from "./playlist.types.js";

export const { deletePlaylist, undoDeletePlaylist } = createPlaylistRecoveryRepository(prisma);

const importPlaylist = createPlaylistImport({
  repository: createPlaylistImportRepository(prisma),
  leases: createSyncLeaseStore(redis),
  fetchDetails: fetchPlaylistDetails,
});

export async function addPlaylistForUser(input: { userId: string; playlistUrl: string }) {
  const result = await importPlaylist({ userId: input.userId, youtubePlaylistId: getPlaylistId(input.playlistUrl) });
  return { alreadyExists: result.alreadyExists, data: toPlaylistSummary(result.userPlaylist) };
}

export async function listPlaylistsForUser(userId: string): Promise<PlaylistSummary[]> {
  const playlists = await repository.listUserPlaylists(userId);
  return playlists.map(toPlaylistSummary);
}

export async function getSinglePlaylist(input: {
  userId: string;
  youtubePlaylistId: string;
}): Promise<PlaylistDetails> {
  const playlist = await repository.findUserPlaylistByYoutubeId({
    userId: input.userId,
    youtubePlaylistId: input.youtubePlaylistId,
  });

  if (!playlist) {
    throw new ApplicationError("Playlist not found", 404, true);
  }

  const { totalVideos, watchedVideos, totalDuration } = await repository.countVisibleVideos(playlist.id);

  playlist.videoCount = totalVideos;
  playlist.watchedCount = watchedVideos;
  playlist.totalDuration = totalDuration;

  return toPlaylistDetails(playlist);
}

