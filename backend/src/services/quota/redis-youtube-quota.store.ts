import { Redis } from "ioredis";
import { environment } from "../../config/environment.js";
import { ApplicationError } from "../../errors/application.error.js";
import { getNextPacificMidnight } from "./pacific-time.js";
import type { YouTubeQuotaReservation, YouTubeQuotaUsage, YouTubeQuotaUsageStore } from "./youtube-quota.types.js";

const currentQuotaKey = "youtube:currentQuota";

const reserveQuotaScript = `
local key = KEYS[1]
local units = tonumber(ARGV[1])
local dailyLimit = tonumber(ARGV[2])
local resetAt = tonumber(ARGV[3])
local clock = redis.call("TIME")
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)

local currentReset = tonumber(redis.call("HGET", key, "reset") or "0")
if currentReset <= now then
  if resetAt <= now then
    return {-1, 0, 0, resetAt}
  end
  redis.call("HSET", key, "limit", dailyLimit, "reset", resetAt, "consumed", 0, "exhausted", 0)
  currentReset = resetAt
  redis.call("PEXPIREAT", key, currentReset)
end

local limit = tonumber(redis.call("HGET", key, "limit") or dailyLimit)
local consumed = tonumber(redis.call("HGET", key, "consumed") or "0")
local remaining = limit - consumed

if remaining < units then
  return {0, remaining, consumed, currentReset}
end

consumed = consumed + units
remaining = limit - consumed

redis.call("HSET", key, "consumed", consumed)
redis.call("PEXPIREAT", key, currentReset)

return {1, remaining, consumed, currentReset}
`;

const reconcileQuotaScript = `
local key = KEYS[1]
local reservedUnits = tonumber(ARGV[1])
local actualUnits = tonumber(ARGV[2])
local reservationResetAt = tonumber(ARGV[3])
local dailyLimit = tonumber(ARGV[4])

local currentReset = tonumber(redis.call("HGET", key, "reset") or "0")
if currentReset ~= reservationResetAt then
  local limit = tonumber(redis.call("HGET", key, "limit") or dailyLimit)
  local consumed = tonumber(redis.call("HGET", key, "consumed") or "0")
  return {limit, limit - consumed, consumed, currentReset}
end

local limit = tonumber(redis.call("HGET", key, "limit") or dailyLimit)
local consumed = tonumber(redis.call("HGET", key, "consumed") or "0")
if redis.call("HGET", key, "exhausted") == "1" then
  return {limit, 0, limit, currentReset}
end
local delta = actualUnits - reservedUnits

consumed = consumed + delta
if consumed < 0 then
  consumed = 0
end
if consumed > limit then
  consumed = limit
end

redis.call("HSET", key, "limit", limit, "reset", reservationResetAt, "consumed", consumed)
redis.call("PEXPIREAT", key, currentReset)

return {limit, limit - consumed, consumed, reservationResetAt}
`;

const exhaustQuotaScript = `
local key = KEYS[1]
local reservationResetAt = tonumber(ARGV[1])
local dailyLimit = tonumber(ARGV[2])
local clock = redis.call("TIME")
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local currentReset = tonumber(redis.call("HGET", key, "reset") or "0")

if reservationResetAt <= now or (currentReset > now and currentReset ~= reservationResetAt) then
  return 0
end

redis.call("HSET", key, "limit", dailyLimit, "reset", reservationResetAt, "consumed", dailyLimit, "exhausted", 1)
redis.call("PEXPIREAT", key, reservationResetAt)
return 1
`;

interface QuotaHash {
  readonly limit: number;
  readonly resetAtMs: number;
  readonly consumed: number;
}

export class RedisYouTubeQuotaStore implements YouTubeQuotaUsageStore {
  private readonly redis: Pick<Redis, "eval" | "hmget">;
  private readonly ownedRedis?: Redis;

