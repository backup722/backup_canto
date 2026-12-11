CREATE TABLE "standalone_video_runs" (
  "id" UUID PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "youtubeVideoId" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'queued',
  "attempt" INTEGER NOT NULL DEFAULT 0,
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  "interruptions" INTEGER NOT NULL DEFAULT 0,
  "notBefore" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dispatchAfter" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimExpiresAt" TIMESTAMPTZ(6),
  CONSTRAINT "standalone_video_runs_state_check" CHECK ("state" IN ('queued', 'running', 'completed', 'failed')),
  CONSTRAINT "standalone_video_runs_claim_check" CHECK (("state" = 'running') = ("claimExpiresAt" IS NOT NULL))
);

CREATE UNIQUE INDEX "standalone_video_runs_one_open"
  ON "standalone_video_runs" ("userId", "youtubeVideoId") WHERE "state" IN ('queued', 'running');
CREATE INDEX "standalone_video_runs_due"
  ON "standalone_video_runs" ("dispatchAfter", "id") WHERE "state" IN ('queued', 'running');
CREATE INDEX "standalone_video_runs_userId_idx" ON "standalone_video_runs" ("userId");
