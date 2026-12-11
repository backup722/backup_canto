import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

type State = "queued" | "running" | "completed" | "failed";
type Claim = { userId: string; youtubeVideoId: string; attempt: number; retryCount: number };

export function createStandaloneVideoRuns(db: Pick<PrismaClient, "$queryRaw">) {
  return {
    async findOpen(userId: string, youtubeVideoId: string) {
      const [run] = await db.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "standalone_video_runs"
        WHERE "userId" = ${userId} AND "youtubeVideoId" = ${youtubeVideoId} AND "state" IN ('queued', 'running')
      `;
      return run?.id ?? null;
    },
    async admit(userId: string, youtubeVideoId: string) {
      const [run] = await db.$queryRaw<{ id: string }[]>`
        INSERT INTO "standalone_video_runs" ("id", "userId", "youtubeVideoId")
        VALUES (${randomUUID()}::uuid, ${userId}, ${youtubeVideoId})
        ON CONFLICT ("userId", "youtubeVideoId") WHERE "state" IN ('queued', 'running')
        DO UPDATE SET "youtubeVideoId" = EXCLUDED."youtubeVideoId"
        RETURNING "id"
      `;
      if (!run) throw new Error("Standalone video admission did not return a receipt");
      return run.id;
    },
    async status(id: string, userId: string) {
      const [run] = await db.$queryRaw<{ state: State; retryAtMs: bigint | null; youtubeVideoId: string }[]>`
        SELECT "state", "youtubeVideoId", CASE WHEN "state" = 'queued' AND "notBefore" > clock_timestamp()
          THEN (extract(epoch FROM "notBefore") * 1000)::bigint END AS "retryAtMs"
        FROM "standalone_video_runs" WHERE "id" = ${id}::uuid AND "userId" = ${userId}
      `;
      return run ? { state: run.state, youtubeVideoId: run.youtubeVideoId, retryAt: run.retryAtMs === null ? null : new Date(Number(run.retryAtMs)) } : null;
    },
    reserveDispatch() {
      return db.$queryRaw<{ id: string }[]>`
        WITH due AS (
          SELECT "id" FROM "standalone_video_runs"
          WHERE "state" IN ('queued', 'running') AND "dispatchAfter" <= statement_timestamp()
            AND "notBefore" <= statement_timestamp()
            AND ("claimExpiresAt" IS NULL OR "claimExpiresAt" <= statement_timestamp())
          ORDER BY "dispatchAfter", "id" LIMIT 50 FOR UPDATE SKIP LOCKED
        )
        UPDATE "standalone_video_runs" r SET "dispatchAfter" = statement_timestamp() + interval '60 seconds'
        FROM due WHERE r."id" = due."id" RETURNING r."id"
      `;
    },
    async claim(id: string) {
      const [run] = await db.$queryRaw<(Claim & { state: State })[]>`
        UPDATE "standalone_video_runs"
        SET "state" = CASE WHEN "state" = 'running' AND "interruptions" >= 2 THEN 'failed' ELSE 'running' END,
          "attempt" = "attempt" + 1, "interruptions" = "interruptions" + CASE WHEN "state" = 'running' THEN 1 ELSE 0 END,
          "claimExpiresAt" = CASE WHEN "state" <> 'running' OR "interruptions" < 2
            THEN statement_timestamp() + interval '3 minutes' END,
          "dispatchAfter" = statement_timestamp() + interval '3 minutes'
        WHERE "id" = ${id}::uuid AND "notBefore" <= statement_timestamp()
          AND ("state" = 'queued' OR ("state" = 'running' AND "claimExpiresAt" <= statement_timestamp()))
        RETURNING "userId", "youtubeVideoId", "attempt", "retryCount", "state"
      `;
      return run?.state === "running" ? run : null;
    },
    async defer(id: string, attempt: number, seconds: number, countRetry = true) {
      const [run] = await db.$queryRaw<{ id: string }[]>`
        UPDATE "standalone_video_runs" SET "state" = 'queued', "claimExpiresAt" = NULL,
          "retryCount" = "retryCount" + ${countRetry ? 1 : 0}::integer,
          "notBefore" = statement_timestamp() + make_interval(secs => ${seconds}::double precision),
          "dispatchAfter" = statement_timestamp() + make_interval(secs => ${seconds}::double precision)
        WHERE "id" = ${id}::uuid AND "attempt" = ${attempt} AND "state" = 'running'
          AND "claimExpiresAt" > clock_timestamp()
        RETURNING "id"
      `;
      return Boolean(run);
    },
    async finish(id: string, attempt: number, state: "completed" | "failed") {
      const [run] = await db.$queryRaw<{ id: string }[]>`
        UPDATE "standalone_video_runs" SET "state" = ${state}, "claimExpiresAt" = NULL
        WHERE "id" = ${id}::uuid AND "attempt" = ${attempt} AND "state" = 'running'
          AND "claimExpiresAt" > clock_timestamp()
        RETURNING "id"
      `;
      return Boolean(run);
    },
  };
}
