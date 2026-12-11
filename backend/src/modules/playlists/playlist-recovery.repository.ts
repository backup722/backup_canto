import type { Prisma, PrismaClient } from "@prisma/client";
import { ApplicationError } from "../../errors/application.error.js";

type PlaylistInput = { userId: string; youtubePlaylistId: string };
type LockedPlaylist = { id: string; isDeleted: boolean; deletedAt: Date | null };

export function createPlaylistRecoveryRepository(database: Pick<PrismaClient, "$transaction">) {
  function withLockedPlaylist<T>(input: PlaylistInput, work: (tx: Prisma.TransactionClient, playlist: LockedPlaylist) => Promise<T>) {
    return database.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
      await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
      await tx.$executeRaw`SET LOCAL statement_timeout = '15s'`;
      const [playlist] = await tx.$queryRaw<LockedPlaylist[]>`
        SELECT up."id", up."isDeleted", up."deletedAt" FROM "user_playlists" up
        JOIN "playlists" p ON p."id" = up."playlistId"
        WHERE up."userId" = ${input.userId} AND p."youtubePlaylistId" = ${input.youtubePlaylistId}
        FOR UPDATE OF up
      `;
      if (!playlist) throw new ApplicationError("Playlist not found for this user", 404, true);
      return work(tx, playlist);
    }, { maxWait: 5_000, timeout: 15_000 });
  }

  return {
    deletePlaylist(input: PlaylistInput): Promise<void> {
      return withLockedPlaylist(input, async (tx, playlist) => {
        if (playlist.isDeleted) return;
        await tx.$executeRaw`
          UPDATE "user_playlists"
          SET "isDeleted" = true, "deletedAt" = date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC'),
            "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
          WHERE "id" = ${playlist.id} AND "isDeleted" = false
        `;
      });
    },
    undoDeletePlaylist(input: PlaylistInput): Promise<void> {
      return withLockedPlaylist(input, async (tx, playlist) => {
        if (!playlist.isDeleted || !playlist.deletedAt) {
          throw new ApplicationError("Couldnt Find the User or UserPlaylist", 404, true);
        }
        const count = await tx.$executeRaw`
          UPDATE "user_playlists"
          SET "isDeleted" = false, "deletedAt" = null, "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
          WHERE "id" = ${playlist.id} AND "isDeleted" = true AND "deletedAt" = ${playlist.deletedAt}
            AND "deletedAt" >= date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '30 seconds'
        `;
        if (!count) throw new ApplicationError("Undo Time Expired (30s window)", 410, true);
      });
    },
  };
}
