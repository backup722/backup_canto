import { Router } from "express";
import { authenticationMiddleware } from "../../middleware/authentication.middleware.js";

const router = Router();

router.get("/me", authenticationMiddleware, (request, response) => {
  if (!request.localAuthUser) {
    return response.status(401).json({ success: false, code: "UNAUTHENTICATED", message: "Sign in required" });
  }
  return response.status(200).json({ success: true, user: request.localAuthUser });
});

export default router;
