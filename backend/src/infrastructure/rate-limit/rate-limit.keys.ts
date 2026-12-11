import type { RateLimitDimension, RateLimitIdentity } from "./rate-limit.types.js";

function sanitizeKeyPart(value: string): string {
  return value.trim().toLowerCase().replaceAll(/\s+/g, "_").replaceAll(/[^a-z0-9@._:-]/g, "");
}

export function getRateLimitIdentityValue(identity: RateLimitIdentity, dimension: RateLimitDimension): string | null {
  const value = identity[dimension];

  if (!value) {
    return null;
  }

  return sanitizeKeyPart(value);
}

export function buildRateLimitKey(input: {
  readonly name: string;
  readonly dimension: RateLimitDimension;
  readonly value: string;
}): string {
  return `${input.name}:${input.dimension}:${input.value}`;
}

export function buildCooldownKey(input: {
  readonly name: string;
  readonly dimension: RateLimitDimension;
  readonly value: string;
}): string {
  return `rl:cooldown:${input.name}:${input.dimension}:${input.value}`;
}
