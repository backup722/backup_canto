import { randomUUID } from "node:crypto";
import type { Playlist, Prisma, PrismaClient } from "@prisma/client";
import type { PlaylistImportInput, PlaylistImportRepository } from "../../services/playlist-import.service.js";
import { PlaylistSyncError } from "../../services/playlist-sync.error.js";
import { attachPublished } from "../videos/playlist-sync.repository.js";

type Database = Pick<PrismaClient, "$transaction">;

async function attach(tx: Prisma.TransactionClient, input: PlaylistImportInput, playlist: Playlist) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "user_playlists"
    WHERE "userId" = ${input.userId} AND "playlistId" = ${playlist.id} FOR UPDATE
  `;
  if (rows[0]) {
    const userPlaylist = await tx.userPlaylist.findUniqueOrThrow({ where: { id: rows[0].id }, include: { playlist: true } });
    return { alreadyExists: true, userPlaylist };
  }
  const userPlaylist = await tx.userPlaylist.create({
    data: { userId: input.userId, playlistId: playlist.id, videoCount: playlist.videoCount, totalDuration: playlist.totalDuration },
    include: { playlist: true },
  });
  if (playlist.lastSyncedAt !== null) {
    await attachPublished(tx, {
      ...input, playlistId: playlist.id, userPlaylistId: userPlaylist.id, estimatedVideoCount: playlist.videoCount,
    }, playlist.lastSyncedAt);
  }
  return { alreadyExists: false, userPlaylist: await tx.userPlaylist.findUniqueOrThrow({
    where: { id: userPlaylist.id }, include: { playlist: true },
  }) };
}

export function createPlaylistImportRepository(database: Database): PlaylistImportRepository {
  async function transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await database.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
        await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
        await tx.$executeRaw`SET LOCAL statement_timeout = '15s'`;
        return work(tx);
      }, { maxWait: 5_000, timeout: 15_000 });
    } catch (error) {
      const hasCode = (value: unknown, codes: string[], depth = 0): boolean => {
        if (typeof value === "string") return codes.includes(value);
        if (!value || typeof value !== "object" || depth > 6) return false;
        const record = value as Record<string, unknown>;
        return [record.code, record.originalCode, record.sqlState, record.meta, record.cause, record.driverAdapterError]
          .some((nested) => hasCode(nested, codes, depth + 1));
      };
      if (hasCode(error, ["55P03", "40P01", "P2034"])) {
        throw new PlaylistSyncError("PLAYLIST_SYNC_BUSY", "This playlist is being updated. Please retry.", 409);
      }
      if (hasCode(error, ["57014", "P2028", "P2024"])) {
        throw new PlaylistSyncError("PLAYLIST_SYNC_TIMEOUT", "Playlist import took too long. Please retry.", 504);
      }
      throw error;
    }
  }
  async function lock(tx: Prisma.TransactionClient, youtubePlaylistId: string) {
    return (await tx.$queryRaw<Playlist[]>`
      SELECT * FROM "playlists" WHERE "youtubePlaylistId" = ${youtubePlaylistId} FOR UPDATE
    `)[0];
  }
  return {
    attachCached(input) {
      return transaction(async (tx) => {
        const playlist = await lock(tx, input.youtubePlaylistId);
        return playlist ? attach(tx, input, playlist) : null;
      });
    },
    publishAndAttach(input, details, assertCurrent) {
      return transaction(async (tx) => {
        await assertCurrent();
        await tx.$executeRaw`
          INSERT INTO "playlists" ("id", "youtubePlaylistId", "title", "thumbnail", "videoCount", "totalDuration", "syncFence", "createdAt", "updatedAt")
          VALUES (${randomUUID()}, ${input.youtubePlaylistId}, ${details.title}, ${details.thumbnail}, ${details.videoCount}, 0, 0, NOW(), NOW())
          ON CONFLICT ("youtubePlaylistId") DO NOTHING
        `;
        const playlist = await lock(tx, input.youtubePlaylistId);
        if (!playlist) throw new Error("Playlist insertion did not produce a row");
        await assertCurrent();
        const result = await attach(tx, input, playlist);
        await assertCurrent();
        return result;
      });
    },
  };
}
