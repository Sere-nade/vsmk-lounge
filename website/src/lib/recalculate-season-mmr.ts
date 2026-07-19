import type { MogiFormat, Prisma } from "@/generated/prisma/client";
import { calculateMogiPlayerMmrChanges } from "@/lib/mmr";
import { getSeasonMmrFormulaSettings } from "@/lib/mmr-formula-settings";
import { clampMmr, DEFAULT_MINIMUM_MMR } from "@/lib/mmr-limits";
import { placementMmrForScore } from "@/lib/placement-mmr";
import { competitionRanks } from "@/lib/ranking";
import { DEFAULT_RANK_TIERS, normalizeRankTiers, type RankTier } from "@/lib/ranks";
import { getSeasonPlacementRules } from "@/lib/season-placement-rules";
import { normalizeSeasonCategory, type SeasonCategory } from "@/lib/season-categories";
import { adjustMmrChangeForSubstitution } from "@/lib/substitution-mmr";
import type { PlacementRule } from "@/lib/placement-mmr";

type TransactionClient = Prisma.TransactionClient;
type SeasonBaseMmrClient = Pick<
  Prisma.TransactionClient,
  "playerSeasonPlacement" | "mogiPlayer" | "mmrAdjustment"
>;
type RecalculateMogiPlayer = {
  id: string;
  playerId: string;
  mmrBefore: number;
  mmrAfter: number;
  score: number;
  slotIndex: number | null;
  isSubstitute: boolean;
  subInRace: number | null;
  subOutRace: number | null;
  subPenalty: number;
};

type RecalculateEvent =
  | {
      createdAt: Date;
      id: string;
      kind: "mogi";
      playedAt: Date;
      raceCount: number;
      format: MogiFormat;
    }
  | {
      adjustedAt: Date;
      amount: number;
      createdAt: Date;
      id: string;
      kind: "adjustment";
      playerId: string;
    };

type RecalculateSeasonMmrOptions = {
  forceRecalculateImportedMogis?: boolean;
};

function isHlorenziImportedMogi(mogiId: string): boolean {
  return mogiId.startsWith("hlorenzi_match_");
}

export async function getSeasonBaseMmrByPlayerId(
  tx: SeasonBaseMmrClient,
  seasonId: string
): Promise<Map<string, number>> {
  const placements = await tx.playerSeasonPlacement.findMany({
    where: { seasonId },
    select: { playerId: true, mmr: true },
  });

  return new Map(
    placements.map((placement): [string, number] => [placement.playerId, placement.mmr])
  );
}

