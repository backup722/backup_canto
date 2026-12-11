import { ApplicationError } from "../errors/application.error.js";
import type { UserPlaylistWithPlaylist } from "../modules/playlists/playlist.types.js";
import type { SyncLeaseStore } from "./sync-lock.service.js";
import type { YouTubePlaylistDetails } from "./youtube.service.js";
import { abortable, withPlaylistLease } from "./playlist-lease.service.js";

export interface PlaylistImportInput { userId: string; youtubePlaylistId: string }
export interface PlaylistImportResult { alreadyExists: boolean; userPlaylist: UserPlaylistWithPlaylist }
export interface PlaylistImportRepository {
  attachCached(input: PlaylistImportInput): Promise<PlaylistImportResult | null>;
  publishAndAttach(input: PlaylistImportInput, details: YouTubePlaylistDetails, assertCurrent: () => Promise<void>): Promise<PlaylistImportResult>;
}

export function createPlaylistImport(deps: {
  repository: PlaylistImportRepository;
  leases: SyncLeaseStore;
  fetchDetails: (id: string, options: { signal: AbortSignal }) => Promise<YouTubePlaylistDetails | null>;
  deadlineMs?: number;
  renewalIntervalMs?: number;
}) {
  return async (input: PlaylistImportInput): Promise<PlaylistImportResult> => {
    const cached = await deps.repository.attachCached(input);
    if (cached) return cached;
    return withPlaylistLease(deps, input.youtubePlaylistId, async (assertCurrent, signal) => {
      const cachedAfterAcquisition = await deps.repository.attachCached(input);
      if (cachedAfterAcquisition) return cachedAfterAcquisition;
      await assertCurrent();
      const details = await abortable(() => deps.fetchDetails(input.youtubePlaylistId, { signal }), signal);
      if (!details) throw new ApplicationError("Playlist not found", 404, true);
      await assertCurrent();
      return deps.repository.publishAndAttach(input, details, assertCurrent);
    });
  };
}
