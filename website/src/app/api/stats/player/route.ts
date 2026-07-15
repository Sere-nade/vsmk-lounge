import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { computeSeasonDataForAllPlayers, computeSeasonDataForPlayer } from "@/lib/player-stats";
import { competitionRanks } from "@/lib/ranking";
import { getRankForMmr } from "@/lib/ranks";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
  selectSeasonForCategory,
} from "@/lib/season-categories";
import { seasonQueryValue } from "@/lib/season-urls";
import { playerProfileHref, playerProfilePath, playerSlug } from "@/lib/player-urls";

export const dynamic = "force-dynamic";

function decodeRouteSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function absoluteUrl(pathOrUrl: string | null | undefined, origin: string): string | null {
  if (!pathOrUrl) return null;
  try {
    return new URL(pathOrUrl, origin).toString();
  } catch {
    return null;
  }
}

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function formatPlayerQuery(value: string | null): string {
  return decodeRouteSegment(String(value ?? "")).trim();
}

async function resolvePlayer(identifier: string) {
  const directMatch = await prisma.player.findFirst({
    where: {
      OR: [{ id: identifier }, { name: identifier }],
    },
  });
  if (directMatch) return directMatch;

  const normalizedIdentifier = identifier.toLowerCase();
  const routeSlug = playerSlug(identifier);
  const players = await prisma.player.findMany({ orderBy: { name: "asc" } });
  return (
    players.find((candidate) => candidate.name.toLowerCase() === normalizedIdentifier) ??
    players.find((candidate) => playerSlug(candidate.name) === routeSlug) ??
    null
  );
}

