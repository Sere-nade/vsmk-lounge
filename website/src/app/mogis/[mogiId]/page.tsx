import { notFound } from "next/navigation";
import Link from "next/link";
import { createHash } from "node:crypto";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { FormatBadge } from "@/components/format-badge";
import { MogiTableView } from "@/components/mogi-table-view";
import { MmrResultsTable } from "@/components/mmr-results-table";
import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import { competitionRanks } from "@/lib/ranking";
import { getRankForMmr, getRankIndex } from "@/lib/ranks";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
} from "@/lib/season-categories";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import { seasonQueryValue } from "@/lib/season-urls";
import type { MogiTeamRow } from "@/lib/mogi-view-types";
import { formatMogiTierLabel } from "@/lib/mogi-tier";

export default async function MogiDetailPage({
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
        include: {
          players: {
            include: { player: true },
            orderBy: [{ slotIndex: "asc" }, { isSubstitute: "asc" }, { id: "asc" }],
          },
        },
        orderBy: { rank: "asc" },
      },
    },
  });
  if (!mogi) notFound();

  const [rankTiers, seasonMogis] = await Promise.all([
    getSeasonRankTiers(mogi.seasonId),
    prisma.mogi.findMany({
      where: { seasonId: mogi.seasonId },
      orderBy: [{ playedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    }),
  ]);

  const tierIndex = (name: string) => getRankIndex(name, rankTiers);
  const tableImageVersion = mogi.tableImage
    ? createHash("sha1").update(mogi.tableImage).digest("hex").slice(0, 12)
    : null;
  const tierLabel = formatMogiTierLabel(mogi.tier);
  const seasonMogiNumber = seasonMogis.findIndex((seasonMogi) => seasonMogi.id === mogi.id) + 1;
  const resultId = seasonMogiNumber > 0 ? seasonMogiNumber.toString() : "-";
  const seasonCategory = normalizeSeasonCategory(mogi.season.category);
  const categoryQuery = seasonCategoryQueryValue(seasonCategory);
  const seasonParam = seasonQueryValue(mogi.season);

  // Individual rank is each player's own score compared against everyone else in the
  // mogi, independent of team - e.g. two players on different teams can tie for 2nd.
  const flatPlayers = mogi.teams.flatMap((t) => t.players);
  const individualRanks = competitionRanks(flatPlayers.map((p) => p.score));
  const individualRankByPlayerId = new Map(
    flatPlayers.map((p, i) => [p.id, individualRanks[i].rank])
  );

  const teamRows: MogiTeamRow[] = mogi.teams.map((team) => ({
    id: team.id,
    tag: team.tag,
    rank: team.rank,
    score: team.score,
    players: team.players.map((mp) => {
      const tierBefore = getRankForMmr(mp.mmrBefore, rankTiers).name;
      const tierAfter = getRankForMmr(mp.mmrAfter, rankTiers).name;
      const tierChange =
        tierIndex(tierAfter) > tierIndex(tierBefore)
          ? ("promoted" as const)
          : tierIndex(tierAfter) < tierIndex(tierBefore)
            ? ("demoted" as const)
            : null;
      return {
        id: mp.id,
        playerId: mp.player.id,
        name: mp.player.name,
        raceScores: mp.raceScores.split("|").map(Number),
        score: mp.score,
        individualRank: individualRankByPlayerId.get(mp.id)!,
        mmrChange: mp.mmrChange,
        mmrAfter: mp.mmrAfter,
        isSubstitute: mp.isSubstitute,
        subInRace: mp.subInRace,
        subOutRace: mp.subOutRace,
        subPenalty: mp.subPenalty,
        didNotFinish: mp.didNotFinish,
        tierChange,
        tierBeforeName: tierBefore,
        tierAfterName: tierAfter,
      };
    }),
  }));

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">Mogi Detail</h1>
          <FormatBadge format={mogi.format} />
        </div>
        <p className="mt-1 text-sm text-zinc-500">
          {formatDate(mogi.playedAt, "MMM d, yyyy 'at' h:mm a")} ·{" "}
          <Link href={`/seasons/${mogi.season.id}`} className="hover:underline">
            {mogi.season.name}
          </Link>
          <>{" · "}{mogi.raceCount} races</>
          {mogi.roomNumber != null && <> · Room {mogi.roomNumber}</>}
          <> · {formatMogiTierLabel(mogi.tier)}</>
        </p>
        {mogi.notes && <p className="mt-2 text-sm text-zinc-500">{mogi.notes}</p>}
      </div>

      <div className="space-y-5">
        {mogi.tableImage || mogi.isAutomatic ? (
          <div className="mx-auto max-w-[980px] overflow-hidden rounded-md bg-zinc-900 shadow-2xl shadow-black/50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/mogis/${mogi.id}/table.png${tableImageVersion ? `?v=${tableImageVersion}` : ""}`}
              alt={`Hlorenzi table for the ${formatDate(mogi.playedAt, "MMM d, yyyy")} mogi`}
              className="h-auto w-full"
            />
          </div>
        ) : (
          <MogiTableView
            teams={teamRows}
            dateLabel={formatDate(mogi.playedAt, "MMM d, yyyy · h:mm a")}
            categoryParam={categoryQuery}
            seasonParam={seasonParam}
          />
        )}

        <MmrResultsTable
          teams={teamRows}
          formatLabel={`${categoryLabel(seasonCategory)} ${MOGI_FORMAT_LABELS[mogi.format]}`}
          tierLabel={tierLabel}
          playedAt={mogi.playedAt}
          resultId={resultId}
          races={mogi.raceCount}
          categoryParam={categoryQuery}
          seasonParam={seasonParam}
        />
      </div>
    </div>
  );
}
