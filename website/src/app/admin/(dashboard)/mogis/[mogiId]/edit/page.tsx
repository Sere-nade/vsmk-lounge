import Link from "next/link";
import { notFound } from "next/navigation";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { buildHlorenziText } from "@/lib/hlorenzi";
import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import { EditMogiForm } from "@/components/admin/edit-mogi-form";

export default async function EditMogiPage({
  params,
}: {
  params: Promise<{ mogiId: string }>;
}) {
  const { mogiId } = await params;
  const mogi = await prisma.mogi.findUnique({
    where: { id: mogiId },
    include: {
      season: true,
      teams: {
        orderBy: { rank: "asc" },
        include: {
          players: {
            orderBy: [{ slotIndex: "asc" }, { isSubstitute: "asc" }, { id: "asc" }],
            include: { player: { select: { name: true } } },
          },
        },
      },
    },
  });

  if (!mogi) notFound();

  const sourceText =
    mogi.sourceText?.trim() ||
    buildHlorenziText(
      mogi.format,
      mogi.teams.map((team) => ({
        tag: team.tag || undefined,
        players: team.players.map((player) => ({
          name: player.player.name,
          raceScores: player.raceScores.split("|").map(Number),
        })),
      }))
    );

  return (
    <div>
      <div className="mb-6">
        <Link href="/admin/mogis" className="text-sm text-zinc-500 hover:underline">
          ← Back to mogis
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Edit Mogi</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {formatDate(mogi.playedAt, "MMM d, yyyy, h:mm a")} · {mogi.season.name} ·{" "}
          {MOGI_FORMAT_LABELS[mogi.format]}
        </p>
      </div>

      <EditMogiForm
        mogi={{
          id: mogi.id,
          playedAt: mogi.playedAt.toISOString(),
          raceCount: mogi.raceCount,
          roomNumber: mogi.roomNumber,
          tier: mogi.tier,
          notes: mogi.notes,
          sourceText,
          penalties: mogi.teams.flatMap((team) =>
            team.players.map((player) => ({
              name: player.player.name,
              penalty: player.subPenalty,
            }))
          ),
        }}
      />
    </div>
  );
}
