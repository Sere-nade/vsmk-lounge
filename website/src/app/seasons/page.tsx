import Link from "next/link";
import { connection } from "next/server";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { categoryLabel, normalizeSeasonCategory } from "@/lib/season-categories";

export default async function SeasonsPage() {
  await connection();

  const seasons = await prisma.season.findMany({
    orderBy: { startDate: "desc" },
    include: { _count: { select: { mogis: true } } },
  });

  return (
    <div>
      <h1 className="lounge-heading mb-4">Seasons</h1>
      <div className="space-y-2">
        {seasons.map((season) => (
          <Link
            key={season.id}
            href={`/seasons/${season.id}`}
            className="lounge-panel flex items-center justify-between px-4 py-3 text-sm no-underline transition-colors hover:bg-[#343a40]"
          >
            <div className="flex items-center gap-3">
              <span className="font-medium">{season.name}</span>
              <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {categoryLabel(normalizeSeasonCategory(season.category))}
              </span>
              {season.isActive && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400">
                  Active
                </span>
              )}
            </div>
            <div className="flex items-center gap-4 text-zinc-500">
              <span>
                {formatDate(season.startDate, "MMM d, yyyy")}
                {season.endDate ? ` - ${formatDate(season.endDate, "MMM d, yyyy")}` : ""}
              </span>
              <span>{season._count.mogis} mogis</span>
            </div>
          </Link>
        ))}
        {seasons.length === 0 && <p className="text-sm text-zinc-500">No seasons yet.</p>}
      </div>
    </div>
  );
}
