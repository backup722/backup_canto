import { ApplicationError } from "../errors/application.error.js";
import { PlaylistSyncError } from "./playlist-sync.error.js";
import { upstreamStatus } from "./playlist-sync-checkpoint.service.js";
import { getNextPacificMidnight } from "./quota/pacific-time.js";

export class YouTubeQuotaExhausted extends ApplicationError {}

export function playlistRetryDelay(error: unknown, retryCount: number, now = new Date(), random = Math.random()) {
  if (retryCount >= 4) return null;
  if (error instanceof YouTubeQuotaExhausted) {
    return Math.ceil((getNextPacificMidnight(now).getTime() - now.getTime()) / 1_000) + 1;
  }
  const status = upstreamStatus(error);
  const cause = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  const transientCodes: unknown[] = [429, 500, 502, 503, 504, "ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ECONNREFUSED"];
  const transient = transientCodes.includes(status) || transientCodes.includes(cause) ||
    (error instanceof PlaylistSyncError && [409, 503, 504].includes(error.statusCode));
  if (!transient) return null;
  const headers = (error as { response?: { headers?: { get?: (key: string) => string | null; "retry-after"?: string } } } | null)?.response?.headers;
  const hint = headers?.get?.("retry-after") ?? headers?.["retry-after"];
  const providerSeconds = !hint ? 0 : /^\d+$/.test(hint) ? Number(hint) : (Date.parse(hint) - now.getTime()) / 1_000;
  if (providerSeconds > 86_400) return null;
  return Math.ceil(Math.max(1, (0.5 + random) * 2 ** (retryCount + 1), providerSeconds || 0));
}
