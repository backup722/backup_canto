import type { Request, Response } from "express";
import { ApplicationError } from "../../errors/application.error.js";
import { getRequiredParam } from "../../utils/request-params.js";
import * as service from "./note.service.js";
import type { NoteSaveBody } from "./note-document.js";

function readNoteInput(request: Request) {
  if (!request.userId) throw new ApplicationError("No User Found, Please Login", 401, true);
  const { notes, expectedRevision, formatVersion } = request.body as NoteSaveBody;
  return {
    userId: request.userId,
    youtubeVideoId: getRequiredParam(request, "videoId"),
    notes, expectedRevision, formatVersion,
  };
}

export const savePlaylistVideoNoteController = async (request: Request, response: Response) => {
  const data = await service.savePlaylistVideoNote({
    ...readNoteInput(request),
    youtubePlaylistId: getRequiredParam(request, "playlistId"),
  });
  response.status(200).json({ message: "Notes updated successfully", success: true, data });
};

export const saveStandaloneVideoNoteController = async (request: Request, response: Response) => {
  const data = await service.saveStandaloneVideoNote(readNoteInput(request));
  response.status(200).json({ message: "Notes updated successfully", success: true, data });
};
