"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasCurrentAdminAccount, isCurrentAdminOwner } from "@/lib/current-admin";
import {
  DEFAULT_MMR_FORMULA_SETTINGS,
  FORMULA_TEAM_SIZE_KEYS,
  normalizeMmrFormulaAlgorithm,
  normalizeMmrFormulaSettings,
  upsertSeasonMmrFormulaSettings,
  type MmrFormulaSettings,
} from "@/lib/mmr-formula-settings";
import { clampMmr, DEFAULT_MINIMUM_MMR, MAX_MMR, MIN_MMR } from "@/lib/mmr-limits";
import {
  defaultPlacementRulesForCategory,
  normalizePlacementRankName,
  suggestedPlacementMmrForRank,
  type PlacementRule,
} from "@/lib/placement-mmr";
import { prisma } from "@/lib/prisma";
import { DEFAULT_RANK_TIERS, type RankTier } from "@/lib/ranks";
import { getSeasonBaseMmrByPlayerId, recalculateSeasonMmr } from "@/lib/recalculate-season-mmr";
import { normalizeSeasonCategory } from "@/lib/season-categories";
import { replaceSeasonPlacementRules } from "@/lib/season-placement-rules";
import { getSeasonRankTiers, replaceSeasonRankTiers } from "@/lib/season-rank-tiers";
import type { Prisma } from "@/generated/prisma/client";

export type SeasonFormState = { error?: string } | undefined;
export type SeasonNameFormState = { error?: string; success?: string } | undefined;
export type SeasonMinimumMmrFormState = { error?: string; success?: string } | undefined;
export type SeasonMmrFormulaFormState = { error?: string; success?: string } | undefined;
export type SeasonPlacementRulesFormState = { error?: string; success?: string } | undefined;
export type SetActiveSeasonFormState = { error?: string; success?: string } | undefined;
export type SeasonDeleteFormState = { error?: string; success?: string } | undefined;
export type SeasonCarryoverFormState = { error?: string; success?: string } | undefined;

type PostedMmrFormula = {
  algorithm?: unknown;
  baselines?: Partial<Record<string, unknown>>;
  scalingFactors?: Partial<Record<string, unknown>>;
  useAverageTeamRating?: unknown;
};

type CarryoverRow = {
  mmr: number;
  playerId: string;
};

