PRAGMA foreign_keys=OFF;

CREATE TABLE "new_SeasonMmrFormula" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "seasonId" TEXT NOT NULL,
  "soloBaseline" REAL NOT NULL DEFAULT 19,
  "duoBaseline" REAL NOT NULL DEFAULT 39,
  "trioBaseline" REAL NOT NULL DEFAULT 59,
  "fourPlayerBaseline" REAL NOT NULL DEFAULT 79,
  "fivePlayerBaseline" REAL NOT NULL DEFAULT 89,
  "sixPlayerBaseline" REAL NOT NULL DEFAULT 99,
  "soloScaling" REAL NOT NULL DEFAULT 2.1,
  "duoScaling" REAL NOT NULL DEFAULT 3,
  "trioScaling" REAL NOT NULL DEFAULT 3.2,
  "fourPlayerScaling" REAL NOT NULL DEFAULT 3.35,
  "fivePlayerScaling" REAL NOT NULL DEFAULT 3.475,
  "sixPlayerScaling" REAL NOT NULL DEFAULT 3.5,
  "useAverageTeamRating" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SeasonMmrFormula_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "new_SeasonMmrFormula" (
  "id",
  "seasonId",
  "soloBaseline",
  "duoBaseline",
  "trioBaseline",
  "fourPlayerBaseline",
  "fivePlayerBaseline",
  "sixPlayerBaseline",
  "soloScaling",
  "duoScaling",
  "trioScaling",
  "fourPlayerScaling",
  "fivePlayerScaling",
  "sixPlayerScaling",
  "useAverageTeamRating",
  "createdAt",
  "updatedAt"
)
SELECT
  "id",
  "seasonId",
  "soloBaseline",
  "duoBaseline",
  "trioBaseline",
  "fourPlayerBaseline",
  "fivePlayerBaseline",
  "sixPlayerBaseline",
  "soloScaling",
  "duoScaling",
  "trioScaling",
  "fourPlayerScaling",
  "fivePlayerScaling",
  "sixPlayerScaling",
  "useAverageTeamRating",
  "createdAt",
  "updatedAt"
FROM "SeasonMmrFormula";

DROP TABLE "SeasonMmrFormula";
ALTER TABLE "new_SeasonMmrFormula" RENAME TO "SeasonMmrFormula";

CREATE UNIQUE INDEX "SeasonMmrFormula_seasonId_key" ON "SeasonMmrFormula"("seasonId");
CREATE INDEX "SeasonMmrFormula_seasonId_idx" ON "SeasonMmrFormula"("seasonId");

PRAGMA foreign_keys=ON;
