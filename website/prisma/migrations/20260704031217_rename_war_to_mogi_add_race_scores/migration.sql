/*
  Warnings:

  - You are about to drop the `War` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `WarPlayer` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `WarTeam` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "War";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "WarPlayer";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "WarTeam";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "Mogi" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seasonId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "tier" TEXT,
    "roomNumber" INTEGER,
    "playedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Mogi_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MogiTeam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "mogiId" TEXT NOT NULL,
    "tag" TEXT,
    "score" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "isTied" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "MogiTeam_mogiId_fkey" FOREIGN KEY ("mogiId") REFERENCES "Mogi" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MogiPlayer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "mogiTeamId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "raceScores" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "mmrBefore" INTEGER NOT NULL,
    "mmrAfter" INTEGER NOT NULL,
    "mmrChange" INTEGER NOT NULL,
    "didNotFinish" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "MogiPlayer_mogiTeamId_fkey" FOREIGN KEY ("mogiTeamId") REFERENCES "MogiTeam" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MogiPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Mogi_seasonId_idx" ON "Mogi"("seasonId");

-- CreateIndex
CREATE INDEX "Mogi_playedAt_idx" ON "Mogi"("playedAt");

-- CreateIndex
CREATE INDEX "MogiTeam_mogiId_idx" ON "MogiTeam"("mogiId");

-- CreateIndex
CREATE INDEX "MogiPlayer_playerId_idx" ON "MogiPlayer"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "MogiPlayer_mogiTeamId_playerId_key" ON "MogiPlayer"("mogiTeamId", "playerId");
