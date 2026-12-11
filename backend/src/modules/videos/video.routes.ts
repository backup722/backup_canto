import { Router } from "express";
import { environment } from "../../config/environment.js";
import { enqueuePlaylistSync, getPlaylistSyncJob, validateSyncJobPlaylist } from "./playlist-sync-job.controller.js";
import { authenticationMiddleware } from "../../middleware/authentication.middleware.js";
import { findUserPlaylist } from "../../middleware/playlist.middleware.js";
import { rateLimitMiddleware } from "../../middleware/rate-limit.middleware.js";
import { validateBody, videoUrlSchema, videoCompletionSchema, standaloneVideoCompletionSchema, videoExclusionSchema } from "../../middleware/validation.middleware.js";
import { rateLimitConfigs } from "../../config/rate-limit.config.js";
import {
  fetchVideosFromPlaylistDbController,
  addStandaloneVideoController,
  getStandaloneVideoReceiptController,
  listStandaloneVideosController,
  toggleStandaloneVideoController,
  syncPlaylistVideosController,
  setVideoExclusionController,
  toggleVideoStatusController,
} from "./video.controller.js";

const normalApiRateLimit = rateLimitMiddleware(rateLimitConfigs.normalApi);
const videoToggleRateLimit = rateLimitMiddleware(rateLimitConfigs.videoToggle);

const router = Router();

if (environment.playlistSyncQueueEnabled) {
  const base = "/playlist/:playlistId/sync-jobs";
  const guard = [authenticationMiddleware, normalApiRateLimit, validateSyncJobPlaylist, findUserPlaylist];
  router.post(base, ...guard, enqueuePlaylistSync);
  router.get(`${base}/:jobId`, ...guard, getPlaylistSyncJob);
}

router.post(
  "/standalone",
  authenticationMiddleware,
  normalApiRateLimit,
  validateBody(videoUrlSchema),
  addStandaloneVideoController,
);
router.get("/standalone/imports/:receiptId", authenticationMiddleware, normalApiRateLimit, getStandaloneVideoReceiptController);
router.get("/standalone", authenticationMiddleware, normalApiRateLimit, listStandaloneVideosController);
router.patch(
  "/standalone/:videoId",
  authenticationMiddleware,
  videoToggleRateLimit,
  validateBody(standaloneVideoCompletionSchema),
  toggleStandaloneVideoController,
);
router.post(
  "/playlist/:playlistId/sync",
  authenticationMiddleware,
  normalApiRateLimit,
  syncPlaylistVideosController,
);
router.get(
  "/playlist/:playlistId/db",
  authenticationMiddleware,
  normalApiRateLimit,
  findUserPlaylist,
  fetchVideosFromPlaylistDbController,
);
router.patch(
  "/:playlistId/video/:videoId/",
  authenticationMiddleware,
  videoToggleRateLimit,
  validateBody(videoCompletionSchema),
  toggleVideoStatusController,
);
router.patch(
  "/exclusion/:playlistId/video/:videoId",
  authenticationMiddleware,
  videoToggleRateLimit,
  findUserPlaylist,
  validateBody(videoExclusionSchema),
  setVideoExclusionController,
);

export default router;
