import { prisma } from "@/lib/prisma";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import { SeasonSelector } from "@/components/season-selector";
import { computeSeasonDataForAllPlayers } from "@/lib/player-stats";
import { MOGI_FORMAT_LABELS, MOGI_FORMATS } from "@/lib/mogi-format";
import { getRankForMmr } from "@/lib/ranks";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
  selectSeasonForCategory,
} from "@/lib/season-categories";
import type { MogiFormat } from "@/generated/prisma/enums";

type StatCardProps = {
  label: string;
  value: string;
  subLabel?: string;
};

type BarRowProps = {
  color?: string;
  label: string;
  percent: number;
  right: string;
};

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function formatDecimal(value: number | null, digits = 1): string {
  return value == null ? "-" : value.toFixed(digits);
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function percent(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

function StatCard({ label, value, subLabel }: StatCardProps) {
  return (
    <div className="border border-[#444] bg-[#222] px-4 py-5 text-center">
      <div className="text-sm text-zinc-400">{label}</div>
      <div className="mt-2 text-3xl text-white">{value}</div>
      {subLabel && <div className="mt-1 text-xs text-zinc-500">{subLabel}</div>}
    </div>
  );
}

function BarRow({ color = "#53a5ed", label, percent: widthPercent, right }: BarRowProps) {
  return (
    <div className="grid grid-cols-[8rem_1fr_5rem] items-center gap-3 text-sm">
      <div className="truncate text-zinc-300">{label}</div>
      <div className="h-5 overflow-hidden bg-[#1b1b1b]">
        <div
          className="h-full min-w-[2px]"
          style={{ width: `${Math.max(0, Math.min(100, widthPercent))}%`, backgroundColor: color }}
        />
      </div>
      <div className="text-right text-zinc-300">{right}</div>
    </div>
  );
}

function ChartPanel({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) {
  return (
    <section className="border border-[#444] bg-[rgba(22,22,22,0.7)] p-4">
      <h2 className="mb-4 text-center text-lg uppercase tracking-wide">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; season?: string }>;
}) {
  const { category: categoryParam, season: seasonParam } = await searchParams;
  const requestedCategory = normalizeSeasonCategory(categoryParam);

  const seasons = await prisma.season.findMany({ orderBy: { startDate: "desc" } });
  if (seasons.length === 0) {
    return (
      <div>
        <h1 className="mb-6 text-center text-2xl">Statistics</h1>
        <p className="text-center text-zinc-500">No seasons yet.</p>
      </div>
    );
  }

  const selection = selectSeasonForCategory(seasons, seasonParam, categoryParam);
  if (!selection) {
    return (
      <div>
        <h1 className="mb-6 text-center text-2xl">Statistics</h1>
        <SeasonCategoryTabs basePath="/stats" currentCategory={requestedCategory} />
        <p className="text-center text-zinc-500">
          No {categoryLabel(requestedCategory)} seasons yet.
        </p>
      </div>
    );
  }
  const { category, categorySeasons, selectedSeason } = selection;
  const categoryQuery = seasonCategoryQueryValue(category);

  const [statsByPlayer, rankTiers, mogis] = await Promise.all([
    computeSeasonDataForAllPlayers(selectedSeason.id),
    getSeasonRankTiers(selectedSeason.id),
    prisma.mogi.findMany({
      where: { seasonId: selectedSeason.id },
      select: { format: true },
    }),
  ]);
  const playerIds = [...statsByPlayer.keys()];
  const activePlayers =
    playerIds.length > 0
      ? await prisma.player.findMany({
          where: { id: { in: playerIds }, isActive: true },
          select: { id: true },
        })
      : [];

  const playerRows = activePlayers.map((player) => {
    const data = statsByPlayer.get(player.id);
    const mmr = data?.mmr ?? selectedSeason.startingMmr;
    return {
      averageScore: data?.stats.averageScore ?? null,
      mmr,
      tier: getRankForMmr(mmr, rankTiers),
    };
  });

  const averageMmr = average(playerRows.map((player) => player.mmr));
  const averageScore = average(
    playerRows
      .map((player) => player.averageScore)
      .filter((score): score is number => score != null)
  );

  const divisionRows = rankTiers.map((tier) => {
    const playersInTier = playerRows.filter((player) => player.tier.name === tier.name);
    const scores = playersInTier
      .map((player) => player.averageScore)
      .filter((score): score is number => score != null);

    return {
      averageScore: average(scores),
      color: tier.color,
      count: playersInTier.length,
      name: tier.name,
      percentage: percent(playersInTier.length, playerRows.length),
    };
  });

  const maxDivisionCount = Math.max(1, ...divisionRows.map((division) => division.count));
  const maxAverageScore = Math.max(
    1,
    ...divisionRows.map((division) => division.averageScore ?? 0)
  );

  const formatCounts = new Map<MogiFormat, number>();
  for (const mogi of mogis) {
    formatCounts.set(mogi.format, (formatCounts.get(mogi.format) ?? 0) + 1);
  }
  const formatRows = MOGI_FORMATS.map((format) => ({
    count: formatCounts.get(format) ?? 0,
    format,
  })).filter((row) => row.count > 0);
  const maxFormatCount = Math.max(1, ...formatRows.map((row) => row.count));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-center text-2xl">Statistics</h1>
      </div>

      <SeasonCategoryTabs basePath="/stats" currentCategory={category} />
      <SeasonSelector
        seasons={categorySeasons}
        currentSeasonId={selectedSeason.id}
        basePath="/stats"
        extraQuery={{ category: categoryQuery }}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Players" value={`${formatNumber(playerRows.length)} players`} />
        <StatCard label="Total Mogis" value={`${formatNumber(mogis.length)} events`} />
        <StatCard
          label="Average MMR"
          value={averageMmr == null ? "-" : `${formatNumber(averageMmr)} MMR`}
        />
        <StatCard
          label="Average Score"
          value={averageScore == null ? "-" : `${formatDecimal(averageScore)} pts.`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartPanel title="MMR Distribution">
          {divisionRows.map((division) => (
            <BarRow
              key={division.name}
              color={division.color}
              label={division.name}
              percent={(division.count / maxDivisionCount) * 100}
              right={`${division.count}`}
            />
          ))}
        </ChartPanel>

        <ChartPanel title="Average Scores">
          {divisionRows.map((division) => (
            <BarRow
              key={division.name}
              color={division.color}
              label={division.name}
              percent={((division.averageScore ?? 0) / maxAverageScore) * 100}
              right={formatDecimal(division.averageScore)}
            />
          ))}
        </ChartPanel>

        <ChartPanel title="Event Formats">
          {formatRows.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">No events yet.</p>
          ) : (
            formatRows.map((row) => (
              <BarRow
                key={row.format}
                color="#53a5ed"
                label={MOGI_FORMAT_LABELS[row.format]}
                percent={(row.count / maxFormatCount) * 100}
                right={`${row.count}`}
              />
            ))
          )}
        </ChartPanel>
      </div>

      <section className="border border-[#444] bg-[rgba(22,22,22,0.7)]">
        <h2 className="border-b border-[#444] bg-[#222] px-3 py-2 text-lg">Divisions</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-[#1d1d1d] text-zinc-300">
                <th className="px-3 py-2 font-normal">Division</th>
                <th className="px-3 py-2 text-right font-normal">Players</th>
                <th className="px-3 py-2 text-right font-normal">Percentage</th>
                <th className="px-3 py-2 text-right font-normal">Avg Score</th>
              </tr>
            </thead>
            <tbody>
              {divisionRows.map((division) => (
                <tr key={division.name} className="border-t border-[#333]">
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 rounded-sm"
                        style={{ backgroundColor: division.color }}
                      />
                      {division.name}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">{division.count}</td>
                  <td className="px-3 py-2 text-right">
                    {formatDecimal(division.percentage, 2)}%
                  </td>
                  <td className="px-3 py-2 text-right">{formatDecimal(division.averageScore)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