  constructor(private readonly dailyLimitUnits: number, redis?: Pick<Redis, "eval" | "hmget">) {
    if (redis) {
      this.redis = redis;
      return;
    }
    if (!environment.redisUrl) {
      throw new Error("Missing required environment variable: REDIS_URL");
    }

    this.redis = this.ownedRedis = new Redis(environment.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
    });
  }

  close(): void {
    this.ownedRedis?.disconnect();
  }

  async getUsage(): Promise<YouTubeQuotaUsage> {
    await this.ensureCurrentQuotaExists();

    const quota = await this.readQuotaHash();
    return this.toUsage(quota);
  }

  async reserveUnits(units: number): Promise<YouTubeQuotaReservation | null> {
    const normalizedUnits = Math.max(0, units);
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await this.redis.eval(
        reserveQuotaScript,
        1,
        currentQuotaKey,
        String(normalizedUnits),
        String(this.dailyLimitUnits),
        String(getNextPacificMidnight().getTime()),
      );
      const [reserved, remainingUnits, consumedUnits, resetAtMs] = this.parseNumberArray(result, 4);
      if (reserved === -1) continue;
      if (reserved !== 1 || remainingUnits === undefined || consumedUnits === undefined || resetAtMs === undefined) {
        return null;
      }
      return { reservedUnits: normalizedUnits, remainingUnits, consumedUnits, resetAt: new Date(resetAtMs) };
    }
    throw new ApplicationError("YouTube quota period changed. Please retry.", 503, true);
  }

  async reconcileReservation(
    reservation: YouTubeQuotaReservation,
    actualUnits: number,
  ): Promise<YouTubeQuotaUsage> {
    const result = await this.redis.eval(
      reconcileQuotaScript,
      1,
      currentQuotaKey,
      String(reservation.reservedUnits),
      String(Math.max(0, actualUnits)),
      String(reservation.resetAt.getTime()),
      String(this.dailyLimitUnits),
    );
    const [limit, remainingUnits, consumedUnits, resetAtMs] = this.parseNumberArray(result, 4);

    return {
      dailyLimitUnits: limit ?? this.dailyLimitUnits,
      remainingUnits: remainingUnits ?? this.dailyLimitUnits,
      usedUnits: consumedUnits ?? 0,
      resetAt: new Date(resetAtMs || getNextPacificMidnight().getTime()),
    };
  }

  async markExhausted(reservation: YouTubeQuotaReservation): Promise<void> {
    await this.redis.eval(exhaustQuotaScript, 1, currentQuotaKey,
      String(reservation.resetAt.getTime()), String(this.dailyLimitUnits));
  }

  private async ensureCurrentQuotaExists(): Promise<void> {
    await this.reserveUnits(0);
  }

  private async readQuotaHash(): Promise<QuotaHash> {
    const [limit, reset, consumed] = await this.redis.hmget(currentQuotaKey, "limit", "reset", "consumed");

    return {
      limit: limit ? Number(limit) : this.dailyLimitUnits,
      resetAtMs: reset ? Number(reset) : getNextPacificMidnight().getTime(),
      consumed: consumed ? Number(consumed) : 0,
    };
  }

  private toUsage(quota: QuotaHash): YouTubeQuotaUsage {
    return {
      dailyLimitUnits: quota.limit,
      remainingUnits: Math.max(0, quota.limit - quota.consumed),
      usedUnits: quota.consumed,
      resetAt: new Date(quota.resetAtMs),
    };
  }

  private parseNumberArray(value: unknown, expectedLength: number): number[] {
    if (!Array.isArray(value) || value.length !== expectedLength) {
      throw new Error("Unexpected Redis quota script response");
    }

    return value.map((item) => {
      if (typeof item === "number") {
        return item;
      }

      if (typeof item === "string") {
        return Number(item);
      }

      throw new Error("Unexpected Redis quota script value");
    });
  }
}

export { currentQuotaKey };
