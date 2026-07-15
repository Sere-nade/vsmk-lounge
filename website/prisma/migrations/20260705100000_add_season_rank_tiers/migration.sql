CREATE TABLE "SeasonRankTier" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seasonId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minMmr" INTEGER NOT NULL,
    "color" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SeasonRankTier_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_0', "id", 'Iron', 0, '#817876', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_1', "id", 'Copper', 600, '#cf6853', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_2', "id", 'Bronze', 1200, '#cd7f32', 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_3', "id", 'Silver', 1800, '#b7bec4', 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_4', "id", 'Gold', 2400, '#ffd700', 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_5', "id", 'Platinum', 3000, '#3fabb8', 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_6', "id", 'Emerald', 3600, '#87f19b', 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_7', "id", 'Sapphire', 4200, '#286cd3', 7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_8', "id", 'Ruby', 4800, '#f1383a', 8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_9', "id", 'Diamond', 5400, '#b9f2ff', 9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_10', "id", 'Pearl', 6000, '#f0d9e8', 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_11', "id", 'Master', 6600, '#cfe2f3', 11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

INSERT INTO "SeasonRankTier" ("id", "seasonId", "name", "minMmr", "color", "position", "createdAt", "updatedAt")
SELECT 'rank_' || "id" || '_12', "id", 'Grandmaster', 7200, '#971717', 12, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Season";

CREATE UNIQUE INDEX "SeasonRankTier_seasonId_position_key" ON "SeasonRankTier"("seasonId", "position");
CREATE INDEX "SeasonRankTier_seasonId_idx" ON "SeasonRankTier"("seasonId");
CREATE INDEX "SeasonRankTier_minMmr_idx" ON "SeasonRankTier"("minMmr");
