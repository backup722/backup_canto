ALTER TABLE "playlist_sync_runs"
  ADD COLUMN "notBefore" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "retryCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "interruptions" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "restartCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "scanStartedAt" TIMESTAMPTZ(6);

CREATE TABLE "playlist_sync_pages" (
    "runId" UUID NOT NULL REFERENCES "playlist_sync_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "index" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "nextToken" TEXT,
    "videos" JSONB,
    PRIMARY KEY ("runId", "index")
);
