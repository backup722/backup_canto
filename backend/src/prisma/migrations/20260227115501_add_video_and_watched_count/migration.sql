-- AlterTable
ALTER TABLE "user_playlists" ADD COLUMN     "videoCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "watchedCount" INTEGER NOT NULL DEFAULT 0;
