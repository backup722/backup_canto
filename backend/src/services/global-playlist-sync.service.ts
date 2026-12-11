import { ApplicationError } from "../errors/application.error.js";
import type { SyncLeaseStore } from "./sync-lock.service.js";
import { abortable, withPlaylistLease } from "./playlist-lease.service.js";
export { SYNC_DEADLINE_MS } from "./playlist-lease.service.js";
import type { YouTubePlaylistVideo, FetchPlaylistVideosOptions } from "./youtube.service.js";
import type { UserPlaylistVideoWithVideo } from "../modules/videos/video.types.js";

export const SYNC_FRESHNESS_MS = 60 * 60 * 1000;

export interface SyncTarget {
  userId: string;
  userPlaylistId: string;
  playlistId: string;
  youtubePlaylistId: string;
  estimatedVideoCount: number;
}

export interface PublishedPlaylist {
  videos: UserPlaylistVideoWithVideo[];
  lastSyncedAt: Date;
}

export interface PlaylistSyncRepository {
  authorize(input: { userId: string; youtubePlaylistId: string }): Promise<SyncTarget | null>;
  attachFresh(target: SyncTarget): Promise<PublishedPlaylist | null>;
  begin(target: SyncTarget, assertCurrent: () => Promise<void>): Promise<
    { cached: PublishedPlaylist; fence?: never } | { fence: bigint; cached?: never }
  >;
  publish(target: SyncTarget, fence: bigint, videos: YouTubePlaylistVideo[], assertCurrent: () => Promise<void>): Promise<PublishedPlaylist>;
}

export function isFresh(lastSyncedAt: Date | null, now = Date.now()): boolean {
  return lastSyncedAt !== null && now - lastSyncedAt.getTime() < SYNC_FRESHNESS_MS;
}

export function createGlobalPlaylistSync(deps: {
  repository: PlaylistSyncRepository;
  leases: SyncLeaseStore;
  fetchVideos: (playlistId: string, options: FetchPlaylistVideosOptions) => Promise<YouTubePlaylistVideo[]>;
  deadlineMs?: number;
  renewalIntervalMs?: number;
}) {
  return async (input: { userId: string; youtubePlaylistId: string; userPlaylistId?: string }) => {
    const target = await deps.repository.authorize(input);
    if (!target || (input.userPlaylistId !== undefined && input.userPlaylistId !== target.userPlaylistId)) {
      throw new ApplicationError("Playlist not found for the user", 404, true);
    }

    const cached = await deps.repository.attachFresh(target);
    if (cached) return { ...cached, status: "cached" as const };

    return withPlaylistLease(deps, input.youtubePlaylistId, async (assertCurrent, signal) => {
      const start = await deps.repository.begin(target, assertCurrent);
      if (start.cached) return { ...start.cached, status: "cached" as const };
      const videos = await abortable(() => deps.fetchVideos(input.youtubePlaylistId, {
        estimatedVideoCount: target.estimatedVideoCount,
        signal,
      }), signal);
      await assertCurrent();
      const published = await deps.repository.publish(target, start.fence, videos, assertCurrent);
      return { ...published, status: "refreshed" as const };
    });
  };
}
