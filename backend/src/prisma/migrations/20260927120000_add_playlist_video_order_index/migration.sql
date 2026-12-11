-- Add the relation order without requiring a value for existing rows.
ALTER TABLE "playlist_videos" ADD COLUMN "orderIndex" INTEGER;

-- Preserve the existing user-facing order where it is available.
UPDATE "playlist_videos" AS pv
SET "orderIndex" = ordered."orderIndex"
FROM (
  SELECT
    pv_inner."id",
    MIN(upv."orderIndex") AS "orderIndex"
  FROM "playlist_videos" AS pv_inner
  JOIN "user_playlists" AS up
    ON up."playlistId" = pv_inner."playlistId"
  JOIN "user_playlist_videos" AS upv
    ON upv."userPlaylistId" = up."id"
   AND upv."videoId" = pv_inner."videoId"
  WHERE upv."orderIndex" IS NOT NULL
  GROUP BY pv_inner."id"
) AS ordered
WHERE pv."id" = ordered."id";

-- Give legacy relations without user ordering a stable per-playlist position.
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (PARTITION BY "playlistId" ORDER BY "id") AS position
  FROM "playlist_videos"
  WHERE "orderIndex" IS NULL
)
UPDATE "playlist_videos" AS pv
SET "orderIndex" = ranked.position
FROM ranked
WHERE pv."id" = ranked."id";

ALTER TABLE "playlist_videos" ALTER COLUMN "orderIndex" SET NOT NULL;
CREATE INDEX "playlist_videos_playlistId_orderIndex_idx"
  ON "playlist_videos"("playlistId", "orderIndex");
