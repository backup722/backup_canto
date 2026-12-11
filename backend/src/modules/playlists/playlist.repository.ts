import prisma from "../../config/database.js";
import type { UserPlaylistWithPlaylist } from "./playlist.types.js";

export function findUserPlaylistByYoutubeId(input: {
  userId: string;
  youtubePlaylistId: string;
  includeDeleted?: boolean;
}): Promise<UserPlaylistWithPlaylist | null> {
  return prisma.userPlaylist.findFirst({
    where: {
      userId: input.userId,
      ...(input.includeDeleted ? {} : { isDeleted: false }),
      playlist: {
        youtubePlaylistId: input.youtubePlaylistId,
      },
    },
    include: {
      playlist: true,
    },
  });
}

export function listUserPlaylists(userId: string): Promise<UserPlaylistWithPlaylist[]> {
  return prisma.userPlaylist.findMany({
    where: {
      userId,
      isDeleted: false,
      playlistId: { not: null },
    },
    include: {
      playlist: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}

export async function countVisibleVideos(userPlaylistId: string) {
  const videos = await prisma.userPlaylistVideo.findMany({
    where: { userPlaylistId, isDeleted: false, isUnavailable: false }, include: { video: true },
  });
  return { totalVideos: videos.length, watchedVideos: videos.filter((video) => video.isCompleted).length,
    totalDuration: videos.reduce((sum, video) => sum + video.video.duration, 0) };
}