export async function getCurrentSeasonMmrStateByPlayerId(
  tx: Pick<TransactionClient, "mogiPlayer" | "mmrAdjustment" | "playerSeasonPlacement">,
  seasonId: string,
  playerIds: string[],
  startingMmr: number
): Promise<Map<string, { mmr: number; peakMmr: number }>> {
  const uniquePlayerIds = [...new Set(playerIds)];
  if (uniquePlayerIds.length === 0) return new Map();

  const placements = await tx.playerSeasonPlacement.findMany({
    where: { seasonId, playerId: { in: uniquePlayerIds } },
    select: { playerId: true, mmr: true },
  });
  const placementMmrByPlayerId = new Map(
    placements.map((placement): [string, number] => [placement.playerId, placement.mmr])
  );

  const stateByPlayerId = new Map<string, { mmr: number; peakMmr: number }>(
    placements.map((placement): [string, { mmr: number; peakMmr: number }] => [
      placement.playerId,
      { mmr: placement.mmr, peakMmr: placement.mmr },
    ])
  );

  const [mogiPlayers, adjustments] = await Promise.all([
    tx.mogiPlayer.findMany({
      where: { playerId: { in: uniquePlayerIds }, mogiTeam: { mogi: { seasonId } } },
      orderBy: [
        { mogiTeam: { mogi: { playedAt: "asc" } } },
        { mogiTeam: { mogi: { createdAt: "asc" } } },
        { id: "asc" },
      ],
      select: {
        id: true,
        playerId: true,
        mmrBefore: true,
        mmrAfter: true,
        mogiTeam: {
          select: {
            mogi: { select: { playedAt: true, createdAt: true } },
          },
        },
      },
    }),
    tx.mmrAdjustment.findMany({
      where: { seasonId, playerId: { in: uniquePlayerIds } },
      orderBy: [{ adjustedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        playerId: true,
        mmrBefore: true,
        mmrAfter: true,
        adjustedAt: true,
        createdAt: true,
      },
    }),
  ]);

  const events = [
    ...mogiPlayers.map((mogiPlayer) => ({
      createdAt: mogiPlayer.mogiTeam.mogi.createdAt,
      id: mogiPlayer.id,
      mmrAfter: mogiPlayer.mmrAfter,
      mmrBefore: mogiPlayer.mmrBefore,
      occurredAt: mogiPlayer.mogiTeam.mogi.playedAt,
      playerId: mogiPlayer.playerId,
    })),
    ...adjustments.map((adjustment) => ({
      createdAt: adjustment.createdAt,
      id: adjustment.id,
      mmrAfter: adjustment.mmrAfter,
      mmrBefore: adjustment.mmrBefore,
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
    const placementMmr = placementMmrByPlayerId.get(event.playerId) ?? event.mmrBefore;
    const previous = stateByPlayerId.get(event.playerId) ?? {
      mmr: placementMmr,
      peakMmr: placementMmr,
    };
    stateByPlayerId.set(event.playerId, {
      mmr: event.mmrAfter,
      peakMmr: Math.max(previous.peakMmr, event.mmrBefore, event.mmrAfter),
    });
  }

  return stateByPlayerId;
}

async function recalculateMogi(
  tx: TransactionClient,
  mogi: { id: string; raceCount: number; format: MogiFormat },
  currentMmrForPlayer: (playerId: string) => number,
  currentMmrByPlayerId: Map<string, number>,
  peakMmrByPlayerId: Map<string, number>,
  touchedPlayerIds: Set<string>,
  playerIdsWithPriorResults: Set<string>,
  baseMmrByPlayerId: Map<string, number>,
  minimumMmr: number,
  formula: Awaited<ReturnType<typeof getSeasonMmrFormulaSettings>>,
  category: SeasonCategory,
  rankTiers: RankTier[],
  placementRules: PlacementRule[],
  startingMmr: number,
  seasonId: string,
  forceRecalculateImportedMogis: boolean
): Promise<void> {
  const teams = await tx.mogiTeam.findMany({
    where: { mogiId: mogi.id },
    orderBy: { id: "asc" },
    include: {
      players: { orderBy: [{ slotIndex: "asc" }, { isSubstitute: "asc" }, { id: "asc" }] },
    },
  });

  if (
    isHlorenziImportedMogi(mogi.id) &&
    formula.algorithm === "HLORENZI" &&
    !forceRecalculateImportedMogis
  ) {
    const teamScores = teams.map((team) => team.score);
    const teamRanks = competitionRanks(teamScores);

    for (let teamIndex = 0; teamIndex < teams.length; teamIndex++) {
      const team = teams[teamIndex];
      await tx.mogiTeam.update({
        where: { id: team.id },
        data: {
          rank: teamRanks[teamIndex].rank,
          isTied: teamRanks[teamIndex].isTied,
        },
      });

      for (const player of team.players) {
        if (!currentMmrByPlayerId.has(player.playerId)) {
          currentMmrByPlayerId.set(player.playerId, player.mmrBefore);
          peakMmrByPlayerId.set(player.playerId, player.mmrBefore);
        }

        touchedPlayerIds.add(player.playerId);
        playerIdsWithPriorResults.add(player.playerId);
        currentMmrByPlayerId.set(player.playerId, player.mmrAfter);
        peakMmrByPlayerId.set(
          player.playerId,
          Math.max(
            peakMmrByPlayerId.get(player.playerId) ?? player.mmrBefore,
            player.mmrBefore,
            player.mmrAfter
          )
        );
      }
    }

    return;
  }

  for (const team of teams) {
    for (const player of team.players) {
      const baseMmr = baseMmrByPlayerId.get(player.playerId);
      const shouldAutoPlace =
        !playerIdsWithPriorResults.has(player.playerId) &&
        baseMmr == null;
      if (!shouldAutoPlace) continue;
      const placementMmr = placementMmrForScore({
        category,
        fallbackMmr: startingMmr,
        participant: {
          isSubstitute: player.isSubstitute,
          score: player.score,
          subInRace: player.subInRace,
          subOutRace: player.subOutRace,
        },
        raceCount: mogi.raceCount,
        rankTiers,
        placementRules,
      });
      baseMmrByPlayerId.set(player.playerId, placementMmr);
      currentMmrByPlayerId.set(player.playerId, placementMmr);
      peakMmrByPlayerId.set(player.playerId, placementMmr);
      await tx.playerSeasonPlacement.upsert({
        where: { seasonId_playerId: { seasonId, playerId: player.playerId } },
        create: {
          seasonId,
          playerId: player.playerId,
          mmr: placementMmr,
          source: "AUTO",
        },
        update: {
          mmr: placementMmr,
          source: "AUTO",
        },
      });
    }
  }

  const slotsByTeam = teams.map((team) => slotsForTeam(team.players));
  const teamScores = teams.map((team) => team.score);
  const teamRanks = competitionRanks(teamScores);
  const playerChangesByTeam = calculateMogiPlayerMmrChanges(
    teams.map((team, teamIndex) => ({
      score: team.score,
      avgMmr:
        slotsByTeam[teamIndex].reduce(
          (sum, slot) => sum + currentMmrForPlayer(slot.ratingPlayer.playerId),
          0
        ) / slotsByTeam[teamIndex].length,
      playerMmrs: slotsByTeam[teamIndex].map((slot) =>
        currentMmrForPlayer(slot.ratingPlayer.playerId)
      ),
    })),
    mogi.raceCount,
    formula
  );

  for (let teamIndex = 0; teamIndex < teams.length; teamIndex++) {
    const team = teams[teamIndex];

    await tx.mogiTeam.update({
      where: { id: team.id },
      data: {
        rank: teamRanks[teamIndex].rank,
        isTied: teamRanks[teamIndex].isTied,
      },
    });

    const slotPositionByIndex = new Map(
      slotsByTeam[teamIndex].map((slot, slotPosition) => [slot.slotIndex, slotPosition])
    );

    for (let playerIndex = 0; playerIndex < team.players.length; playerIndex += 1) {
      const player = team.players[playerIndex];
      const slotPosition = slotPositionByIndex.get(player.slotIndex ?? playerIndex) ?? playerIndex;
      const rawChange = playerChangesByTeam[teamIndex]?.[slotPosition] ?? 0;
      const change = adjustMmrChangeForSubstitution(
        rawChange,
        player,
        mogi.raceCount,
        team.players,
        { applyReducedLoss: mogi.format !== "TEAMS_6" }
      );
      const mmrBefore = currentMmrForPlayer(player.playerId);
      const mmrAfter = clampMmr(mmrBefore + change, minimumMmr);
      const mmrChange = mmrAfter - mmrBefore;
      touchedPlayerIds.add(player.playerId);
      playerIdsWithPriorResults.add(player.playerId);
      currentMmrByPlayerId.set(player.playerId, mmrAfter);
      peakMmrByPlayerId.set(
        player.playerId,
        Math.max(peakMmrByPlayerId.get(player.playerId) ?? mmrBefore, mmrAfter)
      );

      await tx.mogiPlayer.update({
        where: { id: player.id },
        data: {
          mmrBefore,
          mmrAfter,
          mmrChange,
        },
      });
    }
  }
}

function slotsForTeam(players: RecalculateMogiPlayer[]) {
  const bySlot = new Map<number, RecalculateMogiPlayer[]>();
  players.forEach((player, index) => {
    const slotIndex = player.slotIndex ?? index;
    bySlot.set(slotIndex, [...(bySlot.get(slotIndex) ?? []), player]);
  });

  return [...bySlot.entries()]
    .sort(([a], [b]) => a - b)
    .map(([slotIndex, slotPlayers]) => ({
      slotIndex,
      players: slotPlayers,
      ratingPlayer: slotPlayers.find((player) => !player.isSubstitute) ?? slotPlayers[0],
    }));
}

async function recalculateAdjustment(
  tx: TransactionClient,
  adjustment: { amount: number; id: string; playerId: string },
  currentMmrForPlayer: (playerId: string) => number,
  currentMmrByPlayerId: Map<string, number>,
  peakMmrByPlayerId: Map<string, number>,
  touchedPlayerIds: Set<string>,
  playerIdsWithPriorResults: Set<string>,
  minimumMmr: number
): Promise<void> {
  const mmrBefore = currentMmrForPlayer(adjustment.playerId);
  const mmrAfter = clampMmr(mmrBefore + adjustment.amount, minimumMmr);

  touchedPlayerIds.add(adjustment.playerId);
  playerIdsWithPriorResults.add(adjustment.playerId);
  currentMmrByPlayerId.set(adjustment.playerId, mmrAfter);
  peakMmrByPlayerId.set(
    adjustment.playerId,
    Math.max(peakMmrByPlayerId.get(adjustment.playerId) ?? mmrBefore, mmrAfter)
  );

  await tx.mmrAdjustment.update({
    where: { id: adjustment.id },
    data: { mmrBefore, mmrAfter },
  });
}

export async function recalculateSeasonMmr(
  tx: TransactionClient,
  seasonId: string,
  baseMmrByPlayerId: Map<string, number>,
  options: RecalculateSeasonMmrOptions = {}
): Promise<void> {
  const season = await tx.season.findUniqueOrThrow({
    where: { id: seasonId },
    select: {
      category: true,
      isActive: true,
      startingMmr: true,
      usesExplicitPlayerBase: true,
    },
  });
  const category = normalizeSeasonCategory(season.category);
  const rankTierRows = await tx.$queryRaw<RankTier[]>`
    SELECT "name", "minMmr", "color", "icon"
    FROM "SeasonRankTier"
    WHERE "seasonId" = ${seasonId}
    ORDER BY "position" ASC
  `;
  const rankTiers = normalizeRankTiers(rankTierRows.length > 0 ? rankTierRows : DEFAULT_RANK_TIERS);
  const placementRules = await getSeasonPlacementRules(tx, seasonId, category);
  const minimumMmrRows = await tx.$queryRaw<{ minimumMmr: number }[]>`
    SELECT "minimumMmr" AS "minimumMmr"
    FROM "Season"
    WHERE "id" = ${seasonId}
    LIMIT 1
  `;
  const minimumMmr = Number(minimumMmrRows[0]?.minimumMmr ?? DEFAULT_MINIMUM_MMR);
  const formula = await getSeasonMmrFormulaSettings(tx, seasonId);
  const [mogis, adjustments] = await Promise.all([
    tx.mogi.findMany({
      where: { seasonId },
      orderBy: [{ playedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { id: true, raceCount: true, format: true, playedAt: true, createdAt: true },
    }),
    tx.mmrAdjustment.findMany({
      where: { seasonId },
      orderBy: [{ adjustedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { id: true, playerId: true, amount: true, adjustedAt: true, createdAt: true },
    }),
  ]);

  const events: RecalculateEvent[] = [
    ...mogis.map((mogi) => ({
      createdAt: mogi.createdAt,
      id: mogi.id,
      kind: "mogi" as const,
      playedAt: mogi.playedAt,
      raceCount: mogi.raceCount,
      format: mogi.format,
    })),
    ...adjustments.map((adjustment) => ({
      adjustedAt: adjustment.adjustedAt,
      amount: adjustment.amount,
      createdAt: adjustment.createdAt,
      id: adjustment.id,
      kind: "adjustment" as const,
      playerId: adjustment.playerId,
    })),
  ].sort((a, b) => {
    const aTime = (a.kind === "mogi" ? a.playedAt : a.adjustedAt).getTime();
    const bTime = (b.kind === "mogi" ? b.playedAt : b.adjustedAt).getTime();
    return aTime - bTime || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
  });

  const currentMmrByPlayerId = new Map(baseMmrByPlayerId);
  const peakMmrByPlayerId = new Map(baseMmrByPlayerId);
  const touchedPlayerIds = new Set(baseMmrByPlayerId.keys());
  const playerIdsWithPriorResults = new Set<string>();

  const currentMmrForPlayer = (playerId: string) => {
    if (!currentMmrByPlayerId.has(playerId)) {
      currentMmrByPlayerId.set(playerId, season.startingMmr);
      peakMmrByPlayerId.set(playerId, season.startingMmr);
    }
    return currentMmrByPlayerId.get(playerId)!;
  };

  for (const event of events) {
    if (event.kind === "mogi") {
      await recalculateMogi(
        tx,
        event,
        currentMmrForPlayer,
        currentMmrByPlayerId,
        peakMmrByPlayerId,
        touchedPlayerIds,
        playerIdsWithPriorResults,
        baseMmrByPlayerId,
        minimumMmr,
        formula,
        category,
        rankTiers,
        placementRules,
        season.startingMmr,
        seasonId,
        Boolean(options.forceRecalculateImportedMogis)
      );
    } else {
      await recalculateAdjustment(
        tx,
        event,
        currentMmrForPlayer,
        currentMmrByPlayerId,
        peakMmrByPlayerId,
        touchedPlayerIds,
        playerIdsWithPriorResults,
        minimumMmr
      );
    }
  }

  if (!season.isActive) return;

  for (const playerId of touchedPlayerIds) {
    const mmr = currentMmrByPlayerId.get(playerId) ?? baseMmrByPlayerId.get(playerId);
    if (mmr == null) continue;

    await tx.player.update({
      where: { id: playerId },
      data: {
        mmr,
        peakMmr: peakMmrByPlayerId.get(playerId) ?? mmr,
      },
    });
  }
}
