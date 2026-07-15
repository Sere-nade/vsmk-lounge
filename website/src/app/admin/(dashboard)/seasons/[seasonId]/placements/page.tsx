import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { suggestedPlacementMmrForRank } from "@/lib/placement-mmr";
import { normalizeSeasonCategory } from "@/lib/season-categories";
import { getSeasonPlacementRules } from "@/lib/season-placement-rules";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import { SeasonPlacementRulesForm } from "@/components/admin/season-placement-rules-form";

export default async function AdminSeasonPlacementsPage({
  params,
}: {
  params: Promise<{ seasonId: string }>;
}) {
  const { seasonId } = await params;
  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true, name: true, category: true },
  });
  if (!season) notFound();

  const category = normalizeSeasonCategory(season.category);
  const [placementRules, rankTiers] = await Promise.all([
    getSeasonPlacementRules(prisma, season.id, category),
    getSeasonRankTiers(season.id),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/seasons" className="text-sm text-sky-400 hover:underline">
          ← Back to seasons
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Automatic placements for {season.name}</h1>
        <p className="mt-2 max-w-3xl text-sm text-zinc-400">
          These ranges decide a new player&apos;s starting MMR from their first mogi score. Imported
          and manually edited placements are protected.
        </p>
      </div>

      <SeasonPlacementRulesForm
        seasonId={season.id}
        initialRules={placementRules}
        rankOptions={rankTiers.map((tier) => ({
          name: tier.name,
          suggestedMmr: suggestedPlacementMmrForRank(tier.name, rankTiers),
        }))}
      />
    </div>
  );
}
