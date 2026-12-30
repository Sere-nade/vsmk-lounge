import { prisma } from "@/lib/prisma";
import { LeaderboardTable, type LeaderboardPlayer } from "@/components/leaderboard-table";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import { SeasonSelector } from "@/components/season-selector";
import { computeSeasonDataForAllPlayers } from "@/lib/player-stats";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
  selectSeasonForCategory,
} from "@/lib/season-categories";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import { seasonQueryValue } from "@/lib/season-urls";

export default async function LeaderboardPage({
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
        <h1 className="lounge-heading mb-4">Leaderboard</h1>
        <p className="text-center text-zinc-500">No seasons yet.</p>
      </div>
    );
  }

  const selection = selectSeasonForCategory(seasons, seasonParam, categoryParam);
  if (!selection) {
    return (
      <div>
        <h1 className="lounge-heading mb-4">Leaderboard</h1>
        <SeasonCategoryTabs basePath="/leaderboard" currentCategory={requestedCategory} />
        <p className="text-center text-zinc-500">
          No {categoryLabel(requestedCategory)} seasons yet.
        </p>
      </div>
    );
  }
  const { category, categorySeasons, selectedSeason } = selection;
  const categoryQuery = seasonCategoryQueryValue(category);

  const [statsByPlayer, rankTiers] = await Promise.all([
    computeSeasonDataForAllPlayers(selectedSeason.id),
    getSeasonRankTiers(selectedSeason.id),
  ]);
  const playerIds = [...statsByPlayer.keys()];
  const players =
    playerIds.length > 0
      ? await prisma.player.findMany({ where: { id: { in: playerIds }, isActive: true } })
      : [];

  const rows: LeaderboardPlayer[] = players.map((p) => {
    const data = statsByPlayer.get(p.id);
    return {
      id: p.id,
      name: p.name,
      countryCode: p.countryCode,
      mmr: data?.mmr ?? selectedSeason.startingMmr,
      peakMmr: data?.peakMmr ?? selectedSeason.startingMmr,
      mogiCount: data?.stats.totalMogis ?? 0,
      winPercentage: data?.stats.winPercentage ?? 0,
      last10Wins: data?.stats.last10Wins ?? 0,
      last10Losses: data?.stats.last10Losses ?? 0,
      averageScore: data?.stats.averageScore ?? null,
      averageScoreLast10: data?.stats.averageScoreLast10 ?? null,
      partnerAverageScore: data?.stats.partnerAverageScore ?? null,
    };
  });

  return (
    <div>
      <h1 className="lounge-heading mb-4">Leaderboard</h1>
      <div className="lounge-selectors mb-5">
        <SeasonCategoryTabs basePath="/leaderboard" currentCategory={category} />
        <SeasonSelector
          seasons={categorySeasons}
          currentSeasonId={selectedSeason.id}
          basePath="/leaderboard"
          extraQuery={{ category: categoryQuery }}
        />
      </div>
      <LeaderboardTable
        players={rows}
        rankTiers={rankTiers}
        seasonParam={seasonQueryValue(selectedSeason)}
        categoryParam={categoryQuery}
      />
    </div>
  );
}
