import { ApplicationError } from "../errors/application.error.js";
import { parsePlaylistId } from "./youtube-input.js";

export function getPlaylistId(value: string): string {
  const id = parsePlaylistId(value);
  if (!id) throw new ApplicationError("Invalid YouTube playlist URL or ID", 400, true);
  return id;
}
