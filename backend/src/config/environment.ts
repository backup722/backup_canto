import "dotenv/config";
import { readClerkLifecycleConfig } from "./clerk-lifecycle.config.js";
import { exactOrigin, readAuthConfig } from "./auth.config.js";

export function readShutdownTimeout(value: string | undefined): number {
  const milliseconds = Number(value ?? "120000");
  if (!Number.isInteger(milliseconds) || milliseconds < 1 || milliseconds > 2_147_483_647) {
    throw new Error("Invalid SHUTDOWN_TIMEOUT_MS");
  }
  return milliseconds;
}

let auth: ReturnType<typeof readAuthConfig> | undefined;

export const environment = {
  get auth() { return auth ??= readAuthConfig(process.env); },
  clerkLifecycle: readClerkLifecycleConfig(process.env),
  nodeEnv: process.env.NODE_ENV,
  port: Number(process.env.PORT),
  shutdownTimeoutMs: readShutdownTimeout(process.env.SHUTDOWN_TIMEOUT_MS),
  frontendUrl: process.env.FRONTEND_URL === undefined ? undefined : exactOrigin(process.env.FRONTEND_URL, true),
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL,
  standaloneVideoImportEnabled: process.env.STANDALONE_VIDEO_IMPORT_ENABLED === "true",
  standaloneVideoWorkerEnabled: process.env.STANDALONE_VIDEO_WORKER_ENABLED === "true",
  playlistSyncAdmissionEnabled: process.env.PLAYLIST_SYNC_ADMISSION_ENABLED !== "false",
  playlistSyncRunsEnabled: process.env.PLAYLIST_SYNC_RUNS_ENABLED === "true",
  playlistSyncQueueEnabled: process.env.PLAYLIST_SYNC_QUEUE_ENABLED === "true",
  youtubeApiKey: process.env.YOUTUBE_API_KEY,
};

export function assertEnvironment(): void {
  const missing: string[] = [];

  if (!environment.nodeEnv) missing.push("NODE_ENV");
  if (!process.env.PORT?.trim()) missing.push("PORT");
  if (!environment.frontendUrl) missing.push("FRONTEND_URL");
  if (!environment.redisUrl) missing.push("REDIS_URL");
  if (!environment.databaseUrl) missing.push("DATABASE_URL");
  if (!environment.youtubeApiKey) missing.push("YOUTUBE_API_KEY");

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
  if (!["development", "test", "production"].includes(environment.nodeEnv ?? "")) throw new Error("Invalid NODE_ENV");
  if (!Number.isInteger(environment.port) || environment.port < 1 || environment.port > 65_535) throw new Error("Invalid PORT");
  void environment.auth;
}
