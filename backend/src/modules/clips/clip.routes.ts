import { Router, type Request, type RequestHandler } from "express";
import type { z } from "zod";
import { ApplicationError } from "../../errors/application.error.js";
import { validateBody } from "../../middleware/validation.middleware.js";
import { getRequiredParam } from "../../utils/request-params.js";
import { parsePlaylistId, parseVideoId } from "../../utils/youtube-input.js";
import { clipCreateSchema, clipDeleteSchema, clipUpdateSchema, type ClipScope } from "./clip.contract.js";
import type { createClipRepository } from "./clip.repository.js";

function scopeOf(request: Request, playlist: boolean): ClipScope {
  if (!request.userId) throw new ApplicationError("No User Found, Please Login", 401, true);
  const videoId = getRequiredParam(request, "videoId");
  const playlistId = playlist ? getRequiredParam(request, "playlistId") : undefined;
  if (parseVideoId(videoId) !== videoId || (playlistId !== undefined && parsePlaylistId(playlistId) !== playlistId)) {
    throw new ApplicationError("Invalid video entry identifier", 400, true);
  }
  return { userId: request.userId, videoId, playlistId };
}

function clipIdOf(request: Request) {
  const clipId = getRequiredParam(request, "clipId");
  if (!/^c[a-z0-9]{24}$/.test(clipId)) throw new ApplicationError("Video entry or clip not found", 404, true);
  return clipId;
}

export function createClipRouter(repository: ReturnType<typeof createClipRepository>, guards: {
  authenticate: RequestHandler;
  readLimit: RequestHandler;
  writeLimit: RequestHandler;
}) {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  for (const [base, playlist] of [["/playlist/:playlistId/video/:videoId", true], ["/standalone/:videoId", false]] as const) {
    router.get(base, guards.authenticate, guards.readLimit, async (request, response) => {
      const list = await repository.list(scopeOf(request, playlist));
      response.json({ success: true, ...list });
    });
    router.post(base, guards.authenticate, guards.writeLimit, validateBody(clipCreateSchema), async (request, response) => {
      const data = await repository.mutate(scopeOf(request, playlist), { ...(request.body as z.infer<typeof clipCreateSchema>), kind: "create" });
      response.json({ success: true, data });
    });
    router.patch(`${base}/:clipId`, guards.authenticate, guards.writeLimit, validateBody(clipUpdateSchema), async (request, response) => {
      const data = await repository.mutate(scopeOf(request, playlist), {
        ...(request.body as z.infer<typeof clipUpdateSchema>), kind: "update", clipId: clipIdOf(request),
      });
      response.json({ success: true, data });
    });
    router.delete(`${base}/:clipId`, guards.authenticate, guards.writeLimit, validateBody(clipDeleteSchema), async (request, response) => {
      const data = await repository.mutate(scopeOf(request, playlist), {
        ...(request.body as z.infer<typeof clipDeleteSchema>), kind: "delete", clipId: clipIdOf(request),
      });
      response.json({ success: true, data });
    });
  }
  return router;
}