type PostedPlacementRule = {
  rankName?: unknown;
  minScore?: unknown;
  maxScore?: unknown;
  placementMmr?: unknown;
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function carryoverMmr(mmr: number, seasonMedian: number, carryoverFactor: number): number {
  // A soft reset (0-100%) compresses players toward the old season median.
  // Above 100%, scale from zero so lower-rated players are raised too instead of
  // being pushed farther below the median.
  if (carryoverFactor <= 1) {
    return seasonMedian + (mmr - seasonMedian) * carryoverFactor;
  }
  return mmr * carryoverFactor;
}

async function getSeasonCarryoverRows(
  tx: Prisma.TransactionClient,
  sourceSeasonId: string,
  carryoverPercent: number,
  minimumStartingMmr: number,
  maximumStartingMmr: number
): Promise<CarryoverRow[]> {
  const sourceSeason = await tx.season.findUniqueOrThrow({
    where: { id: sourceSeasonId },
    select: { startingMmr: true, usesExplicitPlayerBase: true },
  });
  const [activePlayers, placements, mogiPlayers, adjustments] = await Promise.all([
    sourceSeason.usesExplicitPlayerBase
      ? Promise.resolve([])
      : tx.player.findMany({
          where: { isActive: true },
          select: { id: true },
        }),
    tx.playerSeasonPlacement.findMany({
      where: { seasonId: sourceSeasonId, player: { isActive: true } },
      select: { playerId: true, mmr: true },
    }),
    tx.mogiPlayer.findMany({
      where: {
        player: { isActive: true },
        mogiTeam: { mogi: { seasonId: sourceSeasonId } },
      },
      orderBy: [
        { mogiTeam: { mogi: { playedAt: "asc" } } },
        { mogiTeam: { mogi: { createdAt: "asc" } } },
        { id: "asc" },
      ],
      select: {
        id: true,
        playerId: true,
        mmrAfter: true,
        mogiTeam: {
          select: {
            mogi: { select: { playedAt: true, createdAt: true } },
          },
        },
      },
    }),
    tx.mmrAdjustment.findMany({
      where: { seasonId: sourceSeasonId, player: { isActive: true } },
      orderBy: [{ adjustedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        playerId: true,
        mmrAfter: true,
        adjustedAt: true,
        createdAt: true,
      },
    }),
  ]);

  const currentMmrByPlayerId = new Map<string, number>(
    activePlayers.map((player) => [player.id, sourceSeason.startingMmr])
  );
  for (const placement of placements) {
    currentMmrByPlayerId.set(placement.playerId, placement.mmr);
  }
  const events = [
    ...mogiPlayers.map((mogiPlayer) => ({
      createdAt: mogiPlayer.mogiTeam.mogi.createdAt,
      id: mogiPlayer.id,
      mmrAfter: mogiPlayer.mmrAfter,
      occurredAt: mogiPlayer.mogiTeam.mogi.playedAt,
      playerId: mogiPlayer.playerId,
    })),
    ...adjustments.map((adjustment) => ({
      createdAt: adjustment.createdAt,
      id: adjustment.id,
      mmrAfter: adjustment.mmrAfter,
      occurredAt: adjustment.adjustedAt,
      playerId: adjustment.playerId,
    })),
  ].sort((a, b) => {
    const occurredAtDifference = a.occurredAt.getTime() - b.occurredAt.getTime();
    return (
      occurredAtDifference ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.id.localeCompare(b.id)
    );
  });

  for (const event of events) {
    currentMmrByPlayerId.set(event.playerId, event.mmrAfter);
  }

  const currentRows = [...currentMmrByPlayerId.entries()].map(([playerId, mmr]) => ({
    playerId,
    mmr,
  }));
  if (currentRows.length === 0) return [];

  const seasonMedian = median(currentRows.map((row) => row.mmr));
  const carryoverFactor = carryoverPercent / 100;
  return currentRows.map((row) => ({
    playerId: row.playerId,
    mmr: Math.max(
      minimumStartingMmr,
      Math.min(
        maximumStartingMmr,
        Math.round(carryoverMmr(row.mmr, seasonMedian, carryoverFactor))
      )
    ),
  }));
}

function parseMmrFormulaSettings(value: FormDataEntryValue | null):
  | { settings: MmrFormulaSettings }
  | { error: string } {
  if (typeof value !== "string") return { error: "Missing formula settings." };

  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return { error: "Formula settings could not be read." };
  }

  const posted = raw && typeof raw === "object" ? (raw as PostedMmrFormula) : {};
  const settings = normalizeMmrFormulaSettings({
    algorithm: normalizeMmrFormulaAlgorithm(posted.algorithm),
    baselines: {
      1: Number(posted.baselines?.["1"] ?? DEFAULT_MMR_FORMULA_SETTINGS.baselines[1]),
      2: Number(posted.baselines?.["2"] ?? DEFAULT_MMR_FORMULA_SETTINGS.baselines[2]),
      3: Number(posted.baselines?.["3"] ?? DEFAULT_MMR_FORMULA_SETTINGS.baselines[3]),
      4: Number(posted.baselines?.["4"] ?? DEFAULT_MMR_FORMULA_SETTINGS.baselines[4]),
      5: Number(posted.baselines?.["5"] ?? DEFAULT_MMR_FORMULA_SETTINGS.baselines[5]),
      6: Number(posted.baselines?.["6"] ?? DEFAULT_MMR_FORMULA_SETTINGS.baselines[6]),
    },
    scalingFactors: {
      1: Number(posted.scalingFactors?.["1"] ?? DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[1]),
      2: Number(posted.scalingFactors?.["2"] ?? DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[2]),
      3: Number(posted.scalingFactors?.["3"] ?? DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[3]),
      4: Number(posted.scalingFactors?.["4"] ?? DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[4]),
      5: Number(posted.scalingFactors?.["5"] ?? DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[5]),
      6: Number(posted.scalingFactors?.["6"] ?? DEFAULT_MMR_FORMULA_SETTINGS.scalingFactors[6]),
    },
    useAverageTeamRating: Boolean(posted.useAverageTeamRating),
  });

  for (const teamSize of FORMULA_TEAM_SIZE_KEYS) {
    const baseline = settings.baselines[teamSize];
    const scalingFactor = settings.scalingFactors[teamSize];
    if (baseline < 0 || baseline > 100000) {
      return { error: "Baselines must be between 0 and 100000." };
    }
    if (scalingFactor < 0 || scalingFactor > 100) {
      return { error: "Scaling factors must be between 0 and 100." };
    }
  }

  return { settings };
}

function parsePlacementRules(
  value: FormDataEntryValue | null,
  category: ReturnType<typeof normalizeSeasonCategory>,
  rankTiers: RankTier[]
): { rules: PlacementRule[] } | { error: string } {
  if (typeof value !== "string") return { error: "Missing placement rules." };

  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return { error: "Placement rules could not be read." };
  }

  const postedRules = Array.isArray(raw) ? (raw as PostedPlacementRule[]) : [];
  const allowedRankNames = rankTiers.map((tier) => tier.name);
  if (postedRules.length === 0) {
    return {
      rules: defaultPlacementRulesForCategory(category).map((rule) => {
        const rankName = normalizePlacementRankName(rule.rankName, allowedRankNames) ?? rule.rankName;
        return {
          ...rule,
          rankName,
          placementMmr: suggestedPlacementMmrForRank(rankName, rankTiers),
        };
      }),
    };
  }
  if (postedRules.length > 20) {
    return { error: "Use 20 placement rules or fewer." };
  }

  const rules: PlacementRule[] = [];
  for (const postedRule of postedRules) {
    const rankName = normalizePlacementRankName(
      String(postedRule.rankName ?? ""),
      allowedRankNames
    );
    if (!rankName) return { error: "Each placement rule needs a valid season rank." };

    const minScore = Number(postedRule.minScore);
    const rawMaxScore = String(postedRule.maxScore ?? "").trim();
    const maxScore = rawMaxScore === "" ? null : Number(rawMaxScore);
    const rawPlacementMmr = String(postedRule.placementMmr ?? "").trim();
    const placementMmr = Number(rawPlacementMmr);

    if (!Number.isFinite(minScore) || !Number.isInteger(minScore) || minScore < 0 || minScore > 999) {
      return { error: "Placement minimum scores must be whole numbers from 0 to 999." };
    }
    if (
      maxScore != null &&
      (!Number.isFinite(maxScore) || !Number.isInteger(maxScore) || maxScore < minScore || maxScore > 999)
    ) {
      return { error: "Placement maximum scores must be blank or a whole number above the minimum." };
    }
    if (
      rawPlacementMmr === "" ||
      !Number.isFinite(placementMmr) ||
      !Number.isInteger(placementMmr) ||
      placementMmr < MIN_MMR ||
      placementMmr > MAX_MMR
    ) {
      return { error: `Placement MMR must be a whole number from ${MIN_MMR} to ${MAX_MMR}.` };
    }

    rules.push({ rankName, minScore, maxScore, placementMmr });
  }

  const sortedRules = [...rules].sort((a, b) => a.minScore - b.minScore);
  for (let index = 1; index < sortedRules.length; index += 1) {
    const previous = sortedRules[index - 1];
    const current = sortedRules[index];
    if (previous.maxScore == null || current.minScore <= previous.maxScore) {
      return { error: "Placement score ranges can't overlap." };
    }
  }

  return { rules };
}

