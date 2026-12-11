ALTER TABLE "playlists"
  ADD COLUMN "lastSyncedAt" TIMESTAMP(3),
  ADD COLUMN "syncFence" BIGINT NOT NULL DEFAULT 0;

ALTER TABLE "user_playlist_videos"
  ADD COLUMN "isUnavailable" BOOLEAN NOT NULL DEFAULT false;
