import type { Prisma } from "@prisma/client";
import { writeVideoMetadata } from "./video-metadata.repository.js";
import { createVideoExclusionRepository } from "./video-exclusion.repository.js";
import prisma from "../../config/database.js";
import type { YouTubeVideo } from "../../services/youtube.service.js";
import type { UserPlaylistVideoWithVideo, UserVideoWithVideo } from "./video.types.js";

function attachStandaloneVideo(tx: Prisma.TransactionClient, userId: string, videoId: string) {
  return tx.userVideo.upsert({
    where: { userId_videoId: { userId, videoId } },
    update: { isDeleted: false, deletedAt: null },
    create: { userId, videoId },
    include: { video: true, note: { select: { content: true, revision: true, formatVersion: true, wordCount: true } } },
  });
}

export async function attachFreshStandaloneVideo(tx: Prisma.TransactionClient, userId: string, youtubeVideoId: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "videos" WHERE "youtubeVideoId" = ${youtubeVideoId}
        AND "metadataObservedAt" > clock_timestamp() - interval '24 hours'
      FOR UPDATE
    `;
  return row ? attachStandaloneVideo(tx, userId, row.id) : null;
}

export async function saveStandaloneVideo(tx: Prisma.TransactionClient, userId: string, video: YouTubeVideo) {
  await writeVideoMetadata(tx, [video]);
  const { id } = await tx.video.findUniqueOrThrow({
    where: { youtubeVideoId: video.youtubeVideoId }, select: { id: true },
  });
  return attachStandaloneVideo(tx, userId, id);
}

export function upsertStandaloneVideo(userId: string, video: YouTubeVideo) {
  return prisma.$transaction(tx => saveStandaloneVideo(tx, userId, video));
}

export function listStandaloneVideos(userId: string): Promise<UserVideoWithVideo[]> {
  return prisma.userVideo.findMany({
    where: { userId, isDeleted: false },
    include: { video: true, note: { select: { content: true, revision: true, formatVersion: true, wordCount: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function updateStandaloneVideoCompleted(userId: string, youtubeVideoId: string, desired?: boolean) {
  const [row] = await prisma.$queryRaw<{ isCompleted: boolean }[]>`
    UPDATE "user_videos" uv
    SET "isCompleted" = COALESCE(${desired ?? null}::boolean, NOT uv."isCompleted"),
        "updatedAt" = CASE WHEN uv."isCompleted" IS DISTINCT FROM ${desired ?? null}::boolean
          THEN (statement_timestamp() AT TIME ZONE 'UTC') ELSE uv."updatedAt" END
    FROM "videos" v
    WHERE uv."userId" = ${userId} AND uv."isDeleted" = false
      AND uv."videoId" = v."id" AND v."youtubeVideoId" = ${youtubeVideoId}
    RETURNING uv."isCompleted"
  `;
  return row?.isCompleted;
}

export function listVisiblePlaylistVideos(userPlaylistId: string): Promise<UserPlaylistVideoWithVideo[]> {
  return prisma.userPlaylistVideo.findMany({
    where: {
      userPlaylistId,
      isUnavailable: false,
    },
    include: {
      video: true,
      note: {
        select: { content: true, revision: true, formatVersion: true, wordCount: true },
      },
    },
    orderBy: {
      orderIndex: "asc",
    },
  });
}

export function findUserPlaylistVideo(input: {
  userId: string;
  youtubePlaylistId: string;
  youtubeVideoId: string;
}) {
  return prisma.userPlaylistVideo.findFirst({
    where: {
      isDeleted: false,
      isUnavailable: false,
      playlist: {
        userId: input.userId,
        isDeleted: false,
        playlist: {
          youtubePlaylistId: input.youtubePlaylistId,
        },
      },
      video: {
        youtubeVideoId: input.youtubeVideoId,
      },
    },
    select: {
      id: true,
      isCompleted: true,
      isDeleted: true,
    },
  });
}

const setMembershipState = createVideoExclusionRepository(prisma);
export const setVideoCompleted = setMembershipState;
export const setVideoExcluded = setMembershipState;