/**
 * Ends the current active season in this category and starts a new one.
 * RR, CT, and TT each keep their own active season.
 */
export async function createSeasonAction(
  _prevState: SeasonFormState,
  formData: FormData
): Promise<SeasonFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const name = String(formData.get("name") ?? "").trim();
  const category = normalizeSeasonCategory(formData.get("category"));
  const startingMmr = Number(formData.get("startingMmr") ?? 1000);
  const minimumMmr = Number(formData.get("minimumMmr") ?? DEFAULT_MINIMUM_MMR);
  const playerBaseMode = String(formData.get("playerBaseMode") ?? "fresh");
  const carryoverSourceSeasonId = String(formData.get("carryoverSourceSeasonId") ?? "").trim();
  const carryoverPercent = Number(formData.get("carryoverPercent") ?? 70);
  const rawCarryoverMinimumMmr = String(formData.get("carryoverMinimumMmr") ?? "").trim();
  const rawCarryoverMaximumMmr = String(formData.get("carryoverMaximumMmr") ?? "").trim();
  const carryoverMinimumMmr =
    rawCarryoverMinimumMmr === "" ? minimumMmr : Number(rawCarryoverMinimumMmr);
  const carryoverMaximumMmr =
    rawCarryoverMaximumMmr === "" ? MAX_MMR : Number(rawCarryoverMaximumMmr);
  const usesCarryover = playerBaseMode === "carryover";

  if (!name) return { error: "Name is required." };
  if (playerBaseMode !== "fresh" && playerBaseMode !== "carryover") {
    return { error: "Choose how this season's player base should start." };
  }
  if (
    !Number.isFinite(startingMmr) ||
    !Number.isInteger(startingMmr) ||
    startingMmr < MIN_MMR ||
    startingMmr > MAX_MMR
  ) {
    return { error: `Starting MMR must be between ${MIN_MMR} and ${MAX_MMR}.` };
  }
  if (
    !Number.isFinite(minimumMmr) ||
    !Number.isInteger(minimumMmr) ||
    minimumMmr < MIN_MMR ||
    minimumMmr > MAX_MMR
  ) {
    return { error: `Minimum MMR cap must be between ${MIN_MMR} and ${MAX_MMR}.` };
  }
  if (minimumMmr > startingMmr) {
    return { error: "Minimum MMR cap can't be higher than the starting MMR." };
  }
  if (
    !Number.isFinite(carryoverPercent) ||
    carryoverPercent < 0 ||
    carryoverPercent > 1000
  ) {
    return { error: "Carryover must be a percentage from 0 to 1000." };
  }
  if (usesCarryover && !carryoverSourceSeasonId) {
    return { error: "Choose the season to copy players from." };
  }
  if (
    usesCarryover &&
    (!Number.isFinite(carryoverMinimumMmr) ||
      !Number.isInteger(carryoverMinimumMmr) ||
      carryoverMinimumMmr < minimumMmr ||
      carryoverMinimumMmr > MAX_MMR)
  ) {
    return {
      error: `Starting MMR floor must be a whole number from ${minimumMmr} to ${MAX_MMR}.`,
    };
  }
  if (
    usesCarryover &&
    (!Number.isFinite(carryoverMaximumMmr) ||
      !Number.isInteger(carryoverMaximumMmr) ||
      carryoverMaximumMmr < carryoverMinimumMmr ||
      carryoverMaximumMmr > MAX_MMR)
  ) {
    return {
      error: `Starting MMR ceiling must be a whole number from ${carryoverMinimumMmr} to ${MAX_MMR}.`,
    };
  }

  const currentSeason = await prisma.season.findFirst({ where: { isActive: true, category } });
  const sourceSeason = usesCarryover
    ? await prisma.season.findUnique({
        where: { id: carryoverSourceSeasonId },
        select: { id: true, category: true },
      })
    : null;
  if (usesCarryover && !sourceSeason) {
    return { error: "The season to copy players from was not found." };
  }
  if (sourceSeason && normalizeSeasonCategory(sourceSeason.category) !== category) {
    return { error: "The copied player base must come from the same category." };
  }

  const rankTiersForNewSeason = currentSeason
    ? await getSeasonRankTiers(currentSeason.id)
    : DEFAULT_RANK_TIERS;

  await prisma.$transaction(async (tx) => {
    if (currentSeason) {
      await tx.season.update({
        where: { id: currentSeason.id },
        data: { isActive: false, endDate: new Date() },
      });
    }

    const newSeason = await tx.season.create({
      data: { name, category, isActive: true, startingMmr, usesExplicitPlayerBase: true },
    });
    await tx.$executeRaw`
      UPDATE "Season"
      SET "minimumMmr" = ${minimumMmr}
      WHERE "id" = ${newSeason.id}
    `;
    await upsertSeasonMmrFormulaSettings(tx, newSeason.id, DEFAULT_MMR_FORMULA_SETTINGS);
    await replaceSeasonRankTiers(tx, newSeason.id, rankTiersForNewSeason);

    if (usesCarryover && sourceSeason) {
      const carryoverRows = await getSeasonCarryoverRows(
        tx,
        sourceSeason.id,
        carryoverPercent,
        carryoverMinimumMmr,
        carryoverMaximumMmr
      );
      if (carryoverRows.length > 0) {
        await tx.playerSeasonPlacement.createMany({
          data: carryoverRows.map((row) => ({
            seasonId: newSeason.id,
            playerId: row.playerId,
            mmr: row.mmr,
            source: "CARRYOVER",
          })),
        });
      }
    }
  });

  revalidatePath("/admin/seasons");
  revalidatePath("/seasons");
  revalidatePath("/leaderboard");
  revalidatePath("/stats");
  redirect("/admin/seasons");
}

