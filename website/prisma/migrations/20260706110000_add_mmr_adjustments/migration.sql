-- CreateTable
CREATE TABLE "MmrAdjustment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seasonId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "mmrBefore" INTEGER NOT NULL,
    "mmrAfter" INTEGER NOT NULL,
    "reason" TEXT,
    "adjustedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MmrAdjustment_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MmrAdjustment_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "MmrAdjustment_seasonId_idx" ON "MmrAdjustment"("seasonId");

-- CreateIndex
CREATE INDEX "MmrAdjustment_playerId_idx" ON "MmrAdjustment"("playerId");

-- CreateIndex
CREATE INDEX "MmrAdjustment_adjustedAt_idx" ON "MmrAdjustment"("adjustedAt");

-- CreateIndex
CREATE INDEX "MmrAdjustment_seasonId_playerId_idx" ON "MmrAdjustment"("seasonId", "playerId");
