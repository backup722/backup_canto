BEGIN;

CREATE TABLE "video_clips" (
  "id" TEXT PRIMARY KEY,
  "userPlaylistVideoId" TEXT REFERENCES "user_playlist_videos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userVideoId" TEXT REFERENCES "user_videos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" VARCHAR(120) NOT NULL,
  "startMs" BIGINT NOT NULL,
  "endMs" BIGINT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "video_clips_one_membership" CHECK (num_nonnulls("userPlaylistVideoId", "userVideoId") = 1),
  CONSTRAINT "video_clips_ordered_range" CHECK (0 <= "startMs" AND "startMs" < "endMs" AND "endMs" <= 2147483647000),
  CONSTRAINT "video_clips_positive_revision" CHECK ("revision" >= 1)
);

CREATE INDEX "video_clips_userPlaylistVideoId_startMs_id_idx" ON "video_clips" ("userPlaylistVideoId", "startMs", "id");
CREATE INDEX "video_clips_userVideoId_startMs_id_idx" ON "video_clips" ("userVideoId", "startMs", "id");

CREATE TABLE "video_clip_mutations" (
  "id" TEXT PRIMARY KEY,
  "userPlaylistVideoId" TEXT REFERENCES "user_playlist_videos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userVideoId" TEXT REFERENCES "user_videos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "operationId" UUID NOT NULL,
  "requestHash" CHAR(64) NOT NULL,
  "result" JSONB NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "video_clip_mutations_one_membership" CHECK (num_nonnulls("userPlaylistVideoId", "userVideoId") = 1)
);

CREATE UNIQUE INDEX "video_clip_mutations_playlist_operation_key" ON "video_clip_mutations" ("userPlaylistVideoId", "operationId");
CREATE UNIQUE INDEX "video_clip_mutations_video_operation_key" ON "video_clip_mutations" ("userVideoId", "operationId");

CREATE INDEX "video_clip_mutations_expiresAt_idx" ON "video_clip_mutations" ("expiresAt");

COMMIT;