export async function reapplySeasonCarryoverAction(
  _prevState: SeasonCarryoverFormState,
  formData: FormData
): Promise<SeasonCarryoverFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const targetSeasonId = String(formData.get("targetSeasonId") ?? "").trim();
  const sourceSeasonId = String(formData.get("sourceSeasonId") ?? "").trim();
  const carryoverPercent = Number(formData.get("carryoverPercent"));
  const rawCarryoverMinimumMmr = String(formData.get("carryoverMinimumMmr") ?? "").trim();
  const rawCarryoverMaximumMmr = String(formData.get("carryoverMaximumMmr") ?? "").trim();
  const confirmed = formData.get("confirm") === "yes";

  if (!targetSeasonId || !sourceSeasonId) {
    return { error: "Choose both the season to repair and the source season." };
  }
  if (targetSeasonId === sourceSeasonId) {
    return { error: "A season cannot copy its player base from itself." };
  }
  if (
    !Number.isFinite(carryoverPercent) ||
    carryoverPercent < 0 ||
    carryoverPercent > 1000
  ) {
    return { error: "Carryover must be a percentage from 0 to 1000." };
  }
  if (!confirmed) {
    return { error: "Confirm that you want to replace the carried starting MMR values." };
  }

  const [targetSeason, sourceSeason, minimumMmrRows] = await Promise.all([
    prisma.season.findUnique({
      where: { id: targetSeasonId },
      select: { id: true, category: true },
    }),
    prisma.season.findUnique({
      where: { id: sourceSeasonId },
      select: { id: true, category: true },
    }),
    prisma.$queryRaw<{ minimumMmr: number }[]>`
      SELECT "minimumMmr" AS "minimumMmr"
      FROM "Season"
      WHERE "id" = ${targetSeasonId}
      LIMIT 1
    `,
  ]);

  if (!targetSeason || !sourceSeason) return { error: "One of the seasons was not found." };
  if (
    normalizeSeasonCategory(targetSeason.category) !==
    normalizeSeasonCategory(sourceSeason.category)
  ) {
    return { error: "Carryover seasons must use the same category." };
  }

  const minimumMmr = Number(minimumMmrRows[0]?.minimumMmr ?? DEFAULT_MINIMUM_MMR);
  const carryoverMinimumMmr =
    rawCarryoverMinimumMmr === "" ? minimumMmr : Number(rawCarryoverMinimumMmr);
  const carryoverMaximumMmr =
    rawCarryoverMaximumMmr === "" ? MAX_MMR : Number(rawCarryoverMaximumMmr);
  if (
    !Number.isFinite(carryoverMinimumMmr) ||
    !Number.isInteger(carryoverMinimumMmr) ||
    carryoverMinimumMmr < minimumMmr ||
    carryoverMinimumMmr > MAX_MMR
  ) {
    return {
      error: `Starting MMR floor must be a whole number from ${minimumMmr} to ${MAX_MMR}.`,
    };
  }
  if (
    !Number.isFinite(carryoverMaximumMmr) ||
    !Number.isInteger(carryoverMaximumMmr) ||
    carryoverMaximumMmr < carryoverMinimumMmr ||
    carryoverMaximumMmr > MAX_MMR
  ) {
    return {
      error: `Starting MMR ceiling must be a whole number from ${carryoverMinimumMmr} to ${MAX_MMR}.`,
    };
  }
  let replacedCount = 0;

  await prisma.$transaction(
    async (tx) => {
      const [carryoverRows, protectedPlacements] = await Promise.all([
        getSeasonCarryoverRows(
          tx,
          sourceSeasonId,
          carryoverPercent,
          carryoverMinimumMmr,
          carryoverMaximumMmr
        ),
        tx.playerSeasonPlacement.findMany({
          where: { seasonId: targetSeasonId, source: { not: "CARRYOVER" } },
          select: { playerId: true },
        }),
      ]);
      const protectedPlayerIds = new Set(protectedPlacements.map((row) => row.playerId));
      const replacementRows = carryoverRows.filter(
        (row) => !protectedPlayerIds.has(row.playerId)
      );

      await tx.playerSeasonPlacement.deleteMany({
        where: { seasonId: targetSeasonId, source: "CARRYOVER" },
      });
      if (replacementRows.length > 0) {
        await tx.playerSeasonPlacement.createMany({
          data: replacementRows.map((row) => ({
            seasonId: targetSeasonId,
            playerId: row.playerId,
            mmr: row.mmr,
            source: "CARRYOVER",
          })),
        });
      }
      replacedCount = replacementRows.length;

      const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, targetSeasonId);
      await recalculateSeasonMmr(tx, targetSeasonId, baseMmrByPlayerId, {
        forceRecalculateImportedMogis: true,
      });
    },
    { timeout: 120000 }
  );

  const mogis = await prisma.mogi.findMany({
    where: { seasonId: targetSeasonId },
    select: { id: true },
  });
  revalidatePath("/admin/seasons");
  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
  revalidatePath("/records");
  revalidatePath("/seasons");
  revalidatePath("/stats");
  revalidatePath(`/seasons/${targetSeasonId}`);
  for (const mogi of mogis) revalidatePath(`/mogis/${mogi.id}`);

  return {
    success: `Rebalanced ${replacedCount} carried players and recalculated the season.`,
  };
}

