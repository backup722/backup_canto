import { Router } from "express";
import type { ClerkAuthConfig } from "../config/auth.config.js";
import { RateLimitExceededError } from "../infrastructure/rate-limit/rate-limit.errors.js";

export interface LocalAuthUser {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  isEmailVerified: boolean;
}
export interface IdentityStore {
  findEnabledUser(issuer: string, subject: string, ip?: string): Promise<LocalAuthUser | null>;
}

export async function createClerkAuthentication(config: ClerkAuthConfig, store: IdentityStore) {
  const { clerkMiddleware, createClerkClient, getAuth } = await import("@clerk/express");
  const client = createClerkClient({ ...config, telemetry: { disabled: true } });
  const router = Router();
  router.use((request, response, next) => {
    response.set("Cache-Control", "no-store");
    const destination = request.headers["sec-fetch-dest"];
    const bearer = request.headers.authorization;
    if (request.headers.cookie !== undefined ||
        (destination !== undefined && destination !== "empty") ||
        /text\/html/i.test(request.headers.accept ?? "") ||
        !bearer || !/^Bearer [^\s]+$/.test(bearer) || bearer.length > 16384) {
      response.status(401).json({ success: false, code: "UNAUTHENTICATED", message: "Sign in required" });
      return;
    }
    next();
  });
  router.use(clerkMiddleware({
    clerkClient: client,
    publishableKey: config.publishableKey,
    secretKey: config.secretKey,
    jwtKey: config.jwtKey,
    authorizedParties: [...config.authorizedParties],
    acceptsToken: "session_token",
    clockSkewInMs: 0,
  }));
  router.use(async (request, response, next) => {
    const auth = getAuth(request, { acceptsToken: "session_token", treatPendingAsSignedOut: true });
    const claims = auth.sessionClaims;
    if (!auth.isAuthenticated || auth.tokenType !== "session_token" || !auth.userId || !auth.sessionId ||
        !claims || claims.iss !== config.issuer || claims.sub !== auth.userId || claims.sid !== auth.sessionId ||
        typeof claims.azp !== "string" || !config.authorizedParties.includes(claims.azp) || claims.sts === "pending") {
      response.status(401).json({ success: false, code: "UNAUTHENTICATED", message: "Sign in required" });
      return;
    }
    const user = await store.findEnabledUser(config.issuer, auth.userId, request.ip);
    if (!user) {
      response.status(403).json({ success: false, code: "IDENTITY_NOT_LINKED", message: "Your account is not linked or has been disabled. Contact the administrator." });
      return;
    }
    request.userId = user.id;
    request.localAuthUser = user;
    next();
  });
  router.use(((error, request, response, next) => {
    if (error instanceof RateLimitExceededError) {
      response.set('Retry-After', String(error.retryAfterSeconds));
      response.status(429).json({ success: false, code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many account setup attempts. Please retry later.', retryAfterSeconds: error.retryAfterSeconds });
      return;
    }
    response.status(503).json({ success: false, code: "AUTHENTICATION_UNAVAILABLE", message: "Authentication temporarily unavailable" });
  }) satisfies import("express").ErrorRequestHandler);
  return router;
}
