/*
  Warnings:

  - You are about to drop the column `channelTitle` on the `user_playlist_videos` table. All the data in the column will be lost.
  - You are about to drop the column `duration` on the `user_playlist_videos` table. All the data in the column will be lost.
  - You are about to drop the column `thumbnail` on the `user_playlist_videos` table. All the data in the column will be lost.
  - You are about to drop the column `title` on the `user_playlist_videos` table. All the data in the column will be lost.
  - You are about to drop the column `url` on the `user_playlist_videos` table. All the data in the column will be lost.
  - You are about to drop the column `youtubeVideoId` on the `user_playlist_videos` table. All the data in the column will be lost.
  - You are about to drop the column `thumbnail` on the `user_playlists` table. All the data in the column will be lost.
  - You are about to drop the column `title` on the `user_playlists` table. All the data in the column will be lost.
  - You are about to drop the column `youtubePlaylistId` on the `user_playlists` table. All the data in the column will be lost.
  - You are about to drop the column `channelTitle` on the `user_videos` table. All the data in the column will be lost.
  - You are about to drop the column `duration` on the `user_videos` table. All the data in the column will be lost.
  - You are about to drop the column `thumbnail` on the `user_videos` table. All the data in the column will be lost.
  - You are about to drop the column `title` on the `user_videos` table. All the data in the column will be lost.
  - You are about to drop the column `url` on the `user_videos` table. All the data in the column will be lost.
  - You are about to drop the column `youtubeVideoId` on the `user_videos` table. All the data in the column will be lost.
  - You are about to drop the `refresh_tokens` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[userVideoId]` on the table `notes` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[userPlaylistId,videoId]` on the table `user_playlist_videos` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[userId,playlistId]` on the table `user_playlists` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[userId,videoId]` on the table `user_videos` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `videoId` to the `user_playlist_videos` table without a default value. This is not possible if the table is not empty.
  - Added the required column `videoId` to the `user_videos` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "refresh_tokens" DROP CONSTRAINT "refresh_tokens_userId_fkey";

-- DropIndex
DROP INDEX "user_playlist_videos_userPlaylistId_youtubeVideoId_key";

-- DropIndex
DROP INDEX "user_playlists_userId_youtubePlaylistId_key";

-- DropIndex
DROP INDEX "user_videos_userId_youtubeVideoId_key";

-- AlterTable
ALTER TABLE "notes" ADD COLUMN     "userVideoId" TEXT,
ALTER COLUMN "userPlaylistVideoId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "user_playlist_videos" DROP COLUMN "channelTitle",
DROP COLUMN "duration",
DROP COLUMN "thumbnail",
DROP COLUMN "title",
DROP COLUMN "url",
DROP COLUMN "youtubeVideoId",
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "videoId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "user_playlists" DROP COLUMN "thumbnail",
DROP COLUMN "title",
DROP COLUMN "youtubePlaylistId",
ADD COLUMN     "playlistId" TEXT;

-- AlterTable
ALTER TABLE "user_videos" DROP COLUMN "channelTitle",
DROP COLUMN "duration",
DROP COLUMN "thumbnail",
DROP COLUMN "title",
DROP COLUMN "url",
DROP COLUMN "youtubeVideoId",
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "videoId" TEXT NOT NULL;

-- DropTable
DROP TABLE "refresh_tokens";

-- CreateTable
CREATE TABLE "videos" (
    "id" TEXT NOT NULL,
    "youtubeVideoId" TEXT NOT NULL,
    "channelTitle" TEXT,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "thumbnail" TEXT,
    "duration" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "videos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "playlists" (
    "id" TEXT NOT NULL,
    "youtubePlaylistId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "thumbnail" TEXT,
    "totalDuration" INTEGER NOT NULL DEFAULT 0,
    "videoCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "playlists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "playlist_videos" (
    "id" TEXT NOT NULL,
    "playlistId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,

    CONSTRAINT "playlist_videos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "videos_youtubeVideoId_key" ON "videos"("youtubeVideoId");

-- CreateIndex
CREATE UNIQUE INDEX "playlists_youtubePlaylistId_key" ON "playlists"("youtubePlaylistId");

-- CreateIndex
CREATE INDEX "playlist_videos_playlistId_idx" ON "playlist_videos"("playlistId");

-- CreateIndex
CREATE UNIQUE INDEX "playlist_videos_playlistId_videoId_key" ON "playlist_videos"("playlistId", "videoId");

-- CreateIndex
CREATE UNIQUE INDEX "notes_userVideoId_key" ON "notes"("userVideoId");

-- CreateIndex
CREATE UNIQUE INDEX "user_playlist_videos_userPlaylistId_videoId_key" ON "user_playlist_videos"("userPlaylistId", "videoId");

-- CreateIndex
CREATE UNIQUE INDEX "user_playlists_userId_playlistId_key" ON "user_playlists"("userId", "playlistId");

-- CreateIndex
CREATE UNIQUE INDEX "user_videos_userId_videoId_key" ON "user_videos"("userId", "videoId");

-- AddForeignKey
ALTER TABLE "playlist_videos" ADD CONSTRAINT "playlist_videos_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "playlists"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "playlist_videos" ADD CONSTRAINT "playlist_videos_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_playlists" ADD CONSTRAINT "user_playlists_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "playlists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_videos" ADD CONSTRAINT "user_videos_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_playlist_videos" ADD CONSTRAINT "user_playlist_videos_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_userVideoId_fkey" FOREIGN KEY ("userVideoId") REFERENCES "user_videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
