import type { Prisma, PrismaClient } from "@prisma/client";
import { ApplicationError } from "../../errors/application.error.js";
import type { PlaylistCheckpoint, PlaylistCheckpointStore } from "../../services/playlist-sync-checkpoint.service.js";
import { syncLeaseLost } from "../../services/playlist-sync.error.js";

export type RunAttempt = { id: string; attempt: number };
type Queries = Pick<PrismaClient, "$queryRaw">;
type Db = Pick<PrismaClient, "$queryRaw" | "$transaction">;

async function own(db: Queries, { id, attempt }: RunAttempt) {
  const [row] = await db.$queryRaw<{ scanStartedAt: Date | null; restartCount: number; expired: boolean }[]>`
    WITH locked AS MATERIALIZED (
      SELECT "scanStartedAt", "restartCount", "claimExpiresAt" FROM "playlist_sync_runs"
      WHERE "id" = ${id}::uuid AND "attempt" = ${attempt} AND "state" = 'running'
      FOR UPDATE
    )
    SELECT "scanStartedAt", "restartCount", "scanStartedAt" <= clock_timestamp() - interval '48 hours' AS "expired"
    FROM locked WHERE "claimExpiresAt" > clock_timestamp()
  `;
  if (!row) throw syncLeaseLost();
  return row;
}

async function reset(tx: Prisma.TransactionClient, run: RunAttempt, restartCount: number) {
  if (restartCount >= 1) throw new ApplicationError("Playlist changed while syncing. Please try a new sync.", 422, true);
  await tx.$executeRaw`DELETE FROM "playlist_sync_pages" WHERE "runId" = ${run.id}::uuid`;
  await tx.$executeRaw`
    UPDATE "playlist_sync_runs" SET "scanStartedAt" = clock_timestamp(), "restartCount" = "restartCount" + 1
    WHERE "id" = ${run.id}::uuid
  `;
}

export async function prepareCheckpoint(tx: Prisma.TransactionClient, run: RunAttempt, lastPublishedAt: Date | null) {
  const row = await own(tx, run);
  if (!row.scanStartedAt) {
    await tx.$executeRaw`
      UPDATE "playlist_sync_runs" SET "scanStartedAt" = clock_timestamp() WHERE "id" = ${run.id}::uuid
    `;
  } else if (row.expired || (lastPublishedAt && lastPublishedAt >= row.scanStartedAt)) {
    await reset(tx, run, row.restartCount);
  }
}

export function createPlaylistCheckpointStore(db: Db, run: RunAttempt): PlaylistCheckpointStore {
  return {
    read: () => db.$queryRaw<PlaylistCheckpoint[]>`
      SELECT "index", "items", "nextToken", "videos" FROM "playlist_sync_pages"
      WHERE "runId" = ${run.id}::uuid ORDER BY "index"
    `,
    async page(index, items, nextToken) {
      await db.$transaction(async tx => {
        await own(tx, run);
        await tx.$executeRaw`
          INSERT INTO "playlist_sync_pages" ("runId", "index", "items", "nextToken")
          VALUES (${run.id}::uuid, ${index}, ${JSON.stringify(items)}::jsonb, ${nextToken})
        `;
      });
    },
    async details(index, videos) {
      await db.$transaction(async tx => {
        await own(tx, run);
        const count = await tx.$executeRaw`
          UPDATE "playlist_sync_pages" SET "videos" = ${JSON.stringify(videos)}::jsonb
          WHERE "runId" = ${run.id}::uuid AND "index" = ${index} AND "videos" IS NULL
        `;
        if (count !== 1) throw new Error("Missing or completed playlist detail checkpoint");
      });
    },
    restart: () => db.$transaction(async tx => reset(tx, run, (await own(tx, run)).restartCount)),
  };
}
