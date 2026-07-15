import "server-only";

import { prisma } from "@/lib/prisma";
import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import { competitionRanks } from "@/lib/ranking";
import { getRankForMmr, getRankIndex } from "@/lib/ranks";
import { categoryLabel, normalizeSeasonCategory } from "@/lib/season-categories";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import type { MogiTeamRow } from "@/lib/mogi-view-types";
import { formatMogiTierLabel } from "@/lib/mogi-tier";

export type MogiResultsData = {
  eventNumber: number;
  formatLabel: string;
  playedAt: Date;
  raceCount: number;
  resultId: string;
  teams: MogiTeamRow[];
  tierLabel: string;
};

export async function getMogiResultsData(mogiId: string): Promise<MogiResultsData | null> {
  const mogi = await prisma.mogi.findUnique({
    where: { id: mogiId },
    include: {
      season: true,
      teams: {
        include: {
          players: {
            include: { player: true },
            orderBy: [{ slotIndex: "asc" }, { isSubstitute: "asc" }, { id: "asc" }],
          },
        },
        orderBy: { rank: "asc" },
      },
    },
  });
  if (!mogi) return null;

  const [rankTiers, seasonMogis] = await Promise.all([
    getSeasonRankTiers(mogi.seasonId),
    prisma.mogi.findMany({
      where: { seasonId: mogi.seasonId },
      orderBy: [{ playedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    }),
  ]);

  const tierIndex = (name: string) => getRankIndex(name, rankTiers);
  const eventNumber = seasonMogis.findIndex((seasonMogi) => seasonMogi.id === mogi.id) + 1;
  const resultId = eventNumber > 0 ? eventNumber.toString() : "-";

  const flatPlayers = mogi.teams.flatMap((team) => team.players);
  const individualRanks = competitionRanks(flatPlayers.map((player) => player.score));
  const individualRankByMogiPlayerId = new Map(
    flatPlayers.map((player, index) => [player.id, individualRanks[index].rank])
  );

  const teams: MogiTeamRow[] = mogi.teams.map((team) => ({
    id: team.id,
    tag: team.tag,
    rank: team.rank,
    score: team.score,
    players: team.players.map((mogiPlayer) => {
      const tierBefore = getRankForMmr(mogiPlayer.mmrBefore, rankTiers).name;
      const tierAfter = getRankForMmr(mogiPlayer.mmrAfter, rankTiers).name;
      const tierChange =
        tierIndex(tierAfter) > tierIndex(tierBefore)
          ? ("promoted" as const)
          : tierIndex(tierAfter) < tierIndex(tierBefore)
            ? ("demoted" as const)
            : null;

      return {
        id: mogiPlayer.id,
        playerId: mogiPlayer.player.id,
        name: mogiPlayer.player.name,
        discordId: mogiPlayer.player.discordId,
        raceScores: mogiPlayer.raceScores.split("|").map(Number),
        score: mogiPlayer.score,
        individualRank: individualRankByMogiPlayerId.get(mogiPlayer.id)!,
        mmrChange: mogiPlayer.mmrChange,
        mmrAfter: mogiPlayer.mmrAfter,
        isSubstitute: mogiPlayer.isSubstitute,
        subInRace: mogiPlayer.subInRace,
        subOutRace: mogiPlayer.subOutRace,
        subPenalty: mogiPlayer.subPenalty,
        didNotFinish: mogiPlayer.didNotFinish,
        tierChange,
        tierBeforeName: tierBefore,
        tierAfterName: tierAfter,
      };
    }),
  }));

  return {
    eventNumber,
    formatLabel: `${categoryLabel(normalizeSeasonCategory(mogi.season.category))} ${MOGI_FORMAT_LABELS[mogi.format]}`,
    playedAt: mogi.playedAt,
    raceCount: mogi.raceCount,
    resultId,
    teams,
    tierLabel: formatMogiTierLabel(mogi.tier),
  };
}
