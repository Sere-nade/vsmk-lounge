import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { MogiForm } from "@/components/admin/mogi-form";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import { computeSeasonDataForAllPlayers } from "@/lib/player-stats";
import {
  categoryLabel,
  normalizeSeasonCategory,
  SEASON_CATEGORY_CODES,
  seasonCategoryQueryValue,
} from "@/lib/season-categories";

export default async function NewMogiPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category: categoryParam } = await searchParams;
  const category = normalizeSeasonCategory(categoryParam);
  const categoryQuery = seasonCategoryQueryValue(category);
  const activeSeason = await prisma.season.findFirst({
    where: { category, isActive: true },
  });

  const rawPlayers = await prisma.player.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
  });

  const statsByPlayer = activeSeason
    ? await computeSeasonDataForAllPlayers(activeSeason.id)
    : new Map();
  const players = rawPlayers.map((player) => ({
    ...player,
    mmr: statsByPlayer.get(player.id)?.mmr ?? activeSeason?.startingMmr ?? player.mmr,
    peakMmr: statsByPlayer.get(player.id)?.peakMmr ?? activeSeason?.startingMmr ?? player.peakMmr,
  }));

  const activeSeasons = await prisma.season.findMany({
    where: { isActive: true },
    orderBy: { category: "asc" },
    select: { category: true, name: true },
  });

  const categoryTabs = (
    <SeasonCategoryTabs basePath="/admin/mogis/new" currentCategory={category} />
  );

  if (!activeSeason) {
    return (
      <div>
        <h1 className="mb-4 text-2xl font-bold">Log Mogi</h1>
        {categoryTabs}
        <p className="text-sm text-zinc-500">
          There&apos;s no active {categoryLabel(category)} season yet.{" "}
          <Link href="/admin/seasons" className="underline">
            Create or activate one first
          </Link>
          .
        </p>
      </div>
    );
  }

  const otherActiveLabels = activeSeasons
    .filter((season) => season.category !== category)
    .map((season) => `${SEASON_CATEGORY_CODES[normalizeSeasonCategory(season.category)]}: ${season.name}`)
    .join(" · ");

  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold">Log Mogi</h1>
      {categoryTabs}
      <p className="mb-2 text-sm text-zinc-500">
        Season: {activeSeason.name} · {categoryLabel(category)}
      </p>
      {otherActiveLabels && (
        <p className="mb-6 text-xs text-zinc-600">Other active seasons: {otherActiveLabels}</p>
      )}
      <MogiForm seasonId={activeSeason.id} category={categoryQuery} players={players} />
    </div>
  );
}
