import type { Playlist, UserPlaylist } from "@prisma/client";

export interface PlaylistSummary {
  id: string;
  title: string;
  thumbnail: string | null;
  videoCount: number;
  watchedCount: number;
  youtubePlaylistId: string;
  totalDuration: number;
}

export interface PlaylistDetails extends PlaylistSummary {
  playlistId: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UserPlaylistWithPlaylist = UserPlaylist & {
  playlist: Playlist | null;
};
