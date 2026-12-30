import { notFound } from "next/navigation";
import Link from "next/link";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { CountryFlag } from "@/components/country-flag";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import { SeasonSelector } from "@/components/season-selector";
import { MmrHistoryChart, type MmrHistoryPoint } from "@/components/mmr-history-chart";
import { computeSeasonDataForPlayer, computeSeasonDataForAllPlayers } from "@/lib/player-stats";
import { leaderboardPosition } from "@/lib/leaderboard-position";
import { competitionRanks, ordinal } from "@/lib/ranking";
import { getRankForMmr, rankTextColor } from "@/lib/ranks";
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
const RESULT_WIN_ROW_COLOR = "#3f5f1c";
const RESULT_LOSS_ROW_COLOR = "#6b2a20";
const RESULT_SUB_ROW_COLOR = "#66551a";
const RESULT_ADJUSTMENT_ROW_COLOR = "#30333a";

function ProfileStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-sm text-[#a1a7b0]">{label}</div>
      <div className="lounge-display text-xl text-white">{value}</div>
    </div>
  );
}

/** The time only shows where there's room for it. */
function EventDate({ date }: { date: Date }) {
  return (
    <>
      {formatDate(date, "MMM d, yyyy")}
      <span className="max-sm:hidden">{formatDate(date, ", h:mm a")}</span>
    </>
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
        <div className="lounge-panel p-8 text-center">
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
  const totalActive = allSeasonData.size;
  const rankPosition = await leaderboardPosition(player, allSeasonData);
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
  const stats = seasonData.stats;
  const last10Mogis = mogiPlayers.slice(0, 10);
  const last10MmrChange = last10Mogis.reduce((total, row) => total + row.mmrChange, 0);
  const gains = mogiPlayers.map((row) => row.mmrChange).filter((change) => change > 0);
  const losses = mogiPlayers.map((row) => row.mmrChange).filter((change) => change < 0);
  const largestGain = gains.length ? Math.max(...gains) : null;
  const largestLoss = losses.length ? Math.min(...losses) : null;

  return (
    <div className="space-y-6">
      <div className="lounge-selectors">
        <SeasonCategoryTabs basePath={playerProfilePath(player)} currentCategory={category} />
        <SeasonSelector
          seasons={categorySeasons}
          currentSeasonId={selectedSeason.id}
          basePath={playerProfilePath(player)}
          extraQuery={{ category: categoryQuery }}
        />
      </div>

      <section className="lounge-panel overflow-hidden">
        <div className="grid gap-6 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <h1 className="lounge-heading flex flex-wrap items-center gap-2">
              <CountryFlag countryCode={player.countryCode} />
              <span>{player.name}</span>
              <span className="text-zinc-500">-</span>
              <span style={{ color: tier ? rankTextColor(tier.color) : "#adb5bd" }}>{tier?.name ?? "TBD"}</span>
            </h1>
            <p className="mt-1 text-zinc-400">{selectedSeason.name}</p>
          </div>
          <div className="flex min-h-[110px] min-w-[110px] items-center justify-center">
            {tier?.icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={tier.icon} alt={`${tier.name} rank`} width={110} height={110} />
            ) : (
              <div className="flex h-[100px] w-[100px] items-center justify-center rounded-full bg-[#25282d] text-xl text-zinc-300">
                TBD
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-4 bg-black/25 p-5 sm:grid-cols-4 lg:grid-cols-8">
          <ProfileStat
            label="Rank"
            value={rankPosition == null ? "TBD" : `${rankPosition} / ${totalActive}`}
          />
          <ProfileStat
            label="MMR"
            value={
              <span style={{ color: tier ? rankTextColor(tier.color) : undefined }}>{isPlacedOnLeaderboard ? seasonData.mmr : "TBD"}</span>
            }
          />
          <ProfileStat label="Peak MMR" value={isPlacedOnLeaderboard ? seasonData.peakMmr : "TBD"} />
          <ProfileStat label="Win Rate" value={`${stats.winPercentage.toFixed(1)}%`} />
          <ProfileStat label="W - L (last 10)" value={`${stats.last10Wins} - ${stats.last10Losses}`} />
          <ProfileStat label="+/- (last 10)" value={formatSigned(last10MmrChange)} />
          <ProfileStat label="Events Played" value={stats.totalMogis} />
          <ProfileStat
            label="Current Streak"
            value={
              <span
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
              </span>
            }
          />
          <ProfileStat label="Largest Gain" value={largestGain == null ? "-" : formatSigned(largestGain)} />
          <ProfileStat label="Largest Loss" value={largestLoss == null ? "-" : formatSigned(largestLoss)} />
          <ProfileStat label="Avg Score" value={stats.averageScore == null ? "-" : stats.averageScore.toFixed(1)} />
          <ProfileStat label="Avg Score (last 10)" value={stats.averageScoreLast10 == null ? "-" : stats.averageScoreLast10.toFixed(1)} />
          <ProfileStat label="Partner Avg" value={stats.partnerAverageScore == null ? "-" : stats.partnerAverageScore.toFixed(1)} />
          <ProfileStat label="Partner (last 10)" value={stats.partnerAverageScoreLast10 == null ? "-" : stats.partnerAverageScoreLast10.toFixed(1)} />
          <ProfileStat label="Lowest MMR" value={isPlacedOnLeaderboard ? seasonData.lowestMmr : "TBD"} />
          <ProfileStat label="Percentile" value={percentile == null ? "TBD" : `${percentile}th`} />
        </div>
      </section>

      <section className="lounge-panel p-4">
        <h2 className="lounge-display mb-3 text-xl">MMR Trend</h2>
        <MmrHistoryChart data={chartData} rankTiers={rankTiers} />
      </section>

      <section>
        <h2 className="lounge-display text-xl">Events</h2>
        <div className="overflow-x-auto">
          <table className="lounge-results sm:min-w-[860px]">
            <thead>
              <tr>
                <th className="max-sm:hidden">#</th>
                <th>Date</th>
                <th>Tier</th>
                <th className="max-sm:hidden">Format</th>
                <th className="max-sm:hidden">Races</th>
                <th>Rank</th>
                <th>Score</th>
                <th className="max-sm:hidden">Result</th>
                <th>+/-</th>
                <th>MMR</th>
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
                      style={{ "--result-color": RESULT_ADJUSTMENT_ROW_COLOR } as React.CSSProperties}
                    >
                      <td className="max-sm:hidden">{historyRows.length - i}</td>
                      <td>
                        <EventDate date={adjustment.adjustedAt} />
                      </td>
                      <td>
                        <span className="max-sm:hidden">-</span>
                        <span className="sm:hidden">Adjusted</span>
                      </td>
                      <td className="max-sm:hidden">Adjustment</td>
                      <td className="max-sm:hidden">-</td>
                      <td>-</td>
                      <td>-</td>
                      <td className="max-sm:hidden">-</td>
                      <td>{formatSigned(change)}</td>
                      <td>{adjustment.mmrAfter}</td>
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
                return (
                  <tr
                    key={mp.id}
                    style={{ "--result-color": resultRowColor(result) } as React.CSSProperties}
                  >
                    <td className="max-sm:hidden">{historyRows.length - i}</td>
                    <td>
                      <Link
                        href={`/mogis/${mogi.id}`}
                        className="!text-white"
                      >
                        <EventDate date={mogi.playedAt} />
                      </Link>
                    </td>
                    <td>{formatMogiTierLabel(mogi.tier)}</td>
                    <td className="max-sm:hidden">{MOGI_FORMAT_LABELS[mogi.format]}</td>
                    <td className="max-sm:hidden">{mogi.raceCount}</td>
                    <td>
                      {playerRank == null ? "-" : ordinal(playerRank)}
                    </td>
                    <td>{mp.score}</td>
                    <td className="max-sm:hidden">{result}</td>
                    <td>{formatSigned(mp.mmrChange)}</td>
                    <td>{mp.mmrAfter}</td>
                  </tr>
                );
              })}
              {historyRows.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-6 text-zinc-400">
                    No mogis or MMR adjustments this season yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
