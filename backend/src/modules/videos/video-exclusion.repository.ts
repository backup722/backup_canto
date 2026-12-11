import type { PrismaClient } from "@prisma/client";
export function createVideoMembershipRepository(prisma: Pick<PrismaClient, "$transaction">) {
return function setMembershipState(input: {
  userId: string; youtubePlaylistId: string; youtubeVideoId: string;
} & ({ isExcluded: boolean; isCompleted?: never } | { isCompleted: boolean; isExcluded?: never })) {
  return prisma.$transaction(async (tx) => {
    const playlist = await tx.userPlaylist.findFirst({
      where: { userId: input.userId, isDeleted: false, playlist: { youtubePlaylistId: input.youtubePlaylistId } },
    });
    if (!playlist?.playlistId) return { count: 0 };
    await tx.$queryRaw`SELECT "id" FROM "playlists" WHERE "id" = ${playlist.playlistId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "user_playlists" WHERE "id" = ${playlist.id} FOR UPDATE`;
    const result = await tx.userPlaylistVideo.updateMany({
      where: { userPlaylistId: playlist.id, isUnavailable: false,
        playlist: { userId: input.userId, isDeleted: false }, video: { youtubeVideoId: input.youtubeVideoId } },
      data: input.isExcluded !== undefined
        ? { isDeleted: input.isExcluded, deletedAt: input.isExcluded ? new Date() : null }
        : { isCompleted: input.isCompleted },
    });
    if (!result.count) return result;
    const active = await tx.userPlaylistVideo.findMany({
      where: { userPlaylistId: playlist.id, isDeleted: false, isUnavailable: false }, include: { video: true },
    });
    await tx.userPlaylist.update({ where: { id: playlist.id }, data: {
      videoCount: active.length, watchedCount: active.filter((video) => video.isCompleted).length,
      totalDuration: active.reduce((sum, video) => sum + video.video.duration, 0),
    } });
    return result;
  });
}
}

export const createVideoExclusionRepository = createVideoMembershipRepository;
