import type { Request } from "express";
import { ApplicationError } from "../errors/application.error.js";

export function getRequiredParam(request: Request, name: string): string {
  const value = request.params[name];

  if (typeof value !== "string" || value.length === 0) {
    throw new ApplicationError(`${name} is required`, 400, true);
  }

  return value;
}
