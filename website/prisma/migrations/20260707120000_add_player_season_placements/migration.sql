CREATE TABLE "PlayerSeasonPlacement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seasonId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "mmr" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlayerSeasonPlacement_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlayerSeasonPlacement_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PlayerSeasonPlacement_seasonId_playerId_key" ON "PlayerSeasonPlacement"("seasonId", "playerId");
CREATE INDEX "PlayerSeasonPlacement_seasonId_idx" ON "PlayerSeasonPlacement"("seasonId");
CREATE INDEX "PlayerSeasonPlacement_playerId_idx" ON "PlayerSeasonPlacement"("playerId");
