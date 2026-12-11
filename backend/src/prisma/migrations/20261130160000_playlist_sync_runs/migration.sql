CREATE TABLE "playlist_sync_runs" (
    "id" UUID PRIMARY KEY,
    "userPlaylistId" TEXT NOT NULL REFERENCES "user_playlists"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "state" TEXT NOT NULL DEFAULT 'queued',
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "dispatchAfter" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimExpiresAt" TIMESTAMPTZ(6),
    CONSTRAINT "playlist_sync_runs_state_check" CHECK ("state" IN ('queued', 'running', 'completed', 'failed')),
    CONSTRAINT "playlist_sync_runs_claim_check" CHECK (("state" = 'running') = ("claimExpiresAt" IS NOT NULL))
);

-- Prisma does not express these partial indexes. Keep the predicates in sync with the repository.
CREATE UNIQUE INDEX "playlist_sync_runs_one_open"
    ON "playlist_sync_runs" ("userPlaylistId") WHERE "state" IN ('queued', 'running');
CREATE INDEX "playlist_sync_runs_due"
    ON "playlist_sync_runs" ("dispatchAfter", "id") WHERE "state" IN ('queued', 'running');
CREATE INDEX "playlist_sync_runs_userPlaylistId_idx" ON "playlist_sync_runs" ("userPlaylistId");
