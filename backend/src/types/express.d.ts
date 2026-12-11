declare global {
  namespace Express {
    interface Request {
      userId?: string;
      localAuthUser?: import("../middleware/clerk-authentication.js").LocalAuthUser;
      userPlaylistId?: string;
    }
  }
}

export {};
