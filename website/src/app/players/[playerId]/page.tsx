import { notFound } from "next/navigation";
import Link from "next/link";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { CountryFlag } from "@/components/country-flag";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import { SeasonSelector } from "@/components/season-selector";
import { MmrHistoryChart, type MmrHistoryPoint } from "@/components/mmr-history-chart";
import { computeSeasonDataForPlayer, computeSeasonDataForAllPlayers } from "@/lib/player-stats";
import { competitionRanks, ordinal } from "@/lib/ranking";
import { getRankForMmr } from "@/lib/ranks";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
  selectSeasonForCategory,
} from "@/lib/season-categories";
import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import { playerProfilePath, playerSlug } from "@/lib/player-urls";
import { formatMogiTierLabel } from "@/lib/mogi-tier";

const WIN_COLOR = "rgba(176,244,66,0.8)";
const LOSS_COLOR = "rgba(229,90,43,0.8)";
const RESULT_WIN_ROW_COLOR = "#4c7a01";
const RESULT_LOSS_ROW_COLOR = "#75291b";
const RESULT_SUB_ROW_COLOR = "#94790f";
const RESULT_ADJUSTMENT_ROW_COLOR = "#3b3b3b";

function StatRow({ headers, values }: { headers: string[]; values: React.ReactNode[] }) {
  return (
    <table className="w-full flex-1 border-collapse border border-[#444] text-center">
      <tbody>
        <tr style={{ backgroundColor: "#222" }}>
          {headers.map((h) => (
            <td key={h} className="px-2 py-2">
              {h}
            </td>
          ))}
        </tr>
        <tr style={{ backgroundColor: "rgba(22,22,22,0.7)" }}>
          {values.map((v, i) => (
            <td key={i} className="px-2 py-2">
              {v}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

function isSubInRow(mp: { isSubstitute: boolean; subInRace: number | null }): boolean {
  return mp.isSubstitute && mp.subInRace != null;
}

function isSubOutRow(mp: { subOutRace: number | null }): boolean {
  return mp.subOutRace != null;
}

function resultLabel(mp: {
  mmrChange: number;
  isSubstitute: boolean;
  subInRace: number | null;
  subOutRace: number | null;
}): string {
  if (isSubInRow(mp)) {
    return mp.mmrChange > 0 ? "Win (Sub In)" : "Loss Prevented (Sub In)";
  }

  if (isSubOutRow(mp)) {
    return mp.mmrChange < 0 ? "Loss (Sub Out)" : "Win Prevented (Sub Out)";
  }

  return mp.mmrChange >= 0 ? "Win" : "Loss";
}

function resultRowColor(result: string): string {
  if (result === "Adjustment") return RESULT_ADJUSTMENT_ROW_COLOR;
  if (result.includes("Sub")) return RESULT_SUB_ROW_COLOR;
  if (result === "Win") return RESULT_WIN_ROW_COLOR;
  if (result === "Loss") return RESULT_LOSS_ROW_COLOR;
  return RESULT_ADJUSTMENT_ROW_COLOR;
}

function formatSigned(value: number): string {
  return `${value >= 0 ? "+" : ""}${value}`;
}

function decodeRouteSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function resolvePlayerRouteParam(routeParam: string) {
  const decodedParam = decodeRouteSegment(routeParam);
  const directMatch = await prisma.player.findFirst({
    where: {
      OR: [{ id: decodedParam }, { name: decodedParam }],
    },
  });
  if (directMatch) return directMatch;

  const routeSlug = playerSlug(decodedParam);
  const players = await prisma.player.findMany({ orderBy: { name: "asc" } });
  return players.find((candidate) => playerSlug(candidate.name) === routeSlug) ?? null;
}

export default async function PlayerProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ playerId: string }>;
  searchParams: Promise<{ category?: string; season?: string }>;
}) {
  const { playerId: playerRouteParam } = await params;
  const { category: categoryParam, season: seasonParam } = await searchParams;
  const requestedCategory = normalizeSeasonCategory(categoryParam);
  const player = await resolvePlayerRouteParam(playerRouteParam);
  if (!player) notFound();
  const playerId = player.id;

  const seasons = await prisma.season.findMany({ orderBy: { startDate: "desc" } });
  if (seasons.length === 0) notFound();
  const selection = selectSeasonForCategory(seasons, seasonParam, categoryParam);
  if (!selection) {
    return (
      <div className="space-y-6">
        <SeasonCategoryTabs
          basePath={playerProfilePath(player)}
          currentCategory={requestedCategory}
        />
        <div className="border border-[#444] bg-[#222] p-8 text-center">
          <h1 className="text-2xl">{player.name}</h1>
          <p className="mt-2 text-zinc-500">
            No {categoryLabel(requestedCategory)} seasons yet.
          </p>
        </div>
      </div>
    );
  }
  const { category, categorySeasons, selectedSeason } = selection;
  const categoryQuery = seasonCategoryQueryValue(category);

  const [mogiPlayers, adjustments, seasonData, allSeasonData, rankTiers] = await Promise.all([
    prisma.mogiPlayer.findMany({
      where: { playerId, mogiTeam: { mogi: { seasonId: selectedSeason.id } } },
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
      where: { playerId, seasonId: selectedSeason.id },
      orderBy: [{ adjustedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    }),
    computeSeasonDataForPlayer(playerId, selectedSeason.id),
    computeSeasonDataForAllPlayers(selectedSeason.id),
    getSeasonRankTiers(selectedSeason.id),
  ]);

  const isPlacedOnLeaderboard = allSeasonData.has(playerId);
  const higherCount = isPlacedOnLeaderboard
    ? [...allSeasonData.values()].filter((d) => d.mmr > seasonData.mmr).length
    : 0;
  const totalActive = allSeasonData.size;
  const rankPosition = isPlacedOnLeaderboard ? higherCount + 1 : null;
  const percentile =
    rankPosition != null && totalActive > 0
      ? Math.round(((totalActive - rankPosition) / totalActive) * 100)
      : null;

  const historyRows = [
    ...mogiPlayers.map((mp) => ({
      createdAt: mp.mogiTeam.mogi.createdAt,
      id: mp.id,
      kind: "mogi" as const,
      mmrAfter: mp.mmrAfter,
      mmrBefore: mp.mmrBefore,
      occurredAt: mp.mogiTeam.mogi.playedAt,
      value: mp,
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

  const chronological = [...historyRows].reverse();
  const chartData: MmrHistoryPoint[] = [];
  chronological.forEach((entry, idx) => {
    if (idx === 0) {
      chartData.push({ date: entry.occurredAt.toISOString(), mmr: entry.mmrBefore });
    }
    chartData.push({ date: entry.occurredAt.toISOString(), mmr: entry.mmrAfter });
  });

  const tier = isPlacedOnLeaderboard ? getRankForMmr(seasonData.mmr, rankTiers) : null;
  const labelColor = "#4286f4";
  const stats = seasonData.stats;

  return (
    <div className="space-y-6">
      <SeasonCategoryTabs basePath={playerProfilePath(player)} currentCategory={category} />
      <SeasonSelector
        seasons={categorySeasons}
        currentSeasonId={selectedSeason.id}
        basePath={playerProfilePath(player)}
        extraQuery={{ category: categoryQuery }}
      />

      <div className="flex flex-col divide-y divide-[#444] border border-[#444] bg-[#222] sm:flex-row sm:divide-x sm:divide-y-0">
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-4">
          {tier?.icon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={tier.icon} alt={tier.name} width={100} height={100} />
          ) : (
            <div
              className="flex h-[100px] w-[100px] items-center justify-center rounded-lg border-2 border-white/80 bg-[#333] text-2xl text-zinc-300"
              style={tier ? { backgroundColor: tier.color } : undefined}
              aria-label={tier?.name ?? "TBD"}
            >
              {!tier && "TBD"}
            </div>
          )}
          <p style={{ color: "#b0f442" }}>DIVISION: {tier?.name.toUpperCase() ?? "TBD"}</p>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-4">
          <div className="flex items-center gap-2 text-3xl">
            <CountryFlag countryCode={player.countryCode} />
            {player.name}
          </div>
          <p className="text-base text-zinc-400">{selectedSeason.name}</p>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-4 text-lg">
          {isPlacedOnLeaderboard ? (
            <>
              <p>
                <span style={{ color: labelColor }}>Rank</span>: {rankPosition} / {totalActive}
              </p>
              <p>
                <span style={{ color: labelColor }}>Percentile</span>: {percentile}th
              </p>
              <p>
                <span style={{ color: labelColor }}>Peak</span>: {seasonData.peakMmr}{" "}
                <span style={{ color: labelColor }}>Lowest</span>: {seasonData.lowestMmr}
              </p>
            </>
          ) : (
            <>
              <p>
                <span style={{ color: labelColor }}>MMR</span>: TBD
              </p>
              <p>
                <span style={{ color: labelColor }}>Placement rank</span>: TBD
              </p>
              <p>
                <span style={{ color: labelColor }}>Peak</span>: TBD{" "}
                <span style={{ color: labelColor }}>Lowest</span>: TBD
              </p>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row">
        <StatRow
          headers={["Wins", "Losses", "Win %", "Avg Score", "Mogis"]}
          values={[
            <span key="w" style={{ color: WIN_COLOR }}>
              {stats.wins}
            </span>,
            <span key="l" style={{ color: LOSS_COLOR }}>
              {stats.losses}
            </span>,
            stats.winPercentage.toFixed(1),
            stats.averageScore === null ? "-" : stats.averageScore.toFixed(1),
            stats.totalMogis,
          ]}
        />
        <StatRow
          headers={["Streak", "W - L (10)", "Avg (10)", "Partner Avg", "Partner Avg (10)"]}
          values={[
            <span
              key="s"
              style={{
                color:
                  stats.currentStreak > 0
                    ? WIN_COLOR
                    : stats.currentStreak < 0
                      ? LOSS_COLOR
                      : undefined,
              }}
            >
              {stats.currentStreak}
            </span>,
            `${stats.last10Wins}-${stats.last10Losses}`,
            stats.averageScoreLast10 === null ? "-" : stats.averageScoreLast10.toFixed(1),
            stats.partnerAverageScore === null ? "-" : stats.partnerAverageScore.toFixed(1),
            stats.partnerAverageScoreLast10 === null
              ? "-"
              : stats.partnerAverageScoreLast10.toFixed(1),
          ]}
        />
      </div>

      <div className="border border-[#444] bg-[rgba(22,22,22,0.7)] p-3">
        <p className="mb-2 text-center text-lg">MMR TREND</p>
        <MmrHistoryChart data={chartData} rankTiers={rankTiers} />
      </div>

      <div className="overflow-x-auto border border-[#444]">
        <table className="w-full min-w-[760px] border-collapse text-center font-[family:var(--font-oswald)] text-sm font-normal text-white">
          <thead>
            <tr style={{ backgroundColor: "#222" }}>
              <td className="px-2 py-2">#</td>
              <td className="px-2 py-2">Date</td>
              <td className="px-2 py-2">Tier</td>
              <td className="px-2 py-2 text-left">Format</td>
              <td className="px-2 py-2">Races</td>
              <td className="px-2 py-2">Rank</td>
              <td className="px-2 py-2">Score</td>
              <td className="px-2 py-2">Result</td>
              <td className="px-2 py-2">+/-</td>
              <td className="px-2 py-2">MMR</td>
            </tr>
          </thead>
          <tbody>
            {historyRows.map((entry, i) => {
              if (entry.kind === "adjustment") {
                const adjustment = entry.value;
                const change = adjustment.mmrAfter - adjustment.mmrBefore;
                return (
                  <tr
                    key={adjustment.id}
                    style={{ backgroundColor: RESULT_ADJUSTMENT_ROW_COLOR }}
                    className="border-b border-[#444]"
                  >
                    <td className="px-2 py-1.5">{historyRows.length - i}</td>
                    <td className="px-2 py-1.5">
                      {formatDate(adjustment.adjustedAt, "MMM d, yyyy, h:mm a")}
                    </td>
                    <td className="px-2 py-1.5">-</td>
                    <td className="px-2 py-1.5 text-left">Adjustment</td>
                    <td className="px-2 py-1.5">-</td>
                    <td className="px-2 py-1.5">-</td>
                    <td className="px-2 py-1.5">-</td>
                    <td className="px-2 py-1.5">-</td>
                    <td className="px-2 py-1.5">{formatSigned(change)}</td>
                    <td className="px-2 py-1.5">{adjustment.mmrAfter}</td>
                  </tr>
                );
              }

              const mp = entry.value;
              const mogi = mp.mogiTeam.mogi;
              let playerRank: number | null = mp.mogiTeam.rank;
              if (mogi.format === "FFA") {
                const playersByScore = mogi.teams.flatMap((team) => team.players);
                const playerIndex = playersByScore.findIndex((player) => player.id === mp.id);
                const individualRanks = competitionRanks(
                  playersByScore.map((player) => player.score)
                );
                playerRank = individualRanks[playerIndex]?.rank ?? null;
              }
              const result = resultLabel(mp);
              const rowColor = resultRowColor(result);
              return (
                <tr
                  key={mp.id}
                  style={{ backgroundColor: rowColor }}
                  className="border-b border-[#444]"
                >
                  <td className="px-2 py-1.5">{historyRows.length - i}</td>
                  <td className="px-2 py-1.5">
                    <Link
                      href={`/mogis/${mogi.id}`}
                      className="!text-white no-underline hover:underline"
                    >
                      {formatDate(mogi.playedAt, "MMM d, yyyy, h:mm a")}
                    </Link>
                  </td>
                  <td className="px-2 py-1.5">{formatMogiTierLabel(mogi.tier)}</td>
                  <td className="px-2 py-1.5 text-left">{MOGI_FORMAT_LABELS[mogi.format]}</td>
                  <td className="px-2 py-1.5">{mogi.raceCount}</td>
                  <td className="px-2 py-1.5">
                    {playerRank == null ? "-" : ordinal(playerRank)}
                  </td>
                  <td className="px-2 py-1.5">{mp.score}</td>
                  <td className="px-2 py-1.5">{result}</td>
                  <td className="px-2 py-1.5">{formatSigned(mp.mmrChange)}</td>
                  <td className="px-2 py-1.5">{mp.mmrAfter}</td>
                </tr>
              );
            })}
            {historyRows.length === 0 && (
              <tr>
                <td colSpan={10} className="py-6 text-zinc-500">
                  No mogis or MMR adjustments this season yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
