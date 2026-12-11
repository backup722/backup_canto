import { json } from "express";

export const MAX_JSON_BODY_BYTES = 200 * 1024;
export const jsonBodyMiddleware = json({ limit: MAX_JSON_BODY_BYTES });
