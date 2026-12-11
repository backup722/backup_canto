import { writeVideoMetadata } from "./video-metadata.repository.js";
import type { Prisma, PrismaClient } from "@prisma/client";
import { ApplicationError } from "../../errors/application.error.js";
import { isFresh, type PlaylistSyncRepository, type SyncTarget } from "../../services/global-playlist-sync.service.js";
import { PlaylistSyncError, syncLeaseLost } from "../../services/playlist-sync.error.js";
import type { YouTubePlaylistVideo } from "../../services/youtube.service.js";

const transactionOptions = { maxWait: 5_000, timeout: 15_000 };
type Database = Pick<PrismaClient, "$transaction">;
type LockedPlaylist = { id: string; syncFence: bigint; lastSyncedAt: Date | null; checkedAt: Date };

async function lockPlaylist(tx: Prisma.TransactionClient, target: SyncTarget): Promise<LockedPlaylist> {
  await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
  await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
  await tx.$executeRaw`SET LOCAL statement_timeout = '15s'`;
  const rows = await tx.$queryRaw<LockedPlaylist[]>`
    SELECT "id", "syncFence", "lastSyncedAt", clock_timestamp() AS "checkedAt" FROM "playlists"
    WHERE "id" = ${target.playlistId} FOR UPDATE
  `;
  const playlist = rows[0];
  if (!playlist) throw new ApplicationError("Playlist not found", 404, true);
  const authorized = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "user_playlists"
    WHERE "id" = ${target.userPlaylistId} AND "userId" = ${target.userId}
      AND "playlistId" = ${target.playlistId} AND "isDeleted" = false
    FOR UPDATE
  `;
  if (!authorized.length) throw new ApplicationError("Playlist not found for the user", 404, true);
  return playlist;
}

export async function attachPublished(tx: Prisma.TransactionClient, target: SyncTarget, lastSyncedAt: Date) {
  const membership = await tx.playlistVideo.findMany({ where: { playlistId: target.playlistId } });
  if (membership.length) {
    await tx.userPlaylistVideo.createMany({
      data: membership.map((video) => ({
        userPlaylistId: target.userPlaylistId, videoId: video.videoId, orderIndex: video.orderIndex,
      })),
      skipDuplicates: true,
    });
  }
  await tx.$executeRaw`
    UPDATE "user_playlist_videos" AS uv
    SET "isUnavailable" = true, "updatedAt" = NOW()
    WHERE uv."userPlaylistId" = ${target.userPlaylistId}
      AND NOT EXISTS (
        SELECT 1 FROM "playlist_videos" pv
        WHERE pv."playlistId" = ${target.playlistId} AND pv."videoId" = uv."videoId"
      )
  `;
  await tx.$executeRaw`
    UPDATE "user_playlist_videos" AS uv
    SET "isUnavailable" = false, "orderIndex" = pv."orderIndex", "updatedAt" = NOW()
    FROM "playlist_videos" pv
    WHERE uv."userPlaylistId" = ${target.userPlaylistId}
      AND pv."playlistId" = ${target.playlistId} AND pv."videoId" = uv."videoId"
  `;
  const videos = await tx.userPlaylistVideo.findMany({
    where: { userPlaylistId: target.userPlaylistId, isUnavailable: false },
    include: { video: true, note: { select: { content: true, revision: true, formatVersion: true, wordCount: true } } },
    orderBy: { orderIndex: "asc" },
  });
  const active = videos.filter((video) => !video.isDeleted);
  await tx.userPlaylist.update({
    where: { id: target.userPlaylistId },
    data: {
      videoCount: active.length,
      watchedCount: active.filter((video) => video.isCompleted).length,
      totalDuration: active.reduce((sum, video) => sum + video.video.duration, 0),
    },
  });
  return { videos, lastSyncedAt };
}

function uniqueVideos(videos: YouTubePlaylistVideo[]): YouTubePlaylistVideo[] {
  return [...new Map([...videos].sort((a, b) => b.orderIndex - a.orderIndex)
    .map((video) => [video.youtubeVideoId, video])).values()];
}

export function createPlaylistSyncRepository(database: Database, checkpoint?: {
  prepare(tx: Prisma.TransactionClient, lastPublishedAt: Date | null): Promise<void>;
  complete(tx: Prisma.TransactionClient): Promise<void>;
}): PlaylistSyncRepository {
  async function transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await database.$transaction(work, transactionOptions);
    } catch (error) {
      const hasCode = (value: unknown, codes: string[], depth = 0): boolean => {
        if (typeof value === "string") return codes.includes(value);
        if (!value || typeof value !== "object" || depth > 6) return false;
        const record = value as Record<string, unknown>;
        return [record.code, record.originalCode, record.sqlState, record.meta,
          record.cause, record.driverAdapterError].some((nested) => hasCode(nested, codes, depth + 1));
      };
      if (hasCode(error, ["55P03", "40P01", "P2034"])) {
        throw new PlaylistSyncError("PLAYLIST_SYNC_BUSY", "This playlist is being updated. Please retry.", 409);
      }
      if (hasCode(error, ["57014", "P2028", "P2024"])) {
        throw new PlaylistSyncError("PLAYLIST_SYNC_TIMEOUT", "Playlist sync took too long. Please retry.", 504);
      }
      throw error;
    }
  }
  return {
    async authorize(input) {
      const userPlaylist = await transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL statement_timeout = '15s'`;
        return tx.userPlaylist.findFirst({
          where: { userId: input.userId, isDeleted: false, playlist: { youtubePlaylistId: input.youtubePlaylistId } },
          include: { playlist: true },
        });
      });
      if (!userPlaylist?.playlist) return null;
      return {
        ...input, userPlaylistId: userPlaylist.id, playlistId: userPlaylist.playlist.id,
        estimatedVideoCount: userPlaylist.playlist.videoCount,
      };
    },
    attachFresh(target) {
      return transaction(async (tx) => {
        const playlist = await lockPlaylist(tx, target);
        if (!isFresh(playlist.lastSyncedAt, playlist.checkedAt.getTime())) return null;
        const result = await attachPublished(tx, target, playlist.lastSyncedAt!);
        await checkpoint?.complete(tx);
        return result;
      });
    },
    begin(target, assertCurrent) {
      return transaction(async (tx) => {
        const playlist = await lockPlaylist(tx, target);
        await assertCurrent();
        if (isFresh(playlist.lastSyncedAt, playlist.checkedAt.getTime())) {
          const cached = await attachPublished(tx, target, playlist.lastSyncedAt!);
          await checkpoint?.complete(tx);
          return { cached };
        }
        await checkpoint?.prepare(tx, playlist.lastSyncedAt);
        const updated = await tx.playlist.update({
          where: { id: target.playlistId }, data: { syncFence: { increment: 1 } }, select: { syncFence: true },
        });
        return { fence: updated.syncFence };
      });
    },
    publish(target, fence, sourceVideos, assertCurrent) {
      return transaction(async (tx) => {
        const playlist = await lockPlaylist(tx, target);
        if (playlist.syncFence !== fence) throw syncLeaseLost();
        await assertCurrent();
        const videos = uniqueVideos(sourceVideos);
        if (videos.length) await writeVideoMetadata(tx, videos);
        const globalVideos = videos.length ? await tx.video.findMany({
          where: { youtubeVideoId: { in: videos.map((video) => video.youtubeVideoId) } },
          select: { id: true, youtubeVideoId: true, duration: true },
        }) : [];
        const ids = new Map(globalVideos.map((video) => [video.youtubeVideoId, video.id]));
        await tx.playlistVideo.deleteMany({ where: { playlistId: target.playlistId } });
        if (videos.length) {
          await tx.playlistVideo.createMany({
            data: videos.map((video) => ({
              playlistId: target.playlistId, videoId: ids.get(video.youtubeVideoId)!, orderIndex: video.orderIndex,
            })),
          });
        }
        const duration = globalVideos.reduce((sum, video) => sum + video.duration, 0);
        const published = await tx.$queryRaw<{ lastSyncedAt: Date }[]>`
          UPDATE "playlists"
          SET "videoCount" = ${videos.length}, "totalDuration" = ${duration},
            "lastSyncedAt" = clock_timestamp(), "updatedAt" = clock_timestamp()
          WHERE "id" = ${target.playlistId} AND "syncFence" = ${fence}
          RETURNING "lastSyncedAt"
        `;
        if (!published[0]) throw syncLeaseLost();
        const result = await attachPublished(tx, target, published[0].lastSyncedAt);
        await assertCurrent();
        await checkpoint?.complete(tx);
        return result;
      });
    },
  };
}
