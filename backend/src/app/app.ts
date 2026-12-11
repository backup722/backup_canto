import { createReadinessHandler } from "./readiness.js";
import { redis } from "../infrastructure/redis/redis.client.js";
import { observability } from "../observability/runtime.js";
import prisma from "../config/database.js";
import { createClerkLifecycleRouter } from "../modules/authentication/clerk-lifecycle.routes.js";
import { createClerkLifecycleRepository } from "../modules/authentication/clerk-lifecycle.repository.js";
import cors from "cors";
import express from "express";
import { environment } from "../config/environment.js";
import { jsonBodyMiddleware } from "../middleware/json-body.middleware.js";
import { errorMiddleware } from "../middleware/error.middleware.js";
import authenticationRouter from "../modules/authentication/authentication.routes.js";
import notesRouter from "../modules/notes/note.routes.js";
import playlistRouter from "../modules/playlists/playlist.routes.js";
import videoRouter from "../modules/videos/video.routes.js";
import { createClipRouter } from "../modules/clips/clip.routes.js";
import { createClipRepository } from "../modules/clips/clip.repository.js";
import { authenticationMiddleware } from "../middleware/authentication.middleware.js";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware.js";
import { rateLimitConfigs } from "../config/rate-limit.config.js";

export function createApp(isStopping: () => boolean = () => false): express.Express {
  const app = express();

  app.use(observability.http);
  app.use(
    cors({
      origin: environment.frontendUrl ?? false,
      exposedHeaders: ["X-Request-Id", "Retry-After"],
    }),
  );
  app.get("/readyz", createReadinessHandler({
    isStopping,
    database: async () => { await prisma.$queryRaw`SELECT 1`; return true; },
    cache: async () => redis.status === "ready" && (await redis.ping()) === "PONG",
  }));
  app.use((_request, response, next) => {
    if (!isStopping()) return next();
    response.setHeader("Connection", "close");
    response.setHeader("Cache-Control", "no-store");
    return response.status(503).json({ success: false, error: true, code: "SERVER_SHUTTING_DOWN", message: "Server is shutting down" });
  });
  if (environment.clerkLifecycle.enabled) {
    app.use("/api/webhooks/clerk", createClerkLifecycleRouter(environment.clerkLifecycle, createClerkLifecycleRepository(prisma)));
  }
  app.use(jsonBodyMiddleware);

  app.use("/api/auth", authenticationRouter);
  app.use("/api/playlists", playlistRouter);
  app.use("/api/video", videoRouter);
  app.use("/api/note", notesRouter);
  app.use("/api/clips", createClipRouter(createClipRepository(prisma), {
    authenticate: authenticationMiddleware,
    readLimit: rateLimitMiddleware(rateLimitConfigs.normalApi),
    writeLimit: rateLimitMiddleware(rateLimitConfigs.clipMutation),
  }));

  app.get("/", (request, response) => {
    response.status(200).send("Welcome to the Canto API");
  });

  app.use(errorMiddleware);

  return app;
}
