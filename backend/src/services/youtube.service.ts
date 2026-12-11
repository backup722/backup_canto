import { observability } from "../observability/runtime.js";
import { google, type youtube_v3 } from "googleapis";
import { environment } from "../config/environment.js";
import { ApplicationError } from "../errors/application.error.js";
import { calculateDuration } from "../utils/calculate-duration.js";
import { youtubeQuotaManager } from "./quota/youtube-quota.manager.js";
import type { YouTubeQuotaReservation } from "./quota/youtube-quota.types.js";

const youtube = google.youtube({
  version: "v3",
  auth: environment.youtubeApiKey,
});

function bestThumbnail(thumbnails: youtube_v3.Schema$ThumbnailDetails | null | undefined): string | null {
  return thumbnails?.maxres?.url ?? thumbnails?.standard?.url ?? thumbnails?.high?.url
    ?? thumbnails?.medium?.url ?? thumbnails?.default?.url ?? null;
}

export interface YouTubePlaylistDetails {
  title: string;
  thumbnail: string | null;
  videoCount: number;
}

export interface YouTubePlaylistVideo {
  youtubeVideoId: string;
  title: string;
  url: string;
  thumbnail: string | null;
  channelTitle: string | null;
  duration: number;
  orderIndex: number;
  metadataObservedAt?: string;
}

export type YouTubeVideo = Omit<YouTubePlaylistVideo, "orderIndex">;

