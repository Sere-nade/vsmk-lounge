import Link from "next/link";
import { prisma } from "@/lib/prisma";
import {
  SEASON_CATEGORIES,
  SEASON_CATEGORY_CODES,
  SEASON_CATEGORY_LABELS,
} from "@/lib/season-categories";

export default async function AdminDashboardPage() {
  const [playerCount, mogiCount, activeSeasons] = await Promise.all([
    prisma.player.count({ where: { isActive: true } }),
    prisma.mogi.count(),
    prisma.season.findMany({
      where: { isActive: true },
      orderBy: { category: "asc" },
      select: { category: true, name: true },
    }),
  ]);
  const activeSeasonByCategory = new Map(
    activeSeasons.map((season) => [season.category, season.name])
  );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin Dashboard</h1>
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-sm text-zinc-500">Active players</p>
          <p className="text-2xl font-bold">{playerCount}</p>
        </div>
        <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-sm text-zinc-500">Mogis logged</p>
          <p className="text-2xl font-bold">{mogiCount}</p>
        </div>
        <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-sm text-zinc-500">Active seasons</p>
          <div className="mt-2 space-y-1 text-sm">
            {SEASON_CATEGORIES.map((category) => (
              <p key={category}>
                <span className="font-semibold">{SEASON_CATEGORY_CODES[category]}</span>{" "}
                <span className="text-zinc-500">{SEASON_CATEGORY_LABELS[category]}:</span>{" "}
                {activeSeasonByCategory.get(category) ?? "None"}
              </p>
            ))}
          </div>
        </div>
      </div>
      <div className="flex gap-3">
        <Link
          href="/admin/mogis/new"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900"
        >
          Log a new mogi
        </Link>
        <Link
          href="/admin/players/new"
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Add a player
        </Link>
      </div>
    </div>
  );
}
