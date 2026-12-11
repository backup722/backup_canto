import type { Prisma, PrismaClient } from "@prisma/client";
import { ApplicationError } from "../../errors/application.error.js";
import { NoteWriteError } from "./note.error.js";
import type { SavePlaylistVideoNoteInput, SavedNoteResponse, SaveVideoNoteInput } from "./note.types.js";
import { getNoteMetrics, type NoteBlock } from "./note-document.js";

const noteSelect = { content: true, revision: true, formatVersion: true, wordCount: true } as const;
const notFound = () => new ApplicationError("Video not found for this user and playlist", 404, true);

function hasDatabaseCode(value: unknown, codes: string[], depth = 0): boolean {
  if (typeof value === "string") return codes.includes(value);
  if (!value || typeof value !== "object" || depth > 6) return false;
  const record = value as Record<string, unknown>;
  return [record.code, record.originalCode, record.sqlState, record.meta,
    record.cause, record.driverAdapterError].some((nested) => hasDatabaseCode(nested, codes, depth + 1));
}

type NoteOwner = { userVideoId: string } | { userPlaylistVideoId: string };
type NoteDatabase = Pick<PrismaClient, "$transaction">;

async function persistNote(tx: Prisma.TransactionClient, target: NoteOwner, input: SaveVideoNoteInput): Promise<SavedNoteResponse> {
  const current = await tx.note.findUnique({
    where: target, select: { id: true, revision: true },
  });
  if ((current?.revision ?? 0) !== input.expectedRevision || input.expectedRevision === 2_147_483_647) {
    throw new NoteWriteError("NOTE_REVISION_CONFLICT");
  }
  const data = {
    content: input.notes as unknown as Prisma.InputJsonValue,
    wordCount: getNoteMetrics(input.notes).wordCount,
    formatVersion: input.formatVersion,
  };
  let saved;
  if (!current) {
    saved = await tx.note.create({
      data: { ...data, ...target, revision: 1 }, select: noteSelect,
    });
  } else {
    const result = await tx.note.updateMany({
      where: { id: current.id, ...target, revision: input.expectedRevision },
      data: { ...data, revision: { increment: 1 } },
    });
    if (result.count !== 1) throw new NoteWriteError("NOTE_REVISION_CONFLICT");
    saved = await tx.note.findUniqueOrThrow({ where: { id: current.id }, select: noteSelect });
  }
  return {
    noteContent: saved.content as unknown as NoteBlock[],
    noteRevision: saved.revision,
    noteFormatVersion: 1,
    wordCount: saved.wordCount,
  };
}

async function withNoteTransaction(database: NoteDatabase, save: (tx: Prisma.TransactionClient) => Promise<SavedNoteResponse>) {
  try {
    return await database.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
      await tx.$executeRaw`SET LOCAL statement_timeout = '15s'`;
      return save(tx);
    }, { maxWait: 5_000, timeout: 15_000 });
  } catch (error) {
    if (hasDatabaseCode(error, ["P2002"])) throw new NoteWriteError("NOTE_REVISION_CONFLICT");
    if (hasDatabaseCode(error, ["55P03", "40P01", "P2034", "57014", "P2028", "P2024"])) {
      throw new NoteWriteError("NOTE_SAVE_BUSY");
    }
    throw error;
  }
}

export function createNoteRepository(database: NoteDatabase) {
  return (input: SavePlaylistVideoNoteInput) => withNoteTransaction(database, async (tx) => {
    const target = await tx.userPlaylist.findFirst({
      where: { userId: input.userId, isDeleted: false, playlist: { youtubePlaylistId: input.youtubePlaylistId } },
      select: { id: true, playlistId: true },
    });
    if (!target?.playlistId) throw notFound();

    const global = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "playlists" WHERE "id" = ${target.playlistId} FOR UPDATE
    `;
    if (!global.length) throw notFound();
    const owner = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "user_playlists"
      WHERE "id" = ${target.id} AND "userId" = ${input.userId}
        AND "playlistId" = ${target.playlistId} AND "isDeleted" = false
      FOR UPDATE
    `;
    if (!owner.length) throw notFound();
    const members = await tx.$queryRaw<{ id: string }[]>`
      SELECT uv."id" FROM "user_playlist_videos" uv
      JOIN "videos" v ON v."id" = uv."videoId"
      WHERE uv."userPlaylistId" = ${target.id} AND uv."isDeleted" = false
        AND uv."isUnavailable" = false AND v."youtubeVideoId" = ${input.youtubeVideoId}
      FOR UPDATE OF uv
    `;
    const member = members[0];
    if (!member) throw notFound();
    return persistNote(tx, { userPlaylistVideoId: member.id }, input);
  });
}

export function createStandaloneNoteRepository(database: NoteDatabase) {
  return (input: SaveVideoNoteInput) => withNoteTransaction(database, async (tx) => {
    const [member] = await tx.$queryRaw<{ id: string }[]>`
      SELECT uv."id" FROM "user_videos" uv
      JOIN "videos" v ON v."id" = uv."videoId"
      WHERE uv."userId" = ${input.userId} AND uv."isDeleted" = false
        AND v."youtubeVideoId" = ${input.youtubeVideoId}
      FOR UPDATE OF uv
    `;
    if (!member) throw new ApplicationError("Video not found for this user", 404, true);
    return persistNote(tx, { userVideoId: member.id }, input);
  });
}
