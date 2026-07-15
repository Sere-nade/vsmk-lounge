import { notFound } from "next/navigation";
import Link from "next/link";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { FormatBadge } from "@/components/format-badge";

export default async function SeasonDetailPage({
  params,
}: {
  params: Promise<{ seasonId: string }>;
}) {
  const { seasonId } = await params;
  const season = await prisma.season.findUnique({ where: { id: seasonId } });
  if (!season) notFound();

  const mogis = await prisma.mogi.findMany({
    where: { seasonId },
    orderBy: [{ playedAt: "desc" }, { createdAt: "desc" }],
    include: { teams: { orderBy: { rank: "asc" } } },
  });

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">{season.name}</h1>
          {season.isActive && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400">
              Active
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-zinc-500">
          {formatDate(season.startDate, "MMM d, yyyy")}
          {season.endDate ? ` - ${formatDate(season.endDate, "MMM d, yyyy")}` : " - present"}
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Mogis ({mogis.length})</h2>
        <div className="space-y-2">
          {mogis.map((mogi) => (
            <Link
              key={mogi.id}
              href={`/mogis/${mogi.id}`}
              className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900/50"
            >
              <div className="flex items-center gap-3">
                <FormatBadge format={mogi.format} />
                <span className="text-zinc-500">
                  {formatDate(mogi.playedAt, "MMM d, yyyy, h:mm a")}
                </span>
              </div>
              <span className="font-mono text-zinc-500">
                {mogi.format === "FFA"
                  ? `${mogi.teams.length} players`
                  : mogi.teams.map((t) => t.score).join(" - ")}
              </span>
            </Link>
          ))}
          {mogis.length === 0 && (
            <p className="text-sm text-zinc-500">No mogis in this season yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
