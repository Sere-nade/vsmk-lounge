import type { Prisma, PrismaClient } from "@/generated/prisma/client";

export const FORMULA_TEAM_SIZE_KEYS = [1, 2, 3, 4, 5, 6] as const;
export type FormulaTeamSize = (typeof FORMULA_TEAM_SIZE_KEYS)[number];

export const MMR_FORMULA_ALGORITHMS = ["HLORENZI", "MK8DX_LOUNGE"] as const;
export type MmrFormulaAlgorithm = (typeof MMR_FORMULA_ALGORITHMS)[number];

export type MmrFormulaSettings = {
  algorithm: MmrFormulaAlgorithm;
  baselines: Record<FormulaTeamSize, number>;
  scalingFactors: Record<FormulaTeamSize, number>;
  useAverageTeamRating: boolean;
};

export const MMR_FORMULA_ALGORITHM_LABELS: Record<MmrFormulaAlgorithm, string> = {
  HLORENZI: "Hlorenzi formula (customizable)",
  MK8DX_LOUNGE: "MK8DX Lounge formula",
};

export const FORMULA_TEAM_SIZE_LABELS: Record<FormulaTeamSize, string> = {
  1: "Solo",
  2: "Duos",
  3: "Trios",
  4: "4-player",
  5: "5-player",
  6: "6-player",
};

export const DEFAULT_MMR_FORMULA_SETTINGS: MmrFormulaSettings = {
  algorithm: "HLORENZI",
  baselines: {
    1: 19,
    2: 39,
    3: 59,
    4: 79,
    5: 89,
    6: 99,
  },
  scalingFactors: {
    1: 2.1,
    2: 3,
    3: 3.2,
    4: 3.35,
    5: 3.475,
    6: 3.5,
  },
  useAverageTeamRating: true,
};

type FormulaClient = PrismaClient | Prisma.TransactionClient;

type FormulaRow = {
  algorithm: string;
  soloBaseline: number;
  duoBaseline: number;
  trioBaseline: number;
  fourPlayerBaseline: number;
  fivePlayerBaseline: number;
  sixPlayerBaseline: number;
  soloScaling: number;
  duoScaling: number;
  trioScaling: number;
  fourPlayerScaling: number;
  fivePlayerScaling: number;
  sixPlayerScaling: number;
  useAverageTeamRating: boolean | number;
};

