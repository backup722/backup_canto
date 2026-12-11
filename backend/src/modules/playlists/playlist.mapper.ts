import { ApplicationError } from "../../errors/application.error.js";
import type { PlaylistDetails, PlaylistSummary, UserPlaylistWithPlaylist } from "./playlist.types.js";

export function toPlaylistSummary(userPlaylist: UserPlaylistWithPlaylist): PlaylistSummary {
  if (!userPlaylist.playlist) {
    throw new ApplicationError("Custom playlists are not supported by this API yet", 500, false);
  }

  return {
    id: userPlaylist.id,
    title: userPlaylist.playlist.title,
    thumbnail: userPlaylist.playlist.thumbnail,
    videoCount: userPlaylist.videoCount,
    watchedCount: userPlaylist.watchedCount,
    youtubePlaylistId: userPlaylist.playlist.youtubePlaylistId,
    totalDuration: userPlaylist.totalDuration,
  };
}

export function toPlaylistDetails(userPlaylist: UserPlaylistWithPlaylist): PlaylistDetails {
  const summary = toPlaylistSummary(userPlaylist);

  return {
    ...summary,
    playlistId: userPlaylist.playlistId ?? "",
    isDeleted: userPlaylist.isDeleted,
    deletedAt: userPlaylist.deletedAt,
    createdAt: userPlaylist.createdAt,
    updatedAt: userPlaylist.updatedAt,
  };
}
