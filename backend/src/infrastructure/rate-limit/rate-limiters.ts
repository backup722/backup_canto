import { BurstyRateLimiter, RateLimiterRedis } from "rate-limiter-flexible";
import { redis } from "../redis/redis.client.js";
import type { BurstLimiterConfig, FixedWindowConfig } from "./rate-limit.types.js";

export type RateLimiter = RateLimiterRedis | BurstyRateLimiter;

export function createFixedWindowLimiter(config: FixedWindowConfig): RateLimiterRedis {
  return new RateLimiterRedis({
    storeClient: redis,
    points: config.points,
    duration: config.durationSeconds,
    keyPrefix: config.keyPrefix,
    blockDuration: config.blockDurationSeconds,
    rejectIfRedisNotReady: true,
  });
}

export function createBurstyLimiter(config: BurstLimiterConfig): BurstyRateLimiter {
  const sustainedLimiter = createFixedWindowLimiter(config.sustained);
  const burstLimiter = createFixedWindowLimiter(config.burst);

  return new BurstyRateLimiter(sustainedLimiter, burstLimiter);
}
