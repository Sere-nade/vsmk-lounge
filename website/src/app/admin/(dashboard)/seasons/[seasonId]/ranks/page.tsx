import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import { SeasonRankTiersForm } from "@/components/admin/season-rank-tiers-form";

export default async function AdminSeasonRanksPage({
  params,
}: {
  params: Promise<{ seasonId: string }>;
}) {
  const { seasonId } = await params;
  const season = await prisma.season.findUnique({
    where: { id: seasonId },
  });
  if (!season) notFound();

  const rankTiers = await getSeasonRankTiers(season.id);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/seasons" className="text-sm text-zinc-500 hover:underline">
          ← Back to seasons
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Ranks for {season.name}</h1>
        <p className="mt-1 text-sm text-zinc-500">
          These ranks only apply to this season. They control leaderboard colors, player divisions,
          MMR chart bands, and promotion/demotion labels on mogi pages.
        </p>
      </div>

      <SeasonRankTiersForm seasonId={season.id} initialTiers={rankTiers} />
    </div>
  );
}
