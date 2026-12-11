/*
  Warnings:

  - Added the required column `channelTitle` to the `user_playlist_videos` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "user_playlist_videos" ADD COLUMN     "channelTitle" TEXT NOT NULL;
