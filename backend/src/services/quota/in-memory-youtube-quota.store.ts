import { getNextPacificMidnight } from "./pacific-time.js";
import type { YouTubeQuotaReservation, YouTubeQuotaUsage, YouTubeQuotaUsageStore } from "./youtube-quota.types.js";

interface QuotaState {
  limit: number;
  resetAt: number;
  consumed: number;
  exhausted: boolean;
}

export class InMemoryYouTubeQuotaStore implements YouTubeQuotaUsageStore {
  private state: QuotaState;

  constructor(private readonly dailyLimitUnits: number) {
    this.state = {
      limit: dailyLimitUnits,
      resetAt: getNextPacificMidnight().getTime(),
      consumed: 0,
      exhausted: false,
    };
  }

  private ensureCurrent(): void {
    if (this.state.resetAt <= Date.now()) {
      this.state = {
        limit: this.dailyLimitUnits,
        resetAt: getNextPacificMidnight().getTime(),
        consumed: 0,
        exhausted: false,
      };
    }
  }

  async getUsage(): Promise<YouTubeQuotaUsage> {
    this.ensureCurrent();
    return this.toUsage(this.state);
  }

  async reserveUnits(units: number): Promise<YouTubeQuotaReservation | null> {
    this.ensureCurrent();
    const normalizedUnits = Math.max(0, units);
    const remaining = this.state.limit - this.state.consumed;

    if (remaining < normalizedUnits) {
      return null;
    }

    this.state.consumed += normalizedUnits;

    return {
      reservedUnits: normalizedUnits,
      remainingUnits: this.state.limit - this.state.consumed,
      consumedUnits: this.state.consumed,
      resetAt: new Date(this.state.resetAt),
    };
  }

  async reconcileReservation(
    reservation: YouTubeQuotaReservation,
    actualUnits: number,
  ): Promise<YouTubeQuotaUsage> {
    this.ensureCurrent();

    if (this.state.resetAt !== reservation.resetAt.getTime() || this.state.exhausted) {
      return this.toUsage(this.state);
    }

    const delta = Math.max(0, actualUnits) - reservation.reservedUnits;
    this.state.consumed = Math.min(
      this.state.limit,
      Math.max(0, this.state.consumed + delta),
    );

    return this.toUsage(this.state);
  }

  async markExhausted(reservation: YouTubeQuotaReservation): Promise<void> {
    this.ensureCurrent();
    if (this.state.resetAt !== reservation.resetAt.getTime()) return;
    this.state.consumed = this.state.limit;
    this.state.exhausted = true;
  }

  private toUsage(state: QuotaState): YouTubeQuotaUsage {
    return {
      dailyLimitUnits: state.limit,
      remainingUnits: Math.max(0, state.limit - state.consumed),
      usedUnits: state.consumed,
      resetAt: new Date(state.resetAt),
    };
  }
}
