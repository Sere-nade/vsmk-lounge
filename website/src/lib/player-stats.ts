import { prisma } from "@/lib/prisma";
import { STANDARD_MOGI_RACES } from "@/lib/mogi-format";

export interface PlayerStats {
  totalMogis: number;
  wins: number;
  losses: number;
  winPercentage: number; // 0-100
  last10Wins: number;
  last10Losses: number;
  /** Positive = current win streak, negative = current loss streak, 0 = none/wash. */
  currentStreak: number;
  averageScore: number | null;
  averageScoreLast10: number | null;
  /** Average personal score of every teammate this player has been paired with,
   * across team-format mogis. Null if they've only played FFA. */
  partnerAverageScore: number | null;
  /** Same as partnerAverageScore, but only across this player's 10 most recent mogis. */
  partnerAverageScoreLast10: number | null;
}

export interface SeasonPlayerData {
  mmr: number;
  peakMmr: number;
  lowestMmr: number;
  stats: PlayerStats;
}

type MogiPlayerWithRelations = {
  id?: string;
  score: number;
  mmrChange: number;
  mmrBefore: number;
  mmrAfter: number;
  isSubstitute: boolean;
  subInRace: number | null;
  subOutRace: number | null;
  mogiTeam: {
    mogi: { playedAt: Date; createdAt: Date; raceCount: number };
    players: {
      id: string;
      score: number;
      isSubstitute: boolean;
      subInRace: number | null;
      subOutRace: number | null;
    }[];
  };
};

type MmrAdjustmentForStats = {
  id: string;
  adjustedAt: Date;
  createdAt: Date;
  mmrBefore: number;
  mmrAfter: number;
};

const MOGI_PLAYER_SELECT = {
  id: true,
  score: true,
  mmrChange: true,
  mmrBefore: true,
  mmrAfter: true,
  isSubstitute: true,
  subInRace: true,
  subOutRace: true,
  mogiTeam: {
    select: {
      mogi: { select: { playedAt: true, createdAt: true, raceCount: true } },
      players: {
        select: {
          id: true,
          score: true,
          isSubstitute: true,
          subInRace: true,
          subOutRace: true,
        },
      },
    },
  },
} as const;

function racesPlayed(mp: MogiPlayerWithRelations): number {
  const raceCount = Math.max(1, mp.mogiTeam.mogi.raceCount);
  if (mp.isSubstitute && mp.subInRace != null) {
    return Math.max(0, raceCount - mp.subInRace + 1);
  }
  if (mp.subOutRace != null) {
    return Math.max(0, mp.subOutRace);
  }
  return raceCount;
}

function scoreWeight(mp: MogiPlayerWithRelations): number {
  return Math.min(racesPlayed(mp) / STANDARD_MOGI_RACES, 1);
}

function scoreScaledToStandardRaceCount(mp: MogiPlayerWithRelations): number | null {
  const played = racesPlayed(mp);
  if (played <= 0) return null;
  return mp.score * (STANDARD_MOGI_RACES / played);
}

function weightedAverageScore(entries: MogiPlayerWithRelations[]): number | null {
  let total = 0;
  let totalWeight = 0;

  for (const mp of entries) {
    const scaledScore = scoreScaledToStandardRaceCount(mp);
    if (scaledScore == null) continue;

    const weight = scoreWeight(mp);
    if (weight <= 0) continue;

    total += scaledScore * weight;
    totalWeight += weight;
  }

  return totalWeight > 0 ? total / totalWeight : null;
}

function isSubEntry(mp: MogiPlayerWithRelations): boolean {
  return (mp.isSubstitute && mp.subInRace != null) || mp.subOutRace != null;
}

