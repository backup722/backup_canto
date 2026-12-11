-- Removes only obsolete custom verification secrets; user and Clerk identities remain unchanged.
ALTER TABLE "users"
  DROP COLUMN "emailVerificationToken",
  DROP COLUMN "emailVerificationExpires";