export async function updateSeasonMinimumMmrAction(
  _prevState: SeasonMinimumMmrFormState,
  formData: FormData
): Promise<SeasonMinimumMmrFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const seasonId = String(formData.get("seasonId") ?? "");
  const minimumMmr = Number(formData.get("minimumMmr") ?? DEFAULT_MINIMUM_MMR);
  if (!seasonId) return { error: "Season is required." };
  if (
    !Number.isFinite(minimumMmr) ||
    !Number.isInteger(minimumMmr) ||
    minimumMmr < MIN_MMR ||
    minimumMmr > MAX_MMR
  ) {
    return { error: `Minimum MMR cap must be between ${MIN_MMR} and ${MAX_MMR}.` };
  }

  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true, startingMmr: true },
  });
  if (!season) return { error: "Season not found." };
  if (minimumMmr > season.startingMmr) {
    return { error: "Minimum MMR cap can't be higher than the season's starting MMR." };
  }

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`
        UPDATE "Season"
        SET "minimumMmr" = ${minimumMmr}
        WHERE "id" = ${seasonId}
      `;
      const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, seasonId);
      await recalculateSeasonMmr(tx, seasonId, baseMmrByPlayerId);
    },
    { timeout: 120000 }
  );

  const mogis = await prisma.mogi.findMany({
    where: { seasonId },
    select: { id: true },
  });

  revalidatePath("/admin/seasons");
  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
  revalidatePath("/seasons");
  revalidatePath(`/seasons/${seasonId}`);
  for (const mogi of mogis) {
    revalidatePath(`/mogis/${mogi.id}`);
  }

  return { success: "Minimum MMR cap saved and season MMR recalculated." };
}

