import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { ApplicationError } from "../../errors/application.error.js";
import { ClipError, type Clip, type ClipRequest, type ClipScope } from "./clip.contract.js";

const clipLimit = 50;
const receiptLimit = 256;
const receiptTtlMs = 24 * 60 * 60 * 1000;
const maxRevision = 2_147_483_647;
const notFound = () => new ApplicationError("Video entry or clip not found", 404, true);

type ClipRow = Omit<Clip, "startMs" | "endMs"> & { startMs: bigint; endMs: bigint };
type ClipResult = Clip | { id: string };
type ClipOwner = { userPlaylistVideoId: string } | { userVideoId: string };
type Entry = { id: string; duration: number };
const clipSelect = { id: true, title: true, startMs: true, endMs: true, revision: true } as const;

function playlistOwner(scope: ClipScope) {
  return Prisma.sql`
    FROM "user_playlists" up JOIN "playlists" p ON p."id" = up."playlistId"
    WHERE up."userId" = ${scope.userId} AND p."youtubePlaylistId" = ${scope.playlistId} AND NOT up."isDeleted"
  `;
}

function entryQuery(scope: ClipScope, lockedParent?: string) {
  if (!scope.playlistId) return Prisma.sql`
    SELECT uv."id", v."duration"
    FROM "user_videos" uv JOIN "videos" v ON v."id" = uv."videoId"
    WHERE uv."userId" = ${scope.userId} AND v."youtubeVideoId" = ${scope.videoId} AND NOT uv."isDeleted"
  `;
  const parent = lockedParent ? Prisma.sql`SELECT ${lockedParent}::text AS "id"` : Prisma.sql`SELECT up."id" ${playlistOwner(scope)}`;
  return Prisma.sql`
    SELECT uv."id", v."duration"
    FROM (${parent}) parent
    JOIN "user_playlist_videos" uv ON uv."userPlaylistId" = parent."id"
    JOIN "videos" v ON v."id" = uv."videoId"
    WHERE v."youtubeVideoId" = ${scope.videoId} AND NOT uv."isDeleted" AND NOT uv."isUnavailable"
  `;
}

function wireClip(row: ClipRow): Clip {
  return { id: row.id, title: row.title, startMs: Number(row.startMs), endMs: Number(row.endMs), revision: row.revision };
}

function hashRequest(input: ClipRequest) {
  const metadata = input.kind === "create" ? [] : [input.clipId, input.expectedRevision];
  const range = input.kind === "delete" ? [] : [input.title, input.startMs, input.endMs];
  return createHash("sha256").update(JSON.stringify([input.kind, ...metadata, ...range])).digest("hex");
}

async function performMutation(tx: Prisma.TransactionClient, owner: ClipOwner, duration: number, input: ClipRequest): Promise<ClipResult> {
  if (input.kind !== "delete" && (duration <= 0 || input.endMs > duration * 1000)) {
    throw new ApplicationError("Clip must fit within the known video duration", 400, true);
  }
  if (input.kind === "create") {
    if (await tx.videoClip.count({ where: owner }) >= clipLimit) throw new ClipError("CLIP_QUOTA");
    return wireClip(await tx.videoClip.create({
      data: { ...owner, title: input.title, startMs: BigInt(input.startMs), endMs: BigInt(input.endMs) }, select: clipSelect,
    }));
  }

  const target = { ...owner, id: input.clipId };
  const existing = await tx.videoClip.findFirst({ where: target, select: { revision: true } });
  if (!existing) throw notFound();
  if (existing.revision !== input.expectedRevision || (input.kind === "update" && existing.revision === maxRevision)) {
    throw new ClipError("CLIP_REVISION_CONFLICT");
  }
  const where = { ...target, revision: input.expectedRevision };
  if (input.kind === "delete") {
    if ((await tx.videoClip.deleteMany({ where })).count !== 1) throw new ClipError("CLIP_REVISION_CONFLICT");
    return { id: input.clipId };
  }
  const data = { title: input.title, startMs: BigInt(input.startMs), endMs: BigInt(input.endMs), revision: input.expectedRevision + 1 };
  const [updated] = await tx.videoClip.updateManyAndReturn({ where, data, select: clipSelect });
  if (!updated) throw new ClipError("CLIP_REVISION_CONFLICT");
  return wireClip(updated);
}

export function deleteExpiredClipReceipts(database: Pick<PrismaClient, "videoClipMutation">, now = new Date()) {
  return database.videoClipMutation.deleteMany({ where: { expiresAt: { lte: now } } });
}

export function createClipRepository(database: Pick<PrismaClient, "$queryRaw" | "$transaction">, clock = Date.now) {
  return {
    async list(scope: ClipScope): Promise<{ entryId: string; data: Clip[] }> {
      const memberColumn = scope.playlistId ? Prisma.sql`c."userPlaylistVideoId"` : Prisma.sql`c."userVideoId"`;
      const rows = await database.$queryRaw<({ entryId: string } & (ClipRow | { id: null }))[]>`
        SELECT entry."id" AS "entryId", clip."id", clip."title", clip."startMs", clip."endMs", clip."revision"
        FROM (${entryQuery(scope)}) entry
        LEFT JOIN LATERAL (
          SELECT c."id", c."title", c."startMs", c."endMs", c."revision"
          FROM "video_clips" c WHERE ${memberColumn} = entry."id"
          ORDER BY c."startMs", c."id" LIMIT ${clipLimit}
        ) clip ON true
        ORDER BY clip."startMs", clip."id"
      `;
      if (!rows[0]) throw notFound();
      return { entryId: rows[0].entryId, data: rows.flatMap(row => row.id === null ? [] : [wireClip(row)]) };
    },

    async mutate(scope: ClipScope, input: ClipRequest): Promise<ClipResult> {
      return database.$transaction(async tx => {
        let lockedParent: string | undefined;
        if (scope.playlistId) {
          const [parent] = await tx.$queryRaw<{ id: string }[]>`SELECT up."id" ${playlistOwner(scope)} FOR SHARE OF up`;
          if (!parent) throw notFound();
          lockedParent = parent.id;
        }
        const [entry] = await tx.$queryRaw<Entry[]>`${entryQuery(scope, lockedParent)} FOR UPDATE OF uv`;
        if (!entry) throw notFound();
        if (input.kind === "create" && input.expectedEntryId !== entry.id) throw new ClipError("CLIP_ENTRY_CHANGED");
        const owner: ClipOwner = scope.playlistId ? { userPlaylistVideoId: entry.id } : { userVideoId: entry.id };
        const now = clock();
        const expiresAt = new Date(now + receiptTtlMs);
        const requestHash = hashRequest(input);
        await tx.videoClipMutation.deleteMany({ where: { ...owner, expiresAt: { lte: new Date(now) } } });
        const receipt = await tx.videoClipMutation.findFirst({ where: { ...owner, operationId: input.operationId } });
        if (receipt) {
          if (receipt.requestHash !== requestHash) throw new ClipError("CLIP_OPERATION_CONFLICT");
          return receipt.result as ClipResult;
        }
        if (await tx.videoClipMutation.count({ where: owner }) >= receiptLimit) throw new ClipError("CLIP_OPERATION_QUOTA");
        const result = await performMutation(tx, owner, entry.duration, input);
        await tx.videoClipMutation.create({ data: { ...owner, operationId: input.operationId, requestHash, result, expiresAt } });
        return result;
      });
    },
  };
}
