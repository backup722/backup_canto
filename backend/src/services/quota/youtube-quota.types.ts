export interface YouTubeQuotaUsage {
  readonly usedUnits: number;
  readonly remainingUnits: number;
  readonly dailyLimitUnits: number;
  readonly resetAt: Date;
}

export interface YouTubeQuotaEstimate {
  readonly units: number;
  readonly operation: string;
}

export interface YouTubeQuotaReservation {
  readonly reservedUnits: number;
  readonly remainingUnits: number;
  readonly consumedUnits: number;
  readonly resetAt: Date;
}

export interface YouTubeQuotaUsageStore {
  getUsage(): Promise<YouTubeQuotaUsage>;
  reserveUnits(units: number): Promise<YouTubeQuotaReservation | null>;
  reconcileReservation(reservation: YouTubeQuotaReservation, actualUnits: number): Promise<YouTubeQuotaUsage>;
  markExhausted(reservation: YouTubeQuotaReservation): Promise<void>;
}