function computeStatsFromMogiPlayers(
  mogiPlayers: (MogiPlayerWithRelations & { id: string })[]
): PlayerStats {
  // Newest first.
  const sorted = [...mogiPlayers].sort((a, b) => {
    const playedAtDifference =
      b.mogiTeam.mogi.playedAt.getTime() - a.mogiTeam.mogi.playedAt.getTime();
    return (
      playedAtDifference ||
      b.mogiTeam.mogi.createdAt.getTime() - a.mogiTeam.mogi.createdAt.getTime()
    );
  });

  // A "win" is any normal mogi where this player kept or gained MMR. Losing
  // MMR (-1 or more) is a loss. Manual MMR adjustments are not included here.
  // Sub-in/sub-out rows do not count toward winrate, W-L last 10, or streaks.
  const isWin = (mp: MogiPlayerWithRelations) => mp.mmrChange >= 0;
  const isLoss = (mp: MogiPlayerWithRelations) => mp.mmrChange < 0;
  const recordEntries = sorted.filter((mp) => !isSubEntry(mp));

  const totalMogis = sorted.length;
  const wins = recordEntries.filter(isWin).length;
  const losses = recordEntries.filter(isLoss).length;
  const winPercentage = recordEntries.length > 0 ? (wins / recordEntries.length) * 100 : 0;

  const last10 = sorted.slice(0, 10);
  const last10RecordEntries = recordEntries.slice(0, 10);
  const last10Wins = last10RecordEntries.filter(isWin).length;
  const last10Losses = last10RecordEntries.filter(isLoss).length;

  let currentStreak = 0;
  if (recordEntries.length > 0 && isWin(recordEntries[0])) {
    while (currentStreak < recordEntries.length && isWin(recordEntries[currentStreak])) {
      currentStreak++;
    }
  } else if (recordEntries.length > 0 && isLoss(recordEntries[0])) {
    let i = 0;
    while (i < recordEntries.length && isLoss(recordEntries[i])) i++;
    currentStreak = -i;
  }

  const averageScore = weightedAverageScore(sorted);
  const averageScoreLast10 = weightedAverageScore(last10);

  const getPartnerScores = (entries: (MogiPlayerWithRelations & { id: string })[]) => {
    const scores: { score: number; weight: number }[] = [];
    for (const mp of entries) {
      for (const teammate of mp.mogiTeam.players) {
        if (teammate.id === mp.id) continue;

        const teammateEntry: MogiPlayerWithRelations = {
          ...teammate,
          mmrChange: 0,
          mmrBefore: 0,
          mmrAfter: 0,
          mogiTeam: mp.mogiTeam,
        };
        const scaledScore = scoreScaledToStandardRaceCount(teammateEntry);
        const weight = scoreWeight(teammateEntry);
        if (scaledScore != null && weight > 0) {
          scores.push({ score: scaledScore, weight });
        }
      }
    }
    return scores;
  };

  const partnerScores = getPartnerScores(sorted);
  const partnerScoresLast10 = getPartnerScores(last10);
  const partnerAverageScore =
    partnerScores.length > 0
      ? partnerScores.reduce((s, v) => s + v.score * v.weight, 0) /
        partnerScores.reduce((s, v) => s + v.weight, 0)
      : null;
  const partnerAverageScoreLast10 =
    partnerScoresLast10.length > 0
      ? partnerScoresLast10.reduce((s, v) => s + v.score * v.weight, 0) /
        partnerScoresLast10.reduce((s, v) => s + v.weight, 0)
      : null;

  return {
    totalMogis,
    wins,
    losses,
    winPercentage,
    last10Wins,
    last10Losses,
    currentStreak,
    averageScore,
    averageScoreLast10,
    partnerAverageScore,
    partnerAverageScoreLast10,
  };
}

function computeSeasonMmrFromMogiPlayers(
  mogiPlayers: MogiPlayerWithRelations[],
  adjustments: MmrAdjustmentForStats[],
  placementMmr: number
): { mmr: number; peakMmr: number; lowestMmr: number } {
  if (mogiPlayers.length === 0 && adjustments.length === 0) {
    return { mmr: placementMmr, peakMmr: placementMmr, lowestMmr: placementMmr };
  }

  const sortedAsc = [
    ...mogiPlayers.map((mp) => ({
      createdAt: mp.mogiTeam.mogi.createdAt,
      id: mp.id ?? "",
      mmrAfter: mp.mmrAfter,
      mmrBefore: mp.mmrBefore,
      occurredAt: mp.mogiTeam.mogi.playedAt,
    })),
    ...adjustments.map((adjustment) => ({
      createdAt: adjustment.createdAt,
      id: adjustment.id,
      mmrAfter: adjustment.mmrAfter,
      mmrBefore: adjustment.mmrBefore,
      occurredAt: adjustment.adjustedAt,
    })),
  ].sort((a, b) => {
    const playedAtDifference = a.occurredAt.getTime() - b.occurredAt.getTime();
    return (
      playedAtDifference ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.id.localeCompare(b.id)
    );
  });

  const mmr = sortedAsc[sortedAsc.length - 1].mmrAfter;
  // Peak/lowest reflect MMR actually observed during play - not the season's fixed
  // starting baseline, which individual players' real first-recorded MMR won't
  // necessarily match (e.g. players placed above/below it before their first mogi).
  const allValues = sortedAsc.flatMap((entry) => [entry.mmrBefore, entry.mmrAfter]);
  return { mmr, peakMmr: Math.max(...allValues), lowestMmr: Math.min(...allValues) };
}

