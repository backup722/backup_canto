export interface FixedWindowConfig {
  readonly points: number;
  readonly durationSeconds: number;
  readonly keyPrefix: string;
  readonly blockDurationSeconds: number;
}

export interface BurstLimiterConfig {
  readonly sustained: FixedWindowConfig;
  readonly burst: FixedWindowConfig;
}

export interface CooldownConfig {
  readonly delaysSeconds: readonly number[];
  readonly terminalBlockSeconds: number;
}

export type RateLimitDimension = "ip" | "userId" | "email";

export interface RateLimitIdentity {
  readonly ip?: string;
  readonly userId?: string;
  readonly email?: string;
}

export interface EndpointRateLimitConfig {
  readonly name: string;
  readonly algorithm: "fixed-window" | "bursty";
  readonly keyDimensions: readonly RateLimitDimension[];
  readonly fixedWindow?: FixedWindowConfig;
  readonly burst?: BurstLimiterConfig;
  readonly cooldown?: CooldownConfig;
}

export interface RateLimitRejection {
  readonly code: "RATE_LIMIT_EXCEEDED";
  readonly name: string;
  readonly scope: string;
  readonly retryAfterSeconds: number;
  readonly remainingPoints: number;
}
