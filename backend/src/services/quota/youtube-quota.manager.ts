import { YouTubeQuotaExhausted } from "../playlist-sync-retry.service.js";
import { RedisYouTubeQuotaStore } from "./redis-youtube-quota.store.js";
import { InMemoryYouTubeQuotaStore } from "./in-memory-youtube-quota.store.js";
import { environment } from "../../config/environment.js";
import {
  getMillisecondsUntilNextPacificMidnight,
} from "./pacific-time.js";
import type {
  YouTubeQuotaEstimate,
  YouTubeQuotaReservation,
  YouTubeQuotaUsage,
  YouTubeQuotaUsageStore,
} from "./youtube-quota.types.js";

const dailyLimitUnits = 10_000;
const youtubeBatchSize = 50;

function formatDuration(milliseconds: number): string {
  const totalMinutes = Math.ceil(milliseconds / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }

  return `${hours} hour${hours === 1 ? "" : "s"} ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

export class YouTubeQuotaManager {
  constructor(private readonly usageStore: YouTubeQuotaUsageStore) {}

  getDailyLimitUnits(): number {
    return dailyLimitUnits;
  }

  estimatePlaylistReadUnits(playlistCount: number): YouTubeQuotaEstimate {
    return {
      operation: "youtube.playlists.list",
      units: Math.ceil(Math.max(playlistCount, 1) / youtubeBatchSize),
    };
  }

  estimateVideoReadUnits(videoCount: number): YouTubeQuotaEstimate {
    return {
      operation: "youtube.videos.list",
      units: Math.ceil(Math.max(videoCount, 1) / youtubeBatchSize),
    };
  }

  async getUsage(): Promise<YouTubeQuotaUsage> {
    return this.usageStore.getUsage();
  }

  async reserveQuota(estimate: YouTubeQuotaEstimate): Promise<YouTubeQuotaReservation> {
    const reservation = await this.usageStore.reserveUnits(estimate.units);

    if (!reservation) {
      throw this.createQuotaExhaustedError();
    }

    return reservation;
  }

  async reconcileReservation(
    reservation: YouTubeQuotaReservation,
    actualUnits: number,
  ): Promise<YouTubeQuotaUsage> {
    return this.usageStore.reconcileReservation(reservation, actualUnits);
  }

  async markExhausted(reservation: YouTubeQuotaReservation): Promise<void> {
    await this.usageStore.markExhausted(reservation);
  }

  createQuotaExhaustedError(): YouTubeQuotaExhausted {
    const retryAfter = formatDuration(getMillisecondsUntilNextPacificMidnight());

    return new YouTubeQuotaExhausted(`YouTube daily quota exhausted. Please try again after ${retryAfter}.`, 429, true);
  }
}

const quotaStore = environment.redisUrl
  ? new RedisYouTubeQuotaStore(dailyLimitUnits)
  : new InMemoryYouTubeQuotaStore(dailyLimitUnits);

export function closeYouTubeQuotaStore(): void {
  if (quotaStore instanceof RedisYouTubeQuotaStore) quotaStore.close();
}

export const youtubeQuotaManager = new YouTubeQuotaManager(quotaStore);
