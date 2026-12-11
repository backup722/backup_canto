import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

type Scope = { userId: string; userPlaylistId: string };
type Terminal = "completed" | "failed";
type State = "queued" | "running" | Terminal;
type Claim = Scope & { attempt: number; youtubePlaylistId: string | null; retryCount: number };
const maxAttempts = 3;

export function createPlaylistSyncRuns(db: Pick<PrismaClient, "$queryRaw">) {
  return {
    async admit({ userId, userPlaylistId }: Scope) {
      for (let i = 0; i < 3; i++) {
        const [inserted] = await db.$queryRaw<{ id: string }[]>`
          INSERT INTO "playlist_sync_runs" ("id", "userPlaylistId")
          SELECT ${randomUUID()}::uuid, m."id" FROM "user_playlists" m
          WHERE m."id" = ${userPlaylistId} AND m."userId" = ${userId} AND NOT m."isDeleted"
          ON CONFLICT ("userPlaylistId") WHERE "state" IN ('queued', 'running') DO NOTHING
          RETURNING "id"
        `;
        if (inserted) return inserted.id;
        const [existing] = await db.$queryRaw<{ id: string | null }[]>`
          SELECT r."id" FROM "user_playlists" m
          LEFT JOIN "playlist_sync_runs" r ON r."userPlaylistId" = m."id"
            AND r."state" IN ('queued', 'running')
          WHERE m."id" = ${userPlaylistId} AND m."userId" = ${userId} AND NOT m."isDeleted"
        `;
        if (!existing) return null;
        if (existing.id) return existing.id;
      }
      throw new Error("Playlist sync admission contention");
    },
    async status(id: string, { userId, userPlaylistId }: Scope) {
      const [run] = await db.$queryRaw<{ state: State; retryAtMs: bigint | null }[]>`
        SELECT r."state", CASE WHEN r."state" = 'queued' AND r."notBefore" > statement_timestamp()
          THEN (extract(epoch FROM r."notBefore") * 1000)::bigint END AS "retryAtMs"
        FROM "playlist_sync_runs" r JOIN "user_playlists" m ON m."id" = r."userPlaylistId"
        WHERE r."id" = ${id}::uuid AND m."id" = ${userPlaylistId}
          AND m."userId" = ${userId} AND NOT m."isDeleted"
      `;
      return run ? { state: run.state, retryAt: run.retryAtMs === null ? null : new Date(Number(run.retryAtMs)) } : null;
    },
    async reserveDispatch() {
      return db.$queryRaw<{ id: string }[]>`
        WITH due AS (
          SELECT "id" FROM "playlist_sync_runs"
          WHERE "state" IN ('queued', 'running') AND "dispatchAfter" <= statement_timestamp()
            AND "notBefore" <= statement_timestamp()
            AND ("claimExpiresAt" IS NULL OR "claimExpiresAt" <= statement_timestamp())
          ORDER BY "dispatchAfter", "id" LIMIT 50 FOR UPDATE SKIP LOCKED
        )
        UPDATE "playlist_sync_runs" r SET "dispatchAfter" = statement_timestamp() + interval '60 seconds'
        FROM due WHERE r."id" = due."id" RETURNING r."id"
      `;
    },
    async claim(id: string) {
      const [claim] = await db.$queryRaw<Claim[]>`
        WITH claimed AS (
          UPDATE "playlist_sync_runs"
          SET "state" = CASE WHEN "state" = 'running' AND "interruptions" >= ${maxAttempts - 1}
              THEN 'failed' ELSE 'running' END,
            "attempt" = "attempt" + 1,
            "interruptions" = "interruptions" + CASE WHEN "state" = 'running' THEN 1 ELSE 0 END,
            "claimExpiresAt" = CASE WHEN "state" <> 'running' OR "interruptions" < ${maxAttempts - 1}
              THEN statement_timestamp() + interval '3 minutes' END,
            "dispatchAfter" = statement_timestamp() + interval '3 minutes'
          WHERE "id" = ${id}::uuid AND "notBefore" <= statement_timestamp() AND ("state" = 'queued' OR
            ("state" = 'running' AND "claimExpiresAt" <= statement_timestamp()))
          RETURNING "id", "userPlaylistId", "attempt", "state", "retryCount"
        ), cleaned AS (
          DELETE FROM "playlist_sync_pages" p USING claimed c WHERE p."runId" = c."id" AND c."state" = 'failed'
        )
        SELECT c."userPlaylistId", c."attempt", c."retryCount", m."userId", p."youtubePlaylistId"
        FROM claimed c JOIN "user_playlists" m ON m."id" = c."userPlaylistId"
        LEFT JOIN "playlists" p ON p."id" = m."playlistId" WHERE c."state" = 'running'
      `;
      return claim ?? null;
    },
    async defer(id: string, attempt: number, seconds: number) {
      const [run] = await db.$queryRaw<{ id: string }[]>`
        UPDATE "playlist_sync_runs" SET "state" = 'queued', "claimExpiresAt" = NULL,
          "retryCount" = "retryCount" + 1,
          "notBefore" = clock_timestamp() + make_interval(secs => ${seconds}::double precision),
          "dispatchAfter" = clock_timestamp() + make_interval(secs => ${seconds}::double precision)
        WHERE "id" = ${id}::uuid AND "attempt" = ${attempt} AND "state" = 'running'
          AND "claimExpiresAt" > clock_timestamp()
        RETURNING "id"
      `;
      return !!run;
    },
    async finish(id: string, attempt: number, state: Terminal) {
      const [run] = await db.$queryRaw<{ id: string }[]>`
        WITH finished AS (
          UPDATE "playlist_sync_runs" SET "state" = ${state}, "claimExpiresAt" = NULL
          WHERE "id" = ${id}::uuid AND "attempt" = ${attempt} AND "state" = 'running'
            AND "claimExpiresAt" > clock_timestamp()
          RETURNING "id"
        ), cleaned AS (
          DELETE FROM "playlist_sync_pages" p USING finished f WHERE p."runId" = f."id"
        )
        SELECT "id" FROM finished
      `;
      return !!run;
    },
  };
}
