import { environment } from "../../config/environment.js";
import type { Request, Response } from "express";
import { ApplicationError } from "../../errors/application.error.js";
import { getRequiredParam } from "../../utils/request-params.js";
import * as service from "./video.service.js";

function requireUserId(request: Request): string {
  if (!request.userId) {
    throw new ApplicationError("No User Found, Please Login", 401, true);
  }

  return request.userId;
}

export const syncPlaylistVideosController = async (request: Request, response: Response) => {
  const result = await service.syncPlaylistVideos({
    userId: requireUserId(request),
    youtubePlaylistId: getRequiredParam(request, "playlistId"),
  });

  response.status(200).json({
    message: result.sync.status === "cached" ? "Playlist is up to date" : "Playlist Videos Fetched",
    success: true,
    error: false,
    data: result,
  });
};

export const addStandaloneVideoController = async (request: Request, response: Response) => {
  const userId = requireUserId(request);
  const videoUrl = request.body.videoUrl as string;
  response.setHeader("Cache-Control", "no-store");
  if (environment.standaloneVideoImportEnabled && request.body.async === true) {
    const result = await service.admitStandaloneVideo(userId, videoUrl);
    if (result.receiptId) {
      response.locals.receiptId = result.receiptId;
      response.location(`${request.baseUrl}/standalone/imports/${result.receiptId}`)
        .status(202).json({ success: true, error: false, data: { receiptId: result.receiptId } });
      return;
    }
    response.status(200).json({ success: true, error: false, data: result.video });
    return;
  }
  if (request.body.async === true) throw new ApplicationError("Video import is temporarily unavailable", 503, true);
  const video = await service.addStandaloneVideo({ userId, videoUrl });
  response.status(201).json({ success: true, error: false, data: video });
};

export const getStandaloneVideoReceiptController = async (request: Request, response: Response) => {
  response.setHeader("Cache-Control", "no-store");
  const receiptId = getRequiredParam(request, "receiptId");
  const result = await service.getStandaloneVideoReceipt(requireUserId(request), receiptId);
  if (!result) throw new ApplicationError("Video import not found", 404, true);
  response.locals.receiptId = receiptId;
  response.json({ success: true, error: false, data: result });
};

export const listStandaloneVideosController = async (request: Request, response: Response) => {
  response.setHeader("Cache-Control", "no-store");
  const videos = await service.listStandaloneVideos(requireUserId(request));
  response.status(200).json({ success: true, error: false, data: { videosList: videos } });
};

export const toggleStandaloneVideoController = async (request: Request, response: Response) => {
  const isCompleted = await service.toggleStandaloneVideoCompleted({
    userId: requireUserId(request),
    youtubeVideoId: getRequiredParam(request, "videoId"),
    isCompleted: request.body.isCompleted,
  });
  response.status(200).json({ success: true, error: false, data: { isCompleted } });
};

export const fetchVideosFromPlaylistDbController = async (request: Request, response: Response) => {
  response.setHeader("Cache-Control", "no-store");
  if (!request.userPlaylistId) {
    throw new ApplicationError("Playlist not found for this user", 404, true);
  }

  const videos = await service.listPlaylistVideos(request.userPlaylistId);

  response.status(200).json({
    message: "Video Sent",
    error: false,
    success: true,
    data: {
      videosList: videos,
    },
  });
};

export const toggleVideoStatusController = async (request: Request, response: Response) => {
  const isCompleted = await service.toggleVideoCompleted({
    userId: requireUserId(request),
    youtubePlaylistId: getRequiredParam(request, "playlistId"),
    youtubeVideoId: getRequiredParam(request, "videoId"),
    isCompleted: request.body.isCompleted,
  });

  response.status(200).json({
    message: "Video status toggled successfully",
    error: false,
    success: true,
    data: { isCompleted },
  });
};

export const setVideoExclusionController = async (request: Request, response: Response) => {
  const isExcluded = await service.setVideoExcluded({
    isExcluded: request.body.isExcluded,
    userId: requireUserId(request),
    youtubePlaylistId: getRequiredParam(request, "playlistId"),
    youtubeVideoId: getRequiredParam(request, "videoId"),
  });

  response.status(200).json({
    message: "Video exclusion updated",
    error: false,
    success: true,
    data: { isExcluded },
  });
};
