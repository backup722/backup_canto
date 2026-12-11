import { RateLimiterRes } from "rate-limiter-flexible";
import { ApplicationError } from "../../errors/application.error.js";
import { RateLimitExceededError } from "./rate-limit.errors.js";
import { buildCooldownKey, buildRateLimitKey, getRateLimitIdentityValue } from "./rate-limit.keys.js";
import { createBurstyLimiter, createFixedWindowLimiter, type RateLimiter } from "./rate-limiters.js";
import { cooldownService } from "./cooldown.service.js";
import type { EndpointRateLimitConfig, RateLimitIdentity, RateLimitRejection } from "./rate-limit.types.js";

const limiterCache = new Map<string, RateLimiter>();

function getRetryAfterSeconds(rejection: RateLimiterRes): number {
  return Math.max(1, Math.ceil(rejection.msBeforeNext / 1000));
}

function getLimiter(config: EndpointRateLimitConfig): RateLimiter {
  const cachedLimiter = limiterCache.get(config.name);

  if (cachedLimiter) {
    return cachedLimiter;
  }

  if (config.algorithm === "fixed-window") {
    if (!config.fixedWindow) {
      throw new ApplicationError(`Missing fixed-window limiter config for ${config.name}`, 500, false);
    }

    const limiter = createFixedWindowLimiter(config.fixedWindow);
    limiterCache.set(config.name, limiter);
    return limiter;
  }

  if (!config.burst) {
    throw new ApplicationError(`Missing burst limiter config for ${config.name}`, 500, false);
  }

  const limiter = createBurstyLimiter(config.burst);
  limiterCache.set(config.name, limiter);
  return limiter;
}

function isRateLimiterRes(error: unknown): error is RateLimiterRes {
  return error instanceof RateLimiterRes;
}

export class RateLimitService {
  async consume(config: EndpointRateLimitConfig, identity: RateLimitIdentity): Promise<void> {
    const limiter = getLimiter(config);
    let consumedAtLeastOneDimension = false;

    for (const dimension of config.keyDimensions) {
      const value = getRateLimitIdentityValue(identity, dimension);

      if (!value) {
        continue;
      }

      consumedAtLeastOneDimension = true;
      const limiterKey = buildRateLimitKey({
        name: config.name,
        dimension,
        value,
      });

      if (config.cooldown) {
        const cooldownKey = buildCooldownKey({
          name: config.name,
          dimension,
          value,
        });
        const cooldownRetryAfterSeconds = await cooldownService.getRetryAfterSeconds(cooldownKey);

        if (cooldownRetryAfterSeconds > 0) {
          throw new RateLimitExceededError(this.createRejection({
            config,
            scope: dimension,
            retryAfterSeconds: cooldownRetryAfterSeconds,
            remainingPoints: 0,
          }));
        }
      }

      try {
        await limiter.consume(limiterKey);
      } catch (error) {
        if (!isRateLimiterRes(error)) {
          throw error;
        }

        const retryAfterSeconds = config.cooldown
          ? await cooldownService.registerViolation(
              buildCooldownKey({
                name: config.name,
                dimension,
                value,
              }),
              config.cooldown,
              getRetryAfterSeconds(error),
            )
          : getRetryAfterSeconds(error);

        throw new RateLimitExceededError(this.createRejection({
          config,
          scope: dimension,
          retryAfterSeconds,
          remainingPoints: error.remainingPoints,
        }));
      }
    }

    if (!consumedAtLeastOneDimension) {
      throw new ApplicationError(`Rate limit identity is missing for ${config.name}`, 500, false);
    }
  }

  private createRejection(input: {
    readonly config: EndpointRateLimitConfig;
    readonly scope: string;
    readonly retryAfterSeconds: number;
    readonly remainingPoints: number;
  }): RateLimitRejection {
    return {
      code: "RATE_LIMIT_EXCEEDED",
      name: input.config.name,
      scope: input.scope,
      retryAfterSeconds: input.retryAfterSeconds,
      remainingPoints: input.remainingPoints,
    };
  }
}

export const rateLimitService = new RateLimitService();
