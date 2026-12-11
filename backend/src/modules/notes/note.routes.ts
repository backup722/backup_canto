import { Router } from "express";
import { authenticationMiddleware } from "../../middleware/authentication.middleware.js";
import { noteSchema, validateBody } from "../../middleware/validation.middleware.js";
import { rateLimitMiddleware } from "../../middleware/rate-limit.middleware.js";
import { rateLimitConfigs } from "../../config/rate-limit.config.js";
import { savePlaylistVideoNoteController, saveStandaloneVideoNoteController } from "./note.controller.js";

const noteMutationRateLimit = rateLimitMiddleware(rateLimitConfigs.noteMutation);

const router = Router();

router.post(
  "/:playlistId/video/:videoId/notes",
  authenticationMiddleware,
  noteMutationRateLimit,
  validateBody(noteSchema),
  savePlaylistVideoNoteController,
);

router.post(
  "/standalone/:videoId/notes",
  authenticationMiddleware,
  noteMutationRateLimit,
  validateBody(noteSchema),
  saveStandaloneVideoNoteController,
);

export default router;
