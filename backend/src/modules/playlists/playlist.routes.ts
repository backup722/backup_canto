import { Router } from "express";
import { authenticationMiddleware } from "../../middleware/authentication.middleware.js";
import { playlistUrlSchema, validateBody } from "../../middleware/validation.middleware.js";
import { rateLimitMiddleware } from "../../middleware/rate-limit.middleware.js";
import { rateLimitConfigs } from "../../config/rate-limit.config.js";
import {
  deletePlaylistController,
  fetchPlaylistInfoController,
  fetchPlaylistsFromDbController,
  getSinglePlaylistController,
  undoDeletePlaylistController,
} from "./playlist.controller.js";

const normalApiRateLimit = rateLimitMiddleware(rateLimitConfigs.normalApi);
const playlistImportRateLimit = rateLimitMiddleware(rateLimitConfigs.playlistImport);
const deleteRateLimit = rateLimitMiddleware(rateLimitConfigs.deleteOperation);
const mutationRateLimit = rateLimitMiddleware(rateLimitConfigs.mutation);

const router = Router();

router.post(
  "/fetchPlaylistInfo",
  authenticationMiddleware,
  validateBody(playlistUrlSchema),
  playlistImportRateLimit,
  fetchPlaylistInfoController,
);
router.get("/fetchPlaylistDB", authenticationMiddleware, normalApiRateLimit, fetchPlaylistsFromDbController);
router.get("/:playlistId", authenticationMiddleware, normalApiRateLimit, getSinglePlaylistController);
router.patch("/delete-playlist/:playlistId", authenticationMiddleware, deleteRateLimit, deletePlaylistController);
router.patch("/undo-delete-playlist/:playlistId", authenticationMiddleware, mutationRateLimit, undoDeletePlaylistController);

export default router;
