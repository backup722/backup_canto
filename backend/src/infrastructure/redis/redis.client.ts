import { observability } from "../../observability/runtime.js";
import { Redis } from "ioredis";
import { environment } from "../../config/environment.js";

if (!environment.redisUrl) {
  throw new Error("REDIS_URL is not configured");
}

export const redis = new Redis(environment.redisUrl, {
  enableOfflineQueue: false,
  maxRetriesPerRequest: null,
});

redis.on("error", () => observability.logger.error({ event: "redis.error" }));
