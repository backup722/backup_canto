/*
  Warnings:

  - You are about to drop the column `isActive` on the `users` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "playlist_videos_playlistId_idx";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "isActive";
