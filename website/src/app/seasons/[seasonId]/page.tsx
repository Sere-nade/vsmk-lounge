import { notFound } from "next/navigation";
import Link from "next/link";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { FormatBadge } from "@/components/format-badge";

const MOGIS_PER_PAGE = 100;

export default async function SeasonDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ seasonId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const [{ seasonId }, { page: pageParam }] = await Promise.all([params, searchParams]);
  const season = await prisma.season.findUnique({ where: { id: seasonId } });
  if (!season) notFound();

  const total = await prisma.mogi.count({ where: { seasonId } });
  const pageCount = Math.max(1, Math.ceil(total / MOGIS_PER_PAGE));
  const page = Math.min(Math.max(1, Math.floor(Number(pageParam)) || 1), pageCount);
  const mogis = await prisma.mogi.findMany({
    where: { seasonId },
    orderBy: [{ playedAt: "desc" }, { createdAt: "desc" }],
    skip: (page - 1) * MOGIS_PER_PAGE,
    take: MOGIS_PER_PAGE,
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
        <h2 className="mb-3 text-lg font-semibold">Mogis ({total})</h2>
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
        {pageCount > 1 && (
          <nav className="mt-4 flex items-center justify-center gap-4 text-sm">
            {page > 1 && (
              <Link
                href={`/seasons/${seasonId}?page=${page - 1}`}
                className="text-sky-600 hover:underline dark:text-sky-400"
              >
                Newer
              </Link>
            )}
            <span className="text-zinc-500">
              Page {page} of {pageCount}
            </span>
            {page < pageCount && (
              <Link
                href={`/seasons/${seasonId}?page=${page + 1}`}
                className="text-sky-600 hover:underline dark:text-sky-400"
              >
                Older
              </Link>
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