export async function updateSeasonNameAction(
  _prevState: SeasonNameFormState,
  formData: FormData
): Promise<SeasonNameFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const seasonId = String(formData.get("seasonId") ?? "");
  const name = String(formData.get("name") ?? "").trim();

  if (!seasonId) return { error: "Season is required." };
  if (name.length < 1 || name.length > 80) {
    return { error: "Season name must be 1-80 characters." };
  }

  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true },
  });
  if (!season) return { error: "Season not found." };

  const mogis = await prisma.$transaction(async (tx) => {
    await tx.season.update({
      where: { id: seasonId },
      data: { name },
    });
    return tx.mogi.findMany({
      where: { seasonId },
      select: { id: true },
    });
  });

  revalidatePath("/admin");
  revalidatePath("/admin/mogis");
  revalidatePath("/admin/players");
  revalidatePath("/admin/seasons");
  revalidatePath("/leaderboard");
  revalidatePath("/records");
  revalidatePath("/seasons");
  revalidatePath("/stats");
  revalidatePath(`/seasons/${seasonId}`);
  for (const mogi of mogis) {
    revalidatePath(`/mogis/${mogi.id}`);
  }

  return { success: "Season renamed." };
}

export async function updateSeasonMmrFormulaAction(
  _prevState: SeasonMmrFormulaFormState,
  formData: FormData
): Promise<SeasonMmrFormulaFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const seasonId = String(formData.get("seasonId") ?? "");
  if (!seasonId) return { error: "Season is required." };

  const parsed = parseMmrFormulaSettings(formData.get("formulaJson"));
  if ("error" in parsed) return { error: parsed.error };

  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true },
  });
  if (!season) return { error: "Season not found." };

  await prisma.$transaction(
    async (tx) => {
      await upsertSeasonMmrFormulaSettings(tx, seasonId, parsed.settings);
      const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, seasonId);
      await recalculateSeasonMmr(tx, seasonId, baseMmrByPlayerId, {
        forceRecalculateImportedMogis: true,
      });
    },
    { timeout: 120000 }
  );

  const mogis = await prisma.mogi.findMany({
    where: { seasonId },
    select: { id: true },
  });

  revalidatePath("/admin/seasons");
  revalidatePath(`/admin/seasons/${seasonId}/formula`);
  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
  revalidatePath("/records");
  revalidatePath("/seasons");
  revalidatePath(`/seasons/${seasonId}`);
  for (const mogi of mogis) {
    revalidatePath(`/mogis/${mogi.id}`);
  }

  return { success: "MMR formula saved and season MMR recalculated." };
}

