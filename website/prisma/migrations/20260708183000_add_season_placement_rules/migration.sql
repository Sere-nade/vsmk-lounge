ALTER TABLE "PlayerSeasonPlacement" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'MANUAL';

CREATE TABLE "SeasonPlacementRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seasonId" TEXT NOT NULL,
    "rankName" TEXT NOT NULL,
    "minScore" INTEGER NOT NULL,
    "maxScore" INTEGER,
    "position" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SeasonPlacementRule_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SeasonPlacementRule_seasonId_position_key" ON "SeasonPlacementRule"("seasonId", "position");
CREATE INDEX "SeasonPlacementRule_seasonId_idx" ON "SeasonPlacementRule"("seasonId");
