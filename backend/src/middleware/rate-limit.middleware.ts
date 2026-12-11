import type { RequestHandler } from "express";
import { rateLimitService } from "../infrastructure/rate-limit/rate-limit.service.js";
import type { EndpointRateLimitConfig, RateLimitIdentity } from "../infrastructure/rate-limit/rate-limit.types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getStringField(value: unknown, field: string): string | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const fieldValue = value[field];
  return typeof fieldValue === "string" ? fieldValue : undefined;
}

function getRequestEmail(request: Parameters<RequestHandler>[0]): string | undefined {
  return getStringField(request.body, "email") ?? getStringField(request.query, "email");
}

export function rateLimitMiddleware(config: EndpointRateLimitConfig): RequestHandler {
  return async (request, _response, next) => {
    const identity: RateLimitIdentity = {
      ip: request.ip,
      userId: request.userId,
      email: getRequestEmail(request),
    };

    await rateLimitService.consume(config, identity);
    next();
  };
}
