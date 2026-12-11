-- Clerk-only users have no local password. Existing credentials and learning data are preserved.
ALTER TABLE "users" ALTER COLUMN "passwordHash" DROP NOT NULL;