function signed(value: number): string {
  return `${value >= 0 ? "+" : ""}${value}`;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const playerQuery = formatPlayerQuery(
    url.searchParams.get("player") ?? url.searchParams.get("name")
  );
  if (!playerQuery) return jsonError("Missing player query.", 400);

  const player = await resolvePlayer(playerQuery);
  if (!player) return jsonError("Player not found.", 404);

  const requestedCategory = normalizeSeasonCategory(
    url.searchParams.get("category") ?? url.searchParams.get("ladder")
  );
  const seasonParam = url.searchParams.get("season") ?? undefined;
  const seasons = await prisma.season.findMany({ orderBy: { startDate: "desc" } });
  const selection = selectSeasonForCategory(seasons, seasonParam, requestedCategory);
  if (!selection) return jsonError(`No ${categoryLabel(requestedCategory)} season found.`, 404);

  const { category, selectedSeason } = selection;
  const categoryQuery = seasonCategoryQueryValue(category);
  const seasonQuery = seasonQueryValue(selectedSeason);
  const siteOrigin = process.env.PUBLIC_SITE_URL ?? url.origin;

  const [mogiPlayers, adjustments, seasonPlacement, seasonData, allSeasonData, rankTiers] =
    await Promise.all([
      prisma.mogiPlayer.findMany({
        where: { playerId: player.id, mogiTeam: { mogi: { seasonId: selectedSeason.id } } },
        include: {
          mogiTeam: {
            include: {
              mogi: {
                include: {
                  teams: { include: { players: true } },
                },
              },
            },
          },
        },
        orderBy: [
          { mogiTeam: { mogi: { playedAt: "desc" } } },
          { mogiTeam: { mogi: { createdAt: "desc" } } },
        ],
      }),
      prisma.mmrAdjustment.findMany({
        where: { playerId: player.id, seasonId: selectedSeason.id },
        orderBy: [{ adjustedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      }),
      prisma.playerSeasonPlacement.findUnique({
        where: { seasonId_playerId: { seasonId: selectedSeason.id, playerId: player.id } },
        select: { mmr: true },
      }),
      computeSeasonDataForPlayer(player.id, selectedSeason.id),
      computeSeasonDataForAllPlayers(selectedSeason.id),
      getSeasonRankTiers(selectedSeason.id),
    ]);

  const isPlacedOnLeaderboard = allSeasonData.has(player.id);
  const higherCount = isPlacedOnLeaderboard
    ? [...allSeasonData.values()].filter((data) => data.mmr > seasonData.mmr).length
    : 0;
  const totalActive = allSeasonData.size;
  const rankPosition = isPlacedOnLeaderboard ? higherCount + 1 : null;
  const percentile =
    rankPosition != null && totalActive > 0
      ? Math.round(((totalActive - rankPosition) / totalActive) * 100)
      : null;

  const historyRows = [
    ...mogiPlayers.map((mogiPlayer) => ({
      createdAt: mogiPlayer.mogiTeam.mogi.createdAt,
      id: mogiPlayer.id,
      kind: "mogi" as const,
      mmrAfter: mogiPlayer.mmrAfter,
      mmrBefore: mogiPlayer.mmrBefore,
      occurredAt: mogiPlayer.mogiTeam.mogi.playedAt,
      value: mogiPlayer,
    })),
    ...adjustments.map((adjustment) => ({
      createdAt: adjustment.createdAt,
      id: adjustment.id,
      kind: "adjustment" as const,
      mmrAfter: adjustment.mmrAfter,
      mmrBefore: adjustment.mmrBefore,
      occurredAt: adjustment.adjustedAt,
      value: adjustment,
    })),
  ].sort((a, b) => {
    const occurredAtDifference = b.occurredAt.getTime() - a.occurredAt.getTime();
    return (
      occurredAtDifference ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      b.id.localeCompare(a.id)
    );
  });

  const chronologicalHistoryRows = [...historyRows].reverse();
  const playerBaseMmr =
    seasonPlacement?.mmr ??
    chronologicalHistoryRows[0]?.mmrBefore ??
    (isPlacedOnLeaderboard ? selectedSeason.startingMmr : null);
  const chartData = chronologicalHistoryRows
    .flatMap((entry, index) =>
      index === 0
        ? [
            { date: entry.occurredAt.toISOString(), mmr: entry.mmrBefore },
            { date: entry.occurredAt.toISOString(), mmr: entry.mmrAfter },
          ]
        : [{ date: entry.occurredAt.toISOString(), mmr: entry.mmrAfter }]
    );

  const topScoreEntry =
    mogiPlayers.length > 0
      ? mogiPlayers.reduce((best, current) =>
          current.score > best.score ? current : best
        )
      : null;
  const topScore = topScoreEntry?.score ?? null;
  const last10MmrChange = mogiPlayers.slice(0, 10).reduce((sum, mp) => sum + mp.mmrChange, 0);
  const tier = isPlacedOnLeaderboard ? getRankForMmr(seasonData.mmr, rankTiers) : null;

  const latestMogis = mogiPlayers.slice(0, 10).map((mp) => {
    const mogi = mp.mogiTeam.mogi;
    let playerRank: number | null = mp.mogiTeam.rank;
    if (mogi.format === "FFA") {
      const playersByScore = mogi.teams.flatMap((team) => team.players);
      const playerIndex = playersByScore.findIndex((candidate) => candidate.id === mp.id);
      const individualRanks = competitionRanks(playersByScore.map((candidate) => candidate.score));
      playerRank = individualRanks[playerIndex]?.rank ?? null;
    }
    return {
      id: mogi.id,
      playedAt: mogi.playedAt.toISOString(),
      raceCount: mogi.raceCount,
      rank: playerRank,
      score: mp.score,
      mmrChange: mp.mmrChange,
      mmrAfter: mp.mmrAfter,
    };
  });

  return Response.json({
    category,
    season: {
      id: selectedSeason.id,
      name: selectedSeason.name,
      startingMmr: selectedSeason.startingMmr,
    },
    player: {
      id: player.id,
      name: player.name,
      countryCode: player.countryCode,
      url: absoluteUrl(
        playerProfileHref(player, seasonQuery, categoryQuery),
        siteOrigin
      ),
    },
    placement: {
      isPlaced: isPlacedOnLeaderboard,
      rank: rankPosition,
      total: totalActive,
      percentile,
      baseMmr: playerBaseMmr,
      mmr: isPlacedOnLeaderboard ? seasonData.mmr : null,
      peakMmr: isPlacedOnLeaderboard ? seasonData.peakMmr : null,
      lowestMmr: isPlacedOnLeaderboard ? seasonData.lowestMmr : null,
      division: tier
        ? {
            name: tier.name,
            color: tier.color,
            iconUrl: absoluteUrl(tier.icon, siteOrigin),
          }
        : null,
    },
    stats: {
      wins: seasonData.stats.wins,
      losses: seasonData.stats.losses,
      winPercentage: seasonData.stats.winPercentage,
      last10Wins: seasonData.stats.last10Wins,
      last10Losses: seasonData.stats.last10Losses,
      last10MmrChange,
      last10MmrChangeText: signed(last10MmrChange),
      averageScore: seasonData.stats.averageScore,
      averageScoreLast10: seasonData.stats.averageScoreLast10,
      partnerAverageScore: seasonData.stats.partnerAverageScore,
      partnerAverageScoreLast10: seasonData.stats.partnerAverageScoreLast10,
      topScore,
      topScoreMogi: topScoreEntry
        ? {
            id: topScoreEntry.mogiTeam.mogi.id,
            score: topScoreEntry.score,
            playedAt: topScoreEntry.mogiTeam.mogi.playedAt.toISOString(),
            url: absoluteUrl(`/mogis/${topScoreEntry.mogiTeam.mogi.id}`, siteOrigin),
          }
        : null,
      totalMogis: seasonData.stats.totalMogis,
    },
    chart: {
      points: chartData,
      rankTiers: rankTiers.map((rankTier) => ({
        name: rankTier.name,
        minMmr: rankTier.minMmr,
        color: rankTier.color,
      })),
    },
    latestMogis,
    links: {
      profile: absoluteUrl(playerProfilePath(player), siteOrigin),
      profileWithSeason: absoluteUrl(
        playerProfileHref(player, seasonQuery, categoryQuery),
        siteOrigin
      ),
    },
  });
}
