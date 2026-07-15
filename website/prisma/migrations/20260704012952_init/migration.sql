-- CreateTable
CREATE TABLE "Player" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "discordId" TEXT,
    "countryCode" TEXT,
    "mmr" INTEGER NOT NULL DEFAULT 1000,
    "peakMmr" INTEGER NOT NULL DEFAULT 1000,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Season" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "startDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" DATETIME,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "startingMmr" INTEGER NOT NULL DEFAULT 1000,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "War" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seasonId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "tier" TEXT,
    "roomNumber" INTEGER,
    "playedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "War_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WarTeam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "warId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "isTied" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "WarTeam_warId_fkey" FOREIGN KEY ("warId") REFERENCES "War" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WarPlayer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "warTeamId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "mmrBefore" INTEGER NOT NULL,
    "mmrAfter" INTEGER NOT NULL,
    "mmrChange" INTEGER NOT NULL,
    "didNotFinish" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "WarPlayer_warTeamId_fkey" FOREIGN KEY ("warTeamId") REFERENCES "WarTeam" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WarPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AdminSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Player_name_key" ON "Player"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Player_discordId_key" ON "Player"("discordId");

-- CreateIndex
CREATE INDEX "Player_mmr_idx" ON "Player"("mmr");

-- CreateIndex
CREATE INDEX "Season_isActive_idx" ON "Season"("isActive");

-- CreateIndex
CREATE INDEX "War_seasonId_idx" ON "War"("seasonId");

-- CreateIndex
CREATE INDEX "War_playedAt_idx" ON "War"("playedAt");

-- CreateIndex
CREATE INDEX "WarTeam_warId_idx" ON "WarTeam"("warId");

-- CreateIndex
CREATE INDEX "WarPlayer_playerId_idx" ON "WarPlayer"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "WarPlayer_warTeamId_playerId_key" ON "WarPlayer"("warTeamId", "playerId");

-- CreateIndex
CREATE UNIQUE INDEX "AdminSession_token_key" ON "AdminSession"("token");
