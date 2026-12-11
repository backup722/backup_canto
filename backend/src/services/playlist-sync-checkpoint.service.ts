import { ApplicationError } from "../errors/application.error.js";
import type { FetchPlaylistVideosOptions, PlaylistPageItem, YouTubePlaylistVideo } from "./youtube.service.js";

export type PlaylistCheckpoint = {
  index: number;
  items: PlaylistPageItem[];
  nextToken: string | null;
  videos: YouTubePlaylistVideo[] | null;
};

export type PlaylistCheckpointStore = {
  read(): Promise<PlaylistCheckpoint[]>;
  page(index: number, items: PlaylistPageItem[], nextToken: string | null): Promise<void>;
  details(index: number, videos: YouTubePlaylistVideo[]): Promise<void>;
  restart(): Promise<void>;
};

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}

export function upstreamStatus(error: unknown) {
  return field(field(error, "response"), "status") ?? field(error, "status") ?? field(error, "code");
}

function invalidToken(error: unknown) {
  const body = field(field(field(error, "response"), "data"), "error");
  const issues = field(body, "errors") ?? field(error, "errors");
  return upstreamStatus(error) === 400 && Array.isArray(issues) &&
    issues.some(issue => field(issue, "reason") === "invalidPageToken");
}

export function fetchCheckpointedPlaylist(deps: {
  store: PlaylistCheckpointStore;
  list: (playlistId: string, token?: string, signal?: AbortSignal) => Promise<Pick<PlaylistCheckpoint, "items" | "nextToken">>;
  details: (items: PlaylistPageItem[], previousCount: number, signal?: AbortSignal) => Promise<YouTubePlaylistVideo[]>;
}) {
  return async (playlistId: string, { signal }: FetchPlaylistVideosOptions): Promise<YouTubePlaylistVideo[]> => {
    while (true) {
      const pages = await deps.store.read();
      const seen = new Set(pages.flatMap(page => page.nextToken ? [page.nextToken] : []));
      const videos: YouTubePlaylistVideo[] = [];
      let restart = false;
      for (let index = 0; index < 200; index++) {
        signal?.throwIfAborted();
        let row = pages[index];
        if (!row) {
          const token = pages[index - 1]?.nextToken;
          if (index > 0 && !token) throw new Error("Invalid playlist checkpoint sequence");
          const page = await deps.list(playlistId, token ?? undefined, signal).catch((error: unknown) => {
            if (token && invalidToken(error)) return null;
            throw error;
          });
          signal?.throwIfAborted();
          if (!page || (page.nextToken && seen.has(page.nextToken))) {
            await deps.store.restart();
            restart = true;
            break;
          }
          row = { ...page, index, videos: null };
          if (row.nextToken) seen.add(row.nextToken);
          await deps.store.page(index, row.items, row.nextToken);
          pages.push(row);
        }
        if (row.index !== index) throw new Error("Invalid playlist checkpoint order");
        if (row.videos === null) {
          row.videos = await deps.details(row.items, videos.length, signal);
          signal?.throwIfAborted();
          await deps.store.details(index, row.videos);
        }
        videos.push(...row.videos);
        if (row.nextToken === null) return videos;
      }
      if (!restart) throw new ApplicationError("Playlist exceeds the background sync page limit.", 422, true);
    }
  };
}
