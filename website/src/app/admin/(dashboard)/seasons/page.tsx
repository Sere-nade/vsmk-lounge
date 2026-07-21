import { format as formatDate } from "date-fns";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { DEFAULT_MINIMUM_MMR } from "@/lib/mmr-limits";
import { isCurrentAdminOwner } from "@/lib/current-admin";
import { SeasonForm } from "@/components/admin/season-form";
import { SeasonDeleteForm } from "@/components/admin/season-delete-form";
import { SeasonMinimumMmrForm } from "@/components/admin/season-minimum-mmr-form";
import { SeasonNameForm } from "@/components/admin/season-name-form";
import { SetActiveSeasonForm } from "@/components/admin/set-active-season-form";
import {
  categoryLabel,
  normalizeSeasonCategory,
  SEASON_CATEGORIES,
  type SeasonCategory,
} from "@/lib/season-categories";

export default async function AdminSeasonsPage() {
  const [seasons, seasonMinimumMmrRows, canDeleteSeasons] = await Promise.all([
    prisma.season.findMany({
      orderBy: [{ category: "asc" }, { startDate: "desc" }],
      include: { _count: { select: { mogis: true } } },
    }),
    prisma.$queryRaw<{ id: string; minimumMmr: number }[]>`
      SELECT "id", "minimumMmr" AS "minimumMmr"
      FROM "Season"
    `,
    isCurrentAdminOwner(),
  ]);
  const seasonMinimumMmrById = new Map(
    seasonMinimumMmrRows.map((season) => [season.id, Number(season.minimumMmr)])
  );
  const currentSeasonByCategory = Object.fromEntries(
    SEASON_CATEGORIES.map((category) => [
      category,
      seasons.find((season) => season.isActive && season.category === category)?.name,
    ])
  ) as Partial<Record<SeasonCategory, string>>;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="mb-6 text-2xl font-bold">Seasons</h1>
        <SeasonForm
          currentSeasonByCategory={currentSeasonByCategory}
          seasons={seasons.map((season) => ({
            category: normalizeSeasonCategory(season.category),
            id: season.id,
            isActive: season.isActive,
            name: season.name,
          }))}
        />
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">All Seasons</h2>
        <div className="space-y-2">
          {seasons.map((season) => {
            const category = normalizeSeasonCategory(season.category);
            return (
              <div
                key={season.id}
                className="flex flex-col gap-3 rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-center gap-3">
                    <span className="font-medium">{season.name}</span>
                    <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      {categoryLabel(category)}
                    </span>
                    {season.isActive && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400">
                        Active
                      </span>
                    )}
                  </div>
                  <SeasonNameForm seasonId={season.id} initialName={season.name} />
                </div>
                <div className="flex flex-col gap-2 sm:items-end">
                  <span className="text-zinc-500">
                    {formatDate(season.startDate, "MMM d, yyyy")}
                    {season.endDate ? ` - ${formatDate(season.endDate, "MMM d, yyyy")}` : ""}
                  </span>
                  <SeasonMinimumMmrForm
                    seasonId={season.id}
                    initialMinimumMmr={
                      seasonMinimumMmrById.get(season.id) ?? DEFAULT_MINIMUM_MMR
                    }
                  />
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    {!season.isActive && (
                      <SetActiveSeasonForm seasonId={season.id} seasonName={season.name} />
                    )}
                    <Link
                      href={`/admin/seasons/${season.id}/formula`}
                      className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                    >
                      Edit formula
                    </Link>
                    <Link
                      href={`/admin/seasons/${season.id}/ranks`}
                      className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                    >
                      Edit ranks
                    </Link>
                    <Link
                      href={`/admin/seasons/${season.id}/placements`}
                      className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                    >
                      Edit placements
                    </Link>
                    <Link
                      href={`/admin/seasons/${season.id}/carryover`}
                      className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                    >
                      Rebalance carryover
                    </Link>
                  </div>
                  {canDeleteSeasons && (
                    <SeasonDeleteForm
                      seasonId={season.id}
                      seasonName={season.name}
                      mogiCount={season._count.mogis}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
