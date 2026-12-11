import type { NoteBlock } from "../notes/note-document.js";
import type { Note, UserPlaylistVideo, Video } from "@prisma/client";

export interface VideoResponse {
  youtubeVideoId: string;
  title: string;
  url: string;
  thumbnail: string | null;
  duration: number;
  orderIndex: number | null;
  isCompleted: boolean;
  isExcluded: boolean;
  isUnavailable: boolean;
  channelTitle: string | null;
  noteContent: NoteBlock[] | null;
  noteRevision: number;
  noteFormatVersion: 1;
  wordCount: number;
}

export type UserPlaylistVideoWithVideo = UserPlaylistVideo & {
  video: Video;
  note?: Pick<Note, "content" | "revision" | "formatVersion" | "wordCount"> | null;
};

export type UserVideoWithVideo = import("@prisma/client").UserVideo & {
  video: Video;
  note?: Pick<Note, "content" | "revision" | "formatVersion" | "wordCount"> | null;
};