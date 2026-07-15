import Link from "next/link";
import { SeasonMmrFormulaForm } from "@/components/admin/season-mmr-formula-form";
import { getSeasonMmrFormulaSettings } from "@/lib/mmr-formula-settings";
import { prisma } from "@/lib/prisma";

export default async function AdminSeasonFormulaPage({
  params,
}: {
  params: Promise<{ seasonId: string }>;
}) {
  const { seasonId } = await params;
  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true, name: true },
  });

  if (!season) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Season not found</h1>
        <Link href="/admin/seasons" className="mt-4 inline-block text-sky-400 hover:underline">
          Back to seasons
        </Link>
      </div>
    );
  }

  const formula = await getSeasonMmrFormulaSettings(prisma, season.id);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/seasons" className="text-sm text-sky-400 hover:underline">
          ← Back to seasons
        </Link>
        <h1 className="mt-2 text-2xl font-bold">MMR formula for {season.name}</h1>
        <p className="mt-2 max-w-3xl text-sm text-zinc-400">
          This uses the MK8DX/Hlorenzi formula with baseline <span className="font-semibold">b</span> and scaling factor{" "}
          <span className="font-semibold">p</span>.
        </p>
      </div>

      <SeasonMmrFormulaForm seasonId={season.id} initialFormula={formula} />
    </div>
  );
}
