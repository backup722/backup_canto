import type { RequestHandler } from "express";
import { environment } from "../config/environment.js";

let clerkMiddlewarePromise: Promise<import("express").Router> | undefined;
export const authenticationMiddleware: RequestHandler = (request, response, next) => {
  const config = environment.auth.clerk;
  clerkMiddlewarePromise ??= Promise.all([
    import("./clerk-authentication.js"),
    import("../modules/authentication/auth-identity.repository.js"),
  ]).then(([auth, repository]) => auth.createClerkAuthentication(config, repository.authIdentityStore));
  void clerkMiddlewarePromise.then((middleware) => middleware(request, response, next)).catch(() => {
    response.status(503).json({ success: false, code: "AUTHENTICATION_UNAVAILABLE", message: "Authentication temporarily unavailable" });
  });
};
