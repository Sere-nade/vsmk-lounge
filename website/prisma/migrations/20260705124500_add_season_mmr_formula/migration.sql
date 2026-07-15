CREATE TABLE "SeasonMmrFormula" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "seasonId" TEXT NOT NULL,
  "soloBaseline" REAL NOT NULL DEFAULT 375,
  "duoBaseline" REAL NOT NULL DEFAULT 300,
  "trioBaseline" REAL NOT NULL DEFAULT 250,
  "fourPlayerBaseline" REAL NOT NULL DEFAULT 200,
  "fivePlayerBaseline" REAL NOT NULL DEFAULT 1,
  "sixPlayerBaseline" REAL NOT NULL DEFAULT 150,
  "soloScaling" REAL NOT NULL DEFAULT 1,
  "duoScaling" REAL NOT NULL DEFAULT 1,
  "trioScaling" REAL NOT NULL DEFAULT 1,
  "fourPlayerScaling" REAL NOT NULL DEFAULT 1,
  "fivePlayerScaling" REAL NOT NULL DEFAULT 1,
  "sixPlayerScaling" REAL NOT NULL DEFAULT 1,
  "useAverageTeamRating" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SeasonMmrFormula_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SeasonMmrFormula_seasonId_key" ON "SeasonMmrFormula"("seasonId");
CREATE INDEX "SeasonMmrFormula_seasonId_idx" ON "SeasonMmrFormula"("seasonId");

INSERT INTO "SeasonMmrFormula" (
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
  "useAverageTeamRating"
)
SELECT
  'formula_' || "id",
  "id",
  375,
  300,
  250,
  200,
  1,
  150,
  1,
  1,
  1,
  1,
  1,
  1,
  true
FROM "Season";