export async function computeSeasonDataForPlayer(
  playerId: string,
  seasonId: string
): Promise<SeasonPlayerData> {
  const season = await prisma.season.findUniqueOrThrow({ where: { id: seasonId } });
  const [placement, mogiPlayers, adjustments] = await Promise.all([
    prisma.playerSeasonPlacement.findUnique({
      where: { seasonId_playerId: { seasonId, playerId } },
      select: { mmr: true },
    }),
    prisma.mogiPlayer.findMany({
      where: { playerId, mogiTeam: { mogi: { seasonId } } },
      select: MOGI_PLAYER_SELECT,
    }),
    prisma.mmrAdjustment.findMany({
      where: { playerId, seasonId },
      select: {
        id: true,
        adjustedAt: true,
        createdAt: true,
        mmrBefore: true,
        mmrAfter: true,
      },
    }),
  ]);

  const stats = computeStatsFromMogiPlayers(mogiPlayers);
  const { mmr, peakMmr, lowestMmr } = computeSeasonMmrFromMogiPlayers(
    mogiPlayers,
    adjustments,
    placement?.mmr ?? season.startingMmr
  );
  return { mmr, peakMmr, lowestMmr, stats };
}

type SeasonMogiPlayer = MogiPlayerWithRelations & { id: string; playerId: string };

/** Every result of a season. Players share their team and event, as a season can have thousands. */
async function loadSeasonMogiPlayers(seasonId: string): Promise<SeasonMogiPlayer[]> {
  const mogis = await prisma.mogi.findMany({
    where: { seasonId },
    select: {
      playedAt: true,
      createdAt: true,
      raceCount: true,
      teams: {
        select: {
          players: {
            select: {
              id: true,
              playerId: true,
              score: true,
              mmrChange: true,
              mmrBefore: true,
              mmrAfter: true,
              isSubstitute: true,
              subInRace: true,
              subOutRace: true,
            },
          },
        },
      },
    },
  });
  return mogis.flatMap(({ teams, ...mogi }) =>
    teams.flatMap(({ players }) => {
      const mogiTeam = { mogi, players };
      return players.map((player) => ({ ...player, mogiTeam }));
    })
  );
}

/** Bulk variant for the leaderboard - one query instead of one per player.
 * Legacy seasons include every active player. New explicit-player-base seasons only include
 * players who were carried into the season, played a mogi, or received a manual adjustment. */
export async function computeSeasonDataForAllPlayers(
  seasonId: string
): Promise<Map<string, SeasonPlayerData>> {
  const season = await prisma.season.findUniqueOrThrow({ where: { id: seasonId } });
  const [placements, allMogiPlayers, allAdjustments] = await Promise.all([
    prisma.playerSeasonPlacement.findMany({
      where: { seasonId },
      select: { playerId: true, mmr: true },
    }),
    loadSeasonMogiPlayers(seasonId),
    prisma.mmrAdjustment.findMany({
      where: { seasonId },
      select: {
        id: true,
        playerId: true,
        adjustedAt: true,
        createdAt: true,
        mmrBefore: true,
        mmrAfter: true,
      },
    }),
  ]);

  const legacyActivePlayers = season.usesExplicitPlayerBase
    ? []
    : await prisma.player.findMany({
        where: { isActive: true },
        select: { id: true },
      });

  const placementMmrByPlayerId = new Map(
    placements.map((placement): [string, number] => [placement.playerId, placement.mmr])
  );

  const byPlayer = new Map<string, SeasonMogiPlayer[]>();
  for (const mp of allMogiPlayers) {
    const list = byPlayer.get(mp.playerId) ?? [];
    list.push(mp);
    byPlayer.set(mp.playerId, list);
  }

  const adjustmentsByPlayer = new Map<string, MmrAdjustmentForStats[]>();
  for (const adjustment of allAdjustments) {
    const list = adjustmentsByPlayer.get(adjustment.playerId) ?? [];
    list.push(adjustment);
    adjustmentsByPlayer.set(adjustment.playerId, list);
  }

  const memberPlayerIds = new Set<string>([
    ...legacyActivePlayers.map((player) => player.id),
    ...placementMmrByPlayerId.keys(),
    ...byPlayer.keys(),
    ...adjustmentsByPlayer.keys(),
  ]);
  const activePlayers =
    memberPlayerIds.size > 0
      ? await prisma.player.findMany({
          where: { id: { in: [...memberPlayerIds] }, isActive: true },
          select: { id: true },
        })
      : [];

  const result = new Map<string, SeasonPlayerData>();
  for (const player of activePlayers) {
    const mogiPlayers = byPlayer.get(player.id) ?? [];
    const adjustments = adjustmentsByPlayer.get(player.id) ?? [];
    const stats = computeStatsFromMogiPlayers(mogiPlayers);
    const { mmr, peakMmr, lowestMmr } = computeSeasonMmrFromMogiPlayers(
      mogiPlayers,
      adjustments,
      placementMmrByPlayerId.get(player.id) ?? season.startingMmr
    );
    result.set(player.id, { mmr, peakMmr, lowestMmr, stats });
  }
  return result;
}
