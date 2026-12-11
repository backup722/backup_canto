import type { NoteBlock } from "./note-document.js";

export interface SaveVideoNoteInput {
  userId: string;
  youtubeVideoId: string;
  notes: NoteBlock[];
  expectedRevision: number;
  formatVersion: 1;
}

export interface SavePlaylistVideoNoteInput extends SaveVideoNoteInput {
  youtubePlaylistId: string;
}

export interface SavedNoteResponse {
  noteContent: NoteBlock[];
  noteRevision: number;
  noteFormatVersion: 1;
  wordCount: number;
}
