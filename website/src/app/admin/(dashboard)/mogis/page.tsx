import Link from "next/link";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { FormatBadge } from "@/components/format-badge";
import { BulkHlorenziGenerateButton } from "@/components/admin/bulk-hlorenzi-generate-button";
import { MogiDeleteButton } from "@/components/admin/mogi-delete-button";
import { HlorenziGenerateButton } from "@/components/admin/hlorenzi-generate-button";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
} from "@/lib/season-categories";

const MOGIS_PER_PAGE = 50;

function parsePageNumber(page: string | undefined): number {
  const parsed = Number(page);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.floor(parsed);
}

function pageHref(page: number, category: string): string {
  const params = new URLSearchParams();
  params.set("category", category);
  if (page > 1) params.set("page", String(page));
  return `/admin/mogis?${params.toString()}`;
}

function visiblePageNumbers(currentPage: number, totalPages: number): number[] {
  const pages = new Set<number>([1, totalPages]);
  for (let page = currentPage - 2; page <= currentPage + 2; page += 1) {
    if (page >= 1 && page <= totalPages) pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
}

export default async function AdminMogisPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; page?: string }>;
}) {
  const { category: categoryParam, page: pageParam } = await searchParams;
  const category = normalizeSeasonCategory(categoryParam);
  const categoryQuery = seasonCategoryQueryValue(category);
  const categoryWhere = { season: { category } };
  const requestedPage = parsePageNumber(pageParam);
  const [totalMogis, allMogis, allMissingTableImages] = await Promise.all([
    prisma.mogi.count({ where: categoryWhere }),
    // Automatic events get their image when someone opens them
    prisma.mogi.count({ where: { isAutomatic: false } }),
    prisma.mogi.count({ where: { isAutomatic: false, tableImage: null } }),
  ]);
  const totalPages = Math.max(1, Math.ceil(totalMogis / MOGIS_PER_PAGE));
  const currentPage = Math.min(requestedPage, totalPages);
  const firstShown = totalMogis === 0 ? 0 : (currentPage - 1) * MOGIS_PER_PAGE + 1;
  const lastShown = Math.min(currentPage * MOGIS_PER_PAGE, totalMogis);

  const mogis = await prisma.mogi.findMany({
    where: categoryWhere,
    orderBy: [{ playedAt: "desc" }, { createdAt: "desc" }],
    skip: (currentPage - 1) * MOGIS_PER_PAGE,
    take: MOGIS_PER_PAGE,
    include: { teams: true, season: true },
  });
  const pageNumbers = visiblePageNumbers(currentPage, totalPages);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Mogis</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {categoryLabel(category)} · Showing {firstShown}-{lastShown} of {totalMogis} mogis
          </p>
        </div>
        <div className="flex flex-col items-end gap-3">
          <BulkHlorenziGenerateButton
            totalMogis={allMogis}
            missingTableImages={allMissingTableImages}
          />
          <Link
            href={`/admin/mogis/new?category=${categoryQuery}`}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900"
          >
            Log mogi
          </Link>
        </div>
      </div>
      <SeasonCategoryTabs basePath="/admin/mogis" currentCategory={category} />
      <div className="space-y-2">
        {mogis.map((mogi) => (
          <div
            key={mogi.id}
            className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800"
          >
            <div className="flex items-center gap-3">
              <FormatBadge format={mogi.format} />
              <Link href={`/mogis/${mogi.id}`} className="hover:underline">
                {formatDate(mogi.playedAt, "MMM d, yyyy, h:mm a")}
              </Link>
              <span className="text-zinc-500">{mogi.season.name}</span>
              {mogi.isAutomatic && <span className="text-zinc-500">CPU event</span>}
              <span className="font-mono text-zinc-500">
                {mogi.format === "FFA"
                  ? `${mogi.teams.length} players`
                  : mogi.teams.map((t) => t.score).join(" - ")}
              </span>
            </div>
            <div className="flex items-start gap-4">
              <Link
                href={`/admin/mogis/${mogi.id}/edit`}
                className="text-sm text-sky-600 hover:underline dark:text-sky-400"
              >
                Edit
              </Link>
              <HlorenziGenerateButton mogiId={mogi.id} />
              <MogiDeleteButton mogiId={mogi.id} />
            </div>
          </div>
        ))}
        {mogis.length === 0 && <p className="text-sm text-zinc-500">No mogis logged yet.</p>}
      </div>
      {totalPages > 1 && (
        <nav className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm">
          <Link
            href={pageHref(Math.max(1, currentPage - 1), categoryQuery)}
            aria-disabled={currentPage === 1}
            className={`rounded-md border px-3 py-2 ${
              currentPage === 1
                ? "pointer-events-none border-zinc-800 text-zinc-600"
                : "border-zinc-700 text-sky-500 hover:border-sky-500"
            }`}
          >
            Previous
          </Link>
          {pageNumbers.map((page, index) => {
            const previousPage = pageNumbers[index - 1];
            const hasGap = previousPage !== undefined && page - previousPage > 1;
            return (
              <div key={page} className="flex items-center gap-2">
                {hasGap && <span className="text-zinc-600">...</span>}
                <Link
                  href={pageHref(page, categoryQuery)}
                  aria-current={page === currentPage ? "page" : undefined}
                  className={`rounded-md border px-3 py-2 ${
                    page === currentPage
                      ? "border-sky-500 bg-sky-500 text-black"
                      : "border-zinc-700 text-sky-500 hover:border-sky-500"
                  }`}
                >
                  {page}
                </Link>
              </div>
            );
          })}
          <Link
            href={pageHref(Math.min(totalPages, currentPage + 1), categoryQuery)}
            aria-disabled={currentPage === totalPages}
            className={`rounded-md border px-3 py-2 ${
              currentPage === totalPages
                ? "pointer-events-none border-zinc-800 text-zinc-600"
                : "border-zinc-700 text-sky-500 hover:border-sky-500"
            }`}
          >
            Next
          </Link>
        </nav>
      )}
    </div>
  );
}
