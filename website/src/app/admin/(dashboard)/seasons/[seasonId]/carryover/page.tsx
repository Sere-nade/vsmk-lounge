import Link from "next/link";
import { notFound } from "next/navigation";
import { SeasonCarryoverForm } from "@/components/admin/season-carryover-form";
import { prisma } from "@/lib/prisma";
import { categoryLabel, normalizeSeasonCategory } from "@/lib/season-categories";

export default async function SeasonCarryoverPage({
  params,
}: {
  params: Promise<{ seasonId: string }>;
}) {
  const { seasonId } = await params;
  const targetSeason = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true, name: true, category: true },
  });
  if (!targetSeason) notFound();

  const category = normalizeSeasonCategory(targetSeason.category);
  const sourceSeasons = await prisma.season.findMany({
    where: { category, id: { not: targetSeason.id } },
    orderBy: { startDate: "desc" },
    select: { id: true, name: true },
  });

  return (
    <div className="space-y-6">
      <Link href="/admin/seasons" className="text-sm text-sky-600 hover:underline">
        &larr; Back to seasons
      </Link>
      <div>
        <h1 className="text-2xl font-bold">Rebalance {targetSeason.name}</h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-500">
          Rebuild carried starting MMR from an older {categoryLabel(category)} season. Use this to
          repair a carryover or spread players across a larger rank scale without deleting the
          season.
        </p>
      </div>
      {sourceSeasons.length > 0 ? (
        <SeasonCarryoverForm targetSeasonId={targetSeason.id} sourceSeasons={sourceSeasons} />
      ) : (
        <p className="text-sm text-zinc-500">There is no older season in this category to copy.</p>
      )}
    </div>
  );
}
