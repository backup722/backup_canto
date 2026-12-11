import { ApplicationError } from "../errors/application.error.js";

export type PlaylistSyncErrorCode = "PLAYLIST_SYNC_BUSY" | "PLAYLIST_SYNC_LOST"
  | "PLAYLIST_SYNC_UNAVAILABLE" | "PLAYLIST_SYNC_TIMEOUT";

export class PlaylistSyncError extends ApplicationError {
  constructor(
    readonly code: PlaylistSyncErrorCode,
    message: string,
    statusCode: number,
    readonly retryAfterSeconds = 3,
  ) {
    super(message, statusCode, true);
    this.name = "PlaylistSyncError";
  }
}

export function syncLeaseLost(): PlaylistSyncError {
  return new PlaylistSyncError("PLAYLIST_SYNC_LOST", "Playlist sync ownership changed. Please retry.", 409);
}