export async function updateSeasonPlacementRulesAction(
  _prevState: SeasonPlacementRulesFormState,
  formData: FormData
): Promise<SeasonPlacementRulesFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const seasonId = String(formData.get("seasonId") ?? "");
  if (!seasonId) return { error: "Season is required." };

  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true, category: true },
  });
  if (!season) return { error: "Season not found." };

  const category = normalizeSeasonCategory(season.category);
  const rankTiers = await getSeasonRankTiers(season.id);
  const parsed = parsePlacementRules(
    formData.get("rulesJson"),
    category,
    rankTiers
  );
  if ("error" in parsed) return { error: parsed.error };

  await prisma.$transaction(
    async (tx) => {
      await replaceSeasonPlacementRules(tx, seasonId, parsed.rules);
      await tx.$executeRaw`
        DELETE FROM "PlayerSeasonPlacement"
        WHERE "seasonId" = ${seasonId}
          AND "source" = 'AUTO'
      `;
      const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, seasonId);
      await recalculateSeasonMmr(tx, seasonId, baseMmrByPlayerId);
    },
    { timeout: 120000 }
  );

  const mogis = await prisma.mogi.findMany({
    where: { seasonId },
    select: { id: true },
  });

  revalidatePath("/admin/seasons");
  revalidatePath(`/admin/seasons/${seasonId}/placements`);
  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
  revalidatePath("/records");
  revalidatePath("/seasons");
  revalidatePath("/stats");
  revalidatePath(`/seasons/${seasonId}`);
  for (const mogi of mogis) {
    revalidatePath(`/mogis/${mogi.id}`);
  }

  return { success: "Placement rules saved and automatic placements recalculated." };
}