function finiteOrDefault(value: unknown, fallback: number): number {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

export function normalizeMmrFormulaAlgorithm(value: unknown): MmrFormulaAlgorithm {
  return value === "MK8DX_LOUNGE" ? "MK8DX_LOUNGE" : "HLORENZI";
}

export function formulaTeamSizeForPlayerCount(teamSize: number): FormulaTeamSize {
  if (teamSize === 1 || teamSize === 2 || teamSize === 3 || teamSize === 4 || teamSize === 5) {
    return teamSize;
  }
  return 6;
}

export function normalizeMmrFormulaSettings(input: MmrFormulaSettings): MmrFormulaSettings {
  return {
    algorithm: normalizeMmrFormulaAlgorithm(input.algorithm),
    baselines: {
      1: finiteOrDefault(input.baselines[1], DEFAULT_MMR_FORMULA_SETTINGS.baselines[1]),
      2: finiteOrDefault(input.baselines[2], DEFAULT_MMR_FORMULA_SETTINGS.baselines[2]),
      3: finiteOrDefault(input.baselines[3], DEFAULT_MMR_FORMULA_SETTINGS.baselines[3]),
      4: finiteOrDefault(input.baselines[4], DEFAULT_MMR_FORMULA_SETTINGS.baselines[4]),
      5: finiteOrDefault(input.baselines[5], DEFAULT_MMR_FORMULA_SETTINGS.baselines[5]),
      6: finiteOrDefault(input.baselines[6], DEFAULT_MMR_FORMULA_SETTINGS.baselines[6]),
    },
    scalingFactors: {
      1: finiteOrDefault(input.scalingFactors[1], DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[1]),
      2: finiteOrDefault(input.scalingFactors[2], DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[2]),
      3: finiteOrDefault(input.scalingFactors[3], DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[3]),
      4: finiteOrDefault(input.scalingFactors[4], DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[4]),
      5: finiteOrDefault(input.scalingFactors[5], DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[5]),
      6: finiteOrDefault(input.scalingFactors[6], DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[6]),
    },
    useAverageTeamRating: Boolean(input.useAverageTeamRating),
  };
}

function settingsFromRow(row: FormulaRow | undefined): MmrFormulaSettings {
  if (!row) return DEFAULT_MMR_FORMULA_SETTINGS;
  return normalizeMmrFormulaSettings({
    algorithm: normalizeMmrFormulaAlgorithm(row.algorithm),
    baselines: {
      1: row.soloBaseline,
      2: row.duoBaseline,
      3: row.trioBaseline,
      4: row.fourPlayerBaseline,
      5: row.fivePlayerBaseline,
      6: row.sixPlayerBaseline,
    },
    scalingFactors: {
      1: row.soloScaling,
      2: row.duoScaling,
      3: row.trioScaling,
      4: row.fourPlayerScaling,
      5: row.fivePlayerScaling,
      6: row.sixPlayerScaling,
    },
    useAverageTeamRating: Boolean(row.useAverageTeamRating),
  });
}

export async function getSeasonMmrFormulaSettings(
  client: FormulaClient,
  seasonId: string
): Promise<MmrFormulaSettings> {
  const rows = await client.$queryRaw<FormulaRow[]>`
    SELECT
      "algorithm",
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
    FROM "SeasonMmrFormula"
    WHERE "seasonId" = ${seasonId}
    LIMIT 1
  `;
  return settingsFromRow(rows[0]);
}

export async function upsertSeasonMmrFormulaSettings(
  client: FormulaClient,
  seasonId: string,
  settings: MmrFormulaSettings
): Promise<void> {
  const formula = normalizeMmrFormulaSettings(settings);
  const useAverageTeamRating = formula.useAverageTeamRating ? 1 : 0;

  await client.$executeRaw`
    INSERT INTO "SeasonMmrFormula" (
      "id",
      "seasonId",
      "algorithm",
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
      "updatedAt"
    )
    VALUES (
      ${`formula_${seasonId}`},
      ${seasonId},
      ${formula.algorithm},
      ${formula.baselines[1]},
      ${formula.baselines[2]},
      ${formula.baselines[3]},
      ${formula.baselines[4]},
      ${formula.baselines[5]},
      ${formula.baselines[6]},
      ${formula.scalingFactors[1]},
      ${formula.scalingFactors[2]},
      ${formula.scalingFactors[3]},
      ${formula.scalingFactors[4]},
      ${formula.scalingFactors[5]},
      ${formula.scalingFactors[6]},
      ${useAverageTeamRating},
      CURRENT_TIMESTAMP
    )
    ON CONFLICT("seasonId") DO UPDATE SET
      "algorithm" = excluded."algorithm",
      "soloBaseline" = excluded."soloBaseline",
      "duoBaseline" = excluded."duoBaseline",
      "trioBaseline" = excluded."trioBaseline",
      "fourPlayerBaseline" = excluded."fourPlayerBaseline",
      "fivePlayerBaseline" = excluded."fivePlayerBaseline",
      "sixPlayerBaseline" = excluded."sixPlayerBaseline",
      "soloScaling" = excluded."soloScaling",
      "duoScaling" = excluded."duoScaling",
      "trioScaling" = excluded."trioScaling",
      "fourPlayerScaling" = excluded."fourPlayerScaling",
      "fivePlayerScaling" = excluded."fivePlayerScaling",
      "sixPlayerScaling" = excluded."sixPlayerScaling",
      "useAverageTeamRating" = excluded."useAverageTeamRating",
      "updatedAt" = CURRENT_TIMESTAMP
  `;
}
