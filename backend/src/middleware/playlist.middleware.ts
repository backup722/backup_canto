import type { RequestHandler } from "express";
import prisma from "../config/database.js";
import { ApplicationError } from "../errors/application.error.js";
import { getRequiredParam } from "../utils/request-params.js";

export const findUserPlaylist: RequestHandler = async (request, _response, next) => {
  const userId = request.userId;
  const playlistId = getRequiredParam(request, "playlistId");

  if (!userId) {
    throw new ApplicationError("No User Found, Please Login", 401, true);
  }

  const userPlaylist = await prisma.userPlaylist.findFirst({
    where: {
      userId,
      playlist: {
        youtubePlaylistId: playlistId,
      },
      isDeleted: false,
    },
    select: {
      id: true,
    },
  });

  if (!userPlaylist) {
    throw new ApplicationError("Playlist not found for this user", 404, true);
  }

  request.userPlaylistId = userPlaylist.id;
  next();
};
