import Link from "next/link";
import { format as formatDate } from "date-fns";
import { prisma } from "@/lib/prisma";
import { MOGI_FORMAT_LABELS, MOGI_FORMATS } from "@/lib/mogi-format";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import {
  categoryLabel,
  normalizeSeasonCategory,
  SEASON_CATEGORY_CODES,
} from "@/lib/season-categories";
import type { MogiFormat } from "@/generated/prisma/enums";
import { formatMogiTierLabel } from "@/lib/mogi-tier";

type TeamRecord = {
  key: string;
  format: MogiFormat;
  tier: string | null;
  score: number;
  holders: {
    teamId: string;
    mogiId: string;
    playedAt: Date;
    seasonName: string;
    players: string[];
  }[];
};

type RecordRow = {
  teamId: string;
  mogiId: string;
  format: MogiFormat;
  tier: string | null;
  score: number;
  playedAt: Date | string;
  seasonName: string;
  players: string | null;
};

const PLAYER_SEPARATOR = "\u001F";

function tierSortValue(tier: string | null): number {
  if (!tier) return Number.POSITIVE_INFINITY;
  const match = tier.match(/\d+/);
  return match ? Number(match[0]) : Number.POSITIVE_INFINITY - 1;
}

function recordSort(a: TeamRecord, b: TeamRecord): number {
  const formatDiff = MOGI_FORMATS.indexOf(a.format) - MOGI_FORMATS.indexOf(b.format);
  if (formatDiff !== 0) return formatDiff;

  const tierDiff = tierSortValue(a.tier) - tierSortValue(b.tier);
  if (tierDiff !== 0) return tierDiff;

  return formatMogiTierLabel(a.tier).localeCompare(formatMogiTierLabel(b.tier));
}

function teamLabel(players: string[]): string {
  return players.join(" / ");
}

