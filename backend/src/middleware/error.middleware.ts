import { observability } from "../observability/runtime.js";
import type { ErrorRequestHandler } from "express";
import { PlaylistSyncError } from "../services/playlist-sync.error.js";
import { NoteWriteError } from "../modules/notes/note.error.js";
import { ClipError } from "../modules/clips/clip.contract.js";
import { ApplicationError } from "../errors/application.error.js";
import { RateLimitExceededError } from "../infrastructure/rate-limit/rate-limit.errors.js";

export const errorMiddleware: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    observability.logger.error({ event: "http.error_after_headers", requestId: response.locals.requestId });
    return next(new Error("Response interrupted"));
  }

  if (error?.type === "entity.too.large" && error?.status === 413) {
    return response.status(413).json({ message: "Request body is too large", error: true, success: false, code: "REQUEST_TOO_LARGE" });
  }
  if (error?.type === "entity.parse.failed" && error?.status === 400) {
    return response.status(400).json({ message: "Invalid JSON request body", error: true, success: false, code: "INVALID_JSON" });
  }
  if (error instanceof NoteWriteError || error instanceof ClipError) {
    return response.status(error.statusCode).json({ message: error.message, error: true, success: false, code: error.code });
  }

  if (error instanceof PlaylistSyncError) {
    response.setHeader("Retry-After", String(error.retryAfterSeconds));
    return response.status(error.statusCode).json({
      message: error.message, error: true, success: false,
      code: error.code, retryAfterSeconds: error.retryAfterSeconds,
    });
  }

  if (error instanceof RateLimitExceededError) {
    response.setHeader("Retry-After", String(error.retryAfterSeconds));

    return response.status(error.statusCode).json({
      message: error.message,
      error: true,
      success: false,
      details: error.details,
    });
  }

  if (error instanceof ApplicationError && error.isPublic) {
    return response.status(error.statusCode).json({
      message: error.message,
      error: true,
      success: false,
    });
  }

  observability.logger.error({ event: "http.unhandled_error", requestId: response.locals.requestId });

  return response.status(500).json({
    message: "Internal server error",
    code: "INTERNAL_ERROR",
    error: true,
    success: false,
  });
};
