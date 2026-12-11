import type { RequestHandler } from "express";
import { z, type ZodType } from "zod";
import { MAX_YOUTUBE_INPUT_LENGTH, parsePlaylistId, parseVideoId } from "../utils/youtube-input.js";

export const playlistUrlSchema = z.object({
  playlistUrl: z.string()
    .max(MAX_YOUTUBE_INPUT_LENGTH, "Playlist URL cannot exceed 2048 characters")
    .trim().min(1, "Playlist URL is required")
    .refine((value) => parsePlaylistId(value) !== null, "Invalid YouTube playlist URL or ID"),
});

export const videoUrlSchema = z.object({
  async: z.boolean().optional(),
  videoUrl: z.string()
    .max(MAX_YOUTUBE_INPUT_LENGTH, "Video URL cannot exceed 2048 characters")
    .trim().min(1, "Video URL is required")
    .refine((value) => parseVideoId(value) !== null, "Invalid YouTube video URL or ID"),
});

export const videoExclusionSchema = z.object({ isExcluded: z.boolean() });

export const videoCompletionSchema = z.object({
  isCompleted: z.boolean().optional(),
}).default({});

export const standaloneVideoCompletionSchema = z.strictObject({
  isCompleted: z.boolean().optional(),
}).default({});

export { noteSchema } from "../modules/notes/note-document.js";

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (request, response, next) => {
    const result = schema.safeParse(request.body);

    if (!result.success) {
      return response.status(400).json({
        message: result.error.issues[0]?.message ?? "Invalid request body",
        error: true,
        success: false,
      });
    }

    request.body = result.data;
    next();
  };
}
