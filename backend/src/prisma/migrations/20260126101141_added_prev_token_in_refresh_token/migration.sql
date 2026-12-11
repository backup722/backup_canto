/*
  Warnings:

  - A unique constraint covering the columns `[prevToken]` on the table `refresh_tokens` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN     "prevToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_prevToken_key" ON "refresh_tokens"("prevToken");
