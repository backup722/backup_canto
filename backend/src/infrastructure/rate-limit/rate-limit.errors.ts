import { ApplicationError } from "../../errors/application.error.js";
import type { RateLimitRejection } from "./rate-limit.types.js";

export class RateLimitExceededError extends ApplicationError {
  readonly retryAfterSeconds: number;
  readonly details: RateLimitRejection;

  constructor(details: RateLimitRejection) {
    super("Too many requests. Please retry later.", 429, true);
    this.retryAfterSeconds = details.retryAfterSeconds;
    this.details = details;
  }
}