export async function setActiveSeasonAction(
  _prevState: SetActiveSeasonFormState,
  formData: FormData
): Promise<SetActiveSeasonFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const seasonId = String(formData.get("seasonId") ?? "");
  if (!seasonId) return { error: "Season is required." };

  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: {
      id: true,
      name: true,
      category: true,
      isActive: true,
      startingMmr: true,
      usesExplicitPlayerBase: true,
    },
  });
  if (!season) return { error: "Season not found." };
  if (season.isActive) return { success: `${season.name} is already active.` };

  await prisma.$transaction(
    async (tx) => {
      await tx.season.updateMany({
        where: { category: season.category, isActive: true, id: { not: seasonId } },
        data: { isActive: false },
      });
      await tx.season.update({
        where: { id: seasonId },
        data: { isActive: true },
      });

      const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, seasonId);
      if (!season.usesExplicitPlayerBase) {
        const activePlayers = await tx.player.findMany({
          where: { isActive: true },
          select: { id: true },
        });
        for (const player of activePlayers) {
          if (!baseMmrByPlayerId.has(player.id)) {
            baseMmrByPlayerId.set(player.id, season.startingMmr);
          }
        }
      }

      await recalculateSeasonMmr(tx, seasonId, baseMmrByPlayerId);
    },
    { timeout: 120000 }
  );

  const mogis = await prisma.mogi.findMany({
    where: { seasonId },
    select: { id: true },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/mogis");
  revalidatePath("/admin/players");
  revalidatePath("/admin/seasons");
  revalidatePath("/leaderboard");
  revalidatePath("/records");
  revalidatePath("/seasons");
  revalidatePath("/stats");
  revalidatePath(`/seasons/${seasonId}`);
  for (const mogi of mogis) {
    revalidatePath(`/mogis/${mogi.id}`);
  }

  return { success: `${season.name} is now active.` };
}

export async function deleteSeasonAction(
  _prevState: SeasonDeleteFormState,
  formData: FormData
): Promise<SeasonDeleteFormState> {
  if (!(await isCurrentAdminOwner())) {
    return { error: "Only the owner can delete seasons." };
  }

  const seasonId = String(formData.get("seasonId") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "").trim();
  if (!seasonId) return { error: "Season is required." };
  if (confirmation !== "CONFIRM") {
    return { error: "Type CONFIRM exactly to delete this season." };
  }

  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: {
      id: true,
      name: true,
      category: true,
      mogis: { select: { id: true } },
    },
  });
  if (!season) return { error: "Season not found." };

  const mogiIds = season.mogis.map((mogi) => mogi.id);

  try {
    await prisma.$transaction(
      async (tx) => {
        if (mogiIds.length > 0) {
          await tx.discordMogiSubmission.deleteMany({
            where: { mogiId: { in: mogiIds } },
          });
          await tx.mogi.deleteMany({ where: { id: { in: mogiIds } } });
        }
        await tx.season.delete({ where: { id: seasonId } });
      },
      { timeout: 120000 }
    );
  } catch (error) {
    console.error("Season delete failed", error);
    return { error: "Could not delete this season." };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/mogis");
  revalidatePath("/admin/players");
  revalidatePath("/admin/seasons");
  revalidatePath("/leaderboard");
  revalidatePath("/records");
  revalidatePath("/seasons");
  revalidatePath("/stats");
  revalidatePath(`/seasons/${seasonId}`);
  for (const mogiId of mogiIds) {
    revalidatePath(`/mogis/${mogiId}`);
  }

  return {
    success: `Deleted ${season.name} and ${mogiIds.length} mogi${
      mogiIds.length === 1 ? "" : "s"
    }.`,
  };
}
