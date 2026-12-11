import type { Request, Response } from "express";
import { ApplicationError } from "../../errors/application.error.js";
import { getRequiredParam } from "../../utils/request-params.js";
import * as service from "./playlist.service.js";

function requireUserId(request: Request): string {
  if (!request.userId) {
    throw new ApplicationError("No User Found, Please Login", 401, true);
  }

  return request.userId;
}

export const fetchPlaylistInfoController = async (request: Request, response: Response) => {
  const result = await service.addPlaylistForUser({
    userId: requireUserId(request),
    playlistUrl: request.body.playlistUrl as string,
  });

  response.status(result.alreadyExists ? 200 : 201).json({
    message: result.alreadyExists ? "Playlist already exists in your account" : "Playlist added successfully",
    success: true,
    alreadyExists: result.alreadyExists,
    data: result.data,
  });
};

export const fetchPlaylistsFromDbController = async (request: Request, response: Response) => {
  const playlists = await service.listPlaylistsForUser(requireUserId(request));

  response.status(200).json({
    message: "Playlists fetched successfully",
    success: true,
    data: playlists,
  });
};

export const getSinglePlaylistController = async (request: Request, response: Response) => {
  const playlist = await service.getSinglePlaylist({
    userId: requireUserId(request),
    youtubePlaylistId: getRequiredParam(request, "playlistId"),
  });

  response.status(200).json({
    message: "Playlist fetched successfully",
    success: true,
    data: playlist,
  });
};

export const deletePlaylistController = async (request: Request, response: Response) => {
  await service.deletePlaylist({
    userId: requireUserId(request),
    youtubePlaylistId: getRequiredParam(request, "playlistId"),
  });

  response.status(200).json({
    message: "Playlist Successfully Deleted",
    error: false,
    success: true,
  });
};

export const undoDeletePlaylistController = async (request: Request, response: Response) => {
  await service.undoDeletePlaylist({
    userId: requireUserId(request),
    youtubePlaylistId: getRequiredParam(request, "playlistId"),
  });

  response.status(200).json({
    message: "Playlist Successfully Restored",
    error: false,
    success: true,
  });
};
