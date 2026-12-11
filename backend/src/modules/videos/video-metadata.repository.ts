import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { YouTubeVideo } from "../../services/youtube.service.js";

export async function writeVideoMetadata(tx: Pick<Prisma.TransactionClient, "$executeRaw">, videos: YouTubeVideo[]) {
  const metadata = JSON.stringify(videos.map((video) => ({ id: randomUUID(), ...video })));
  await tx.$executeRaw`
    INSERT INTO "videos" ("id", "youtubeVideoId", "title", "url", "thumbnail", "channelTitle", "duration", "createdAt", "updatedAt", "metadataObservedAt")
    SELECT "id", "youtubeVideoId", "title", "url", "thumbnail", "channelTitle", "duration", (statement_timestamp() AT TIME ZONE 'UTC'), (statement_timestamp() AT TIME ZONE 'UTC'), "metadataObservedAt"
    FROM jsonb_to_recordset(${metadata}::jsonb) AS v(
      "id" text, "youtubeVideoId" text, "title" text, "url" text,
      "thumbnail" text, "channelTitle" text, "duration" integer, "metadataObservedAt" timestamptz)
    ORDER BY "youtubeVideoId"
    ON CONFLICT ("youtubeVideoId") DO UPDATE SET
      "title" = EXCLUDED."title", "url" = EXCLUDED."url", "thumbnail" = EXCLUDED."thumbnail",
      "channelTitle" = EXCLUDED."channelTitle", "duration" = EXCLUDED."duration", "updatedAt" = (statement_timestamp() AT TIME ZONE 'UTC'),
      "metadataObservedAt" = EXCLUDED."metadataObservedAt"
    WHERE "videos"."metadataObservedAt" IS NULL OR EXCLUDED."metadataObservedAt" > "videos"."metadataObservedAt"
  `;
}