export interface FetchPlaylistVideosOptions {
  readonly estimatedVideoCount?: number;
  readonly signal?: AbortSignal;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getNumericProperty(value: unknown, property: string): number | null {
  if (!isRecord(value)) {
    return null;
  }

  const propertyValue = value[property];
  return typeof propertyValue === "number" ? propertyValue : null;
}

function getMessage(value: unknown): string | null {
  if (!isRecord(value)) {
    return value instanceof Error ? value.message : null;
  }

  const message = value.message;
  return typeof message === "string" ? message : null;
}

function includesQuotaExceeded(value: unknown): boolean {
  if (typeof value === "string") {
    return value.toLowerCase().includes("quotaexceeded");
  }

  if (Array.isArray(value)) {
    return value.some(includesQuotaExceeded);
  }

  if (!isRecord(value)) {
    return false;
  }

  return Object.values(value).some(includesQuotaExceeded);
}

function isGoogleQuotaExceededError(error: unknown): boolean {
  const statusCode =
    getNumericProperty(error, "code") ??
    getNumericProperty(error, "status") ??
    (isRecord(error) ? getNumericProperty(error.response, "status") : null);

  return statusCode === 403 && (includesQuotaExceeded(error) || getMessage(error)?.includes("quotaExceeded") === true);
}

async function executeGoogleRequest<T>(reservation: YouTubeQuotaReservation, request: () => Promise<T>): Promise<T> {
  try {
    return await observability.youtube(request);
  } catch (error) {
    if (isGoogleQuotaExceededError(error)) {
      await youtubeQuotaManager.markExhausted(reservation);
      throw youtubeQuotaManager.createQuotaExhaustedError();
    }

    throw error;
  }
}

export async function fetchPlaylistDetails(playlistId: string, options: { signal?: AbortSignal } = {}): Promise<YouTubePlaylistDetails | null> {
  options.signal?.throwIfAborted();
  const reservation = await youtubeQuotaManager.reserveQuota(youtubeQuotaManager.estimatePlaylistReadUnits(1));

  if (options.signal?.aborted) {
    await youtubeQuotaManager.reconcileReservation(reservation, 0);
    options.signal.throwIfAborted();
  }
  const response = await executeGoogleRequest(reservation, () =>
    youtube.playlists.list({
      part: ["snippet", "contentDetails"],
      id: [playlistId],
    }, { signal: options.signal, timeout: 15_000, retry: false }),
  );

  await youtubeQuotaManager.reconcileReservation(reservation, 1);

  const item = response.data.items?.[0];

  if (!item?.snippet || !item.contentDetails) {
    return null;
  }

  return {
    title: item.snippet.title ?? "Untitled playlist",
    thumbnail: bestThumbnail(item.snippet.thumbnails),
    videoCount: item.contentDetails.itemCount ?? 0,
  };
}

export async function fetchVideo(videoId: string): Promise<YouTubeVideo | null> {
  const reservation = await youtubeQuotaManager.reserveQuota(youtubeQuotaManager.estimateVideoReadUnits(1));

  const metadataObservedAt = new Date().toISOString();
  const response = await executeGoogleRequest(reservation, () =>
    youtube.videos.list({
      id: [videoId],
      part: ["snippet", "contentDetails"],
    }, { timeout: 15_000, retry: false }),
  );

  await youtubeQuotaManager.reconcileReservation(reservation, 1);

  const video = response.data.items?.[0];
  if (video?.id !== videoId || !video.snippet || !video.contentDetails?.duration) {
    return null;
  }

  return {
    metadataObservedAt,
    youtubeVideoId: video.id,
    title: video.snippet.title ?? "Untitled video",
    url: `https://www.youtube.com/watch?v=${video.id}`,
    thumbnail: bestThumbnail(video.snippet.thumbnails),
    channelTitle: video.snippet.channelTitle ?? null,
    duration: calculateDuration(video.contentDetails.duration),
  };
}

async function playlistRequest<T>(operation: string, request: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const reservation = await youtubeQuotaManager.reserveQuota({ operation, units: 1 });
  signal?.throwIfAborted();
  return executeGoogleRequest(reservation, request);
}

export type PlaylistPageItem = { youtubeVideoId: string; position: number | null };

export async function fetchPlaylistPage(playlistId: string, token?: string, signal?: AbortSignal) {
  const response = await playlistRequest("youtube.playlistItems.list", () =>
    youtube.playlistItems.list({
      part: ["snippet", "contentDetails"], playlistId, pageToken: token, maxResults: 50,
    }, { signal, timeout: 15_000, retry: false }), signal);
  const items = (response.data.items ?? []).flatMap((item): PlaylistPageItem[] => {
    const youtubeVideoId = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
    return youtubeVideoId ? [{ youtubeVideoId, position: item.snippet?.position ?? null }] : [];
  });
  return { items, nextToken: response.data.nextPageToken || null };
}

export async function fetchPlaylistPageDetails(
  items: PlaylistPageItem[], previousCount: number, signal?: AbortSignal,
): Promise<YouTubePlaylistVideo[]> {
  if (!items.length) return [];
  const metadataObservedAt = new Date().toISOString();
  const response = await playlistRequest("youtube.videos.list", () =>
    youtube.videos.list({
      id: [...new Set(items.map(item => item.youtubeVideoId))], part: ["snippet", "contentDetails"], maxResults: 50,
    }, { signal, timeout: 15_000, retry: false }), signal);
  const details = new Map((response.data.items ?? []).map(video => [video.id, video]));
  const result: YouTubePlaylistVideo[] = [];
  for (const item of items) {
    const video = details.get(item.youtubeVideoId);
    if (!video?.id || !video.snippet || !video.contentDetails?.duration) continue;
    result.push({
      metadataObservedAt,
      youtubeVideoId: video.id,
      title: video.snippet.title ?? "Untitled video",
      url: `https://www.youtube.com/watch?v=${video.id}`,
      thumbnail: bestThumbnail(video.snippet.thumbnails),
      channelTitle: video.snippet.channelTitle ?? null,
      duration: calculateDuration(video.contentDetails.duration),
      orderIndex: item.position === null ? previousCount + result.length + 1 : item.position + 1,
    });
  }
  return result;
}

export async function fetchAllPlaylistVideos(
  playlistId: string,
  options: FetchPlaylistVideosOptions = {},
): Promise<YouTubePlaylistVideo[]> {
  const allVideos: YouTubePlaylistVideo[] = [];
  const seenPageTokens = new Set<string>();
  let token: string | undefined;
  do {
    const page = await fetchPlaylistPage(playlistId, token, options.signal);
    allVideos.push(...await fetchPlaylistPageDetails(page.items, allVideos.length, options.signal));
    token = page.nextToken ?? undefined;
    if (token) {
      if (seenPageTokens.has(token)) throw new ApplicationError("YouTube returned a repeated page. Please retry.", 502, true);
      seenPageTokens.add(token);
    }
  } while (token);
  options.signal?.throwIfAborted();
  return allVideos;
}