export default async function RecordsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category: categoryParam } = await searchParams;
  const category = normalizeSeasonCategory(categoryParam);
  const rows = await prisma.$queryRaw<RecordRow[]>`
    WITH "MaxScores" AS (
      SELECT
        "Mogi"."format" AS "format",
        COALESCE(NULLIF(TRIM("Mogi"."tier"), ''), '__none__') AS "tierKey",
        MAX("MogiTeam"."score") AS "score"
      FROM "MogiTeam"
      JOIN "Mogi" ON "Mogi"."id" = "MogiTeam"."mogiId"
      JOIN "Season" ON "Season"."id" = "Mogi"."seasonId"
      WHERE "Season"."category" = ${category}
      GROUP BY "Mogi"."format", COALESCE(NULLIF(TRIM("Mogi"."tier"), ''), '__none__')
    )
    SELECT
      "MogiTeam"."id" AS "teamId",
      "Mogi"."id" AS "mogiId",
      "Mogi"."format" AS "format",
      NULLIF(TRIM("Mogi"."tier"), '') AS "tier",
      "MogiTeam"."score" AS "score",
      "Mogi"."playedAt" AS "playedAt",
      "Season"."name" AS "seasonName",
      (
        SELECT GROUP_CONCAT("OrderedPlayers"."name", ${PLAYER_SEPARATOR})
        FROM (
          SELECT "Player"."name" AS "name"
          FROM "MogiPlayer"
          JOIN "Player" ON "Player"."id" = "MogiPlayer"."playerId"
          WHERE "MogiPlayer"."mogiTeamId" = "MogiTeam"."id"
          ORDER BY "MogiPlayer"."score" DESC, "Player"."name" COLLATE NOCASE ASC
        ) AS "OrderedPlayers"
      ) AS "players"
    FROM "MogiTeam"
    JOIN "Mogi" ON "Mogi"."id" = "MogiTeam"."mogiId"
    JOIN "Season" ON "Season"."id" = "Mogi"."seasonId"
    JOIN "MaxScores" ON
      "MaxScores"."format" = "Mogi"."format"
      AND "MaxScores"."tierKey" = COALESCE(NULLIF(TRIM("Mogi"."tier"), ''), '__none__')
      AND "MaxScores"."score" = "MogiTeam"."score"
    WHERE "Season"."category" = ${category}
    ORDER BY "Mogi"."format" ASC, "tier" ASC, "MogiTeam"."score" DESC, "Mogi"."playedAt" ASC
  `;

  const recordsByKey = new Map<string, TeamRecord>();

  for (const row of rows) {
    const tier = row.tier?.trim() || null;
    const key = `${row.format}:${tier ?? "none"}`;
    const holder = {
      teamId: row.teamId,
      mogiId: row.mogiId,
      playedAt: new Date(row.playedAt),
      seasonName: row.seasonName,
      players: row.players?.split(PLAYER_SEPARATOR).filter(Boolean) ?? [],
    };

    const existing = recordsByKey.get(key);
    if (!existing || Number(row.score) > existing.score) {
      recordsByKey.set(key, {
        key,
        format: row.format,
        tier,
        score: Number(row.score),
        holders: [holder],
      });
      continue;
    }

    if (Number(row.score) === existing.score) {
      existing.holders.push(holder);
    }
  }

  const records = [...recordsByKey.values()].sort(recordSort);
  const recordsByFormat = MOGI_FORMATS.map((format) => ({
    format,
    records: records.filter((record) => record.format === format),
  })).filter((group) => group.records.length > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Records</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {categoryLabel(category)} all-time highest team scores, grouped by format and tier.
          Tied records show every matching team.
        </p>
      </div>
      <SeasonCategoryTabs basePath="/records" currentCategory={category} />

      {recordsByFormat.length === 0 ? (
        <div className="rounded-lg border border-zinc-800 bg-[#111] p-6 text-center text-zinc-500">
          No mogis have been posted yet.
        </div>
      ) : (
        <div className="space-y-8">
          {recordsByFormat.map((group) => (
            <section key={group.format} className="space-y-3">
              <h2 className="text-xl font-semibold">
                {SEASON_CATEGORY_CODES[category]} {MOGI_FORMAT_LABELS[group.format]}
              </h2>

              <div className="overflow-x-auto border border-[#444]">
                <table className="w-full min-w-[850px] border-collapse bg-[rgba(33,33,33,0.7)] text-left text-sm text-white">
                  <thead>
                    <tr className="bg-[#222] text-center">
                      <th className="px-3 py-2 text-left font-normal">Tier</th>
                      <th className="px-3 py-2 font-normal">Record</th>
                      <th className="px-3 py-2 text-left font-normal">
                        {group.format === "FFA" ? "Player" : "Team"}
                      </th>
                      <th className="px-3 py-2 text-left font-normal">Season</th>
                      <th className="px-3 py-2 text-left font-normal">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.records.flatMap((record) =>
                      record.holders.map((holder, holderIndex) => (
                        <tr
                          key={`${record.key}:${holder.teamId}`}
                          className="border-t border-[#444]"
                          style={
                            holderIndex > 0
                              ? { backgroundColor: "rgba(55,55,55,0.45)" }
                              : undefined
                          }
                        >
                          {holderIndex === 0 && (
                            <>
                              <td
                                rowSpan={record.holders.length}
                                className="px-3 py-2 align-top text-zinc-300"
                              >
                                {formatMogiTierLabel(record.tier)}
                              </td>
                              <td
                                rowSpan={record.holders.length}
                                className="px-3 py-2 text-center align-top text-lg text-[#fffa69]"
                              >
                                {record.score}
                              </td>
                            </>
                          )}
                          <td className="px-3 py-2">
                            <Link href={`/mogis/${holder.mogiId}`} className="!text-[#00a5d8]">
                              {teamLabel(holder.players)}
                            </Link>
                          </td>
                          <td className="px-3 py-2 text-zinc-300">{holder.seasonName}</td>
                          <td className="px-3 py-2 text-zinc-400">
                            {formatDate(holder.playedAt, "MMM d, yyyy, h:mm a")}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
