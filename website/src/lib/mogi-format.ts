import type { MogiFormat } from "@/generated/prisma/enums";

export const MOGI_FORMAT_LABELS: Record<MogiFormat, string> = {
  FFA: "FFA",
  TEAMS_2: "2v2",
  TEAMS_3: "3v3",
  TEAMS_4: "4v4",
  TEAMS_6: "6v6",
};

/** Normal full mogi length. Short/long interrupted events scale MMR against this. */
export const STANDARD_MOGI_RACES = 12;
export const DEFAULT_RACE_COUNT = STANDARD_MOGI_RACES;

/**
 * Default number of score columns shown by the manual admin form. Historically this
 * represented 3 GPs, but imported/interrupted Hlorenzi tables may have more/fewer
 * score columns while still carrying their true race count separately.
 */
export const RACES_PER_MOGI = 3;

export function raceMultiplierForRaceCount(raceCount: number): number {
  return raceCount / STANDARD_MOGI_RACES;
}

export function formatRaceMultiplier(raceCount: number): string {
  const multiplier = raceMultiplierForRaceCount(raceCount);
  const truncated = Math.trunc(multiplier * 1000) / 1000;
  return truncated.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

export function inferRaceCountFromScoreColumnCount(scoreColumns: number): number {
  return Math.max(1, scoreColumns) * 4;
}

/**
 * Number of teams and players-per-team for each format. A mogi is always the full
 * 12-player room, split into teamCount teams of teamSize players (teamCount * teamSize
 * === 12 for every format). FFA is 12 teams of 1.
 */
export const MOGI_FORMAT_SHAPE: Record<MogiFormat, { teamCount: number; teamSize: number }> = {
  FFA: { teamCount: 12, teamSize: 1 },
  TEAMS_2: { teamCount: 6, teamSize: 2 },
  TEAMS_3: { teamCount: 4, teamSize: 3 },
  TEAMS_4: { teamCount: 3, teamSize: 4 },
  TEAMS_6: { teamCount: 2, teamSize: 6 },
};

export const MOGI_FORMATS: MogiFormat[] = ["FFA", "TEAMS_2", "TEAMS_3", "TEAMS_4", "TEAMS_6"];

/** Reverse lookup used by the paste parser to auto-detect format from parsed shape. */
export function getFormatForShape(teamCount: number, teamSize: number): MogiFormat | undefined {
  return MOGI_FORMATS.find(
    (f) =>
      MOGI_FORMAT_SHAPE[f].teamCount === teamCount && MOGI_FORMAT_SHAPE[f].teamSize === teamSize
  );
}
