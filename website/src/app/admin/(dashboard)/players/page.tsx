import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { AdminPlayerList } from "@/components/admin/admin-player-list";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import { computeSeasonDataForAllPlayers } from "@/lib/player-stats";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
} from "@/lib/season-categories";

export default async function AdminPlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category: categoryParam } = await searchParams;
  const category = normalizeSeasonCategory(categoryParam);
  const categoryQuery = seasonCategoryQueryValue(category);

  const [rawPlayers, activeSeason] = await Promise.all([
    prisma.player.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        mmr: true,
        isActive: true,
        _count: {
          select: { mogiPlayers: true },
        },
      },
    }),
    prisma.season.findFirst({
      where: { category, isActive: true },
      select: { id: true, name: true, startingMmr: true },
    }),
  ]);

  const statsByPlayer = activeSeason
    ? await computeSeasonDataForAllPlayers(activeSeason.id)
    : new Map();
  const seasonMogiPlayers = activeSeason
    ? await prisma.mogiPlayer.findMany({
        where: { mogiTeam: { mogi: { seasonId: activeSeason.id } } },
        select: { playerId: true },
      })
    : [];
  const seasonMogiCountByPlayerId = new Map<string, number>();
  for (const mogiPlayer of seasonMogiPlayers) {
    seasonMogiCountByPlayerId.set(
      mogiPlayer.playerId,
      (seasonMogiCountByPlayerId.get(mogiPlayer.playerId) ?? 0) + 1
    );
  }
  const players = rawPlayers.map((player) => ({
    id: player.id,
    name: player.name,
    mmr: statsByPlayer.get(player.id)?.mmr ?? activeSeason?.startingMmr ?? player.mmr,
    isActive: player.isActive,
    totalMogiCount: player._count.mogiPlayers,
    seasonMogiCount: seasonMogiCountByPlayerId.get(player.id) ?? 0,
  }));

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Players</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {activeSeason
              ? `${categoryLabel(category)} · ${activeSeason.name}`
              : `No active ${categoryLabel(category)} season`}
          </p>
        </div>
        <Link
          href="/admin/players/new"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900"
        >
          Add player
        </Link>
      </div>
      <SeasonCategoryTabs basePath="/admin/players" currentCategory={category} />
      <AdminPlayerList
        players={players}
        category={categoryQuery}
        activeSeasonId={activeSeason?.id ?? null}
      />
    </div>
  );
}
