import "dotenv/config";

import { prisma } from "../src/lib/prisma";
import {
  getSeasonBaseMmrByPlayerId,
  recalculateSeasonMmr,
} from "../src/lib/recalculate-season-mmr";

type SeasonRepairTarget = {
  label: string;
  teamId: string;
};

type HlorenziTeamResponse = {
  matchCount: number;
  matches: HlorenziMatchResponse[];
};

type HlorenziMatchResponse = {
  id: string;
  index: number;
  matchData: string;
  ratingUpdates: HlorenziRatingUpdateResponse[] | null;
};

type HlorenziRatingUpdateResponse = {
  name: string;
  ratingBefore: number;
  ratingAfter: number;
  ratingAdjust: number;
};

type HlorenziMatchData = {
  ratingAdjustments?: { name: string; ratingDelta: number }[];
};

const SEASONS: SeasonRepairTarget[] = [
  { label: "RR Season 1", teamId: "VFhV5W" },
  { label: "RR Season 2", teamId: "D7D6u-" },
  { label: "RR Season 3", teamId: "226vyt" },
  { label: "RR Season 4", teamId: "xxwuMY" },
  { label: "RR Season 5", teamId: "W2cWZm" },
  { label: "RR Season 6", teamId: "ChbDNG" },
  { label: "CT Season 1", teamId: "Y6ND2_" },
  { label: "CT Season 2", teamId: "Bu5C_D" },
  { label: "TT Season 1", teamId: "Cc7nfW" },
];

const GRAPHQL_URL = "https://gb.hlorenzi.com/api/v1/graphql";
const PAGE_SIZE = 200;
const selectedTeamIds = new Set(
  process.argv
    .filter((argument) => argument.startsWith("--team="))
    .map((argument) => argument.slice("--team=".length))
);
const DRY_RUN = process.argv.includes("--dry-run");

function seasonIdFor(teamId: string) {
  return `hlorenzi_${teamId}`;
}

function mogiIdFor(matchId: string) {
  return `hlorenzi_match_${matchId}`;
}

function adjustmentIdFor(matchId: string, adjustmentIndex: number) {
  return `hlorenzi_adjustment_${matchId}_${adjustmentIndex}`;
}

function ratingToStoredMmr(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Math.trunc(Number.isFinite(parsed) ? parsed : fallback);
}

function normalizeName(name: string) {
  return name.trim().toLowerCase();
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function hlorenziGraphql<T>(query: string): Promise<T> {
  const response = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    body: query,
  });

  if (!response.ok) {
    throw new Error(`Hlorenzi GraphQL returned ${response.status} ${response.statusText}`);
  }

  const body = await response.json();
  if (body.errors?.length) {
    throw new Error(`Hlorenzi GraphQL error: ${JSON.stringify(body.errors)}`);
  }

  return body.data as T;
}

async function fetchSeason(teamId: string): Promise<HlorenziTeamResponse> {
  let team: HlorenziTeamResponse | null = null;
  let skip = 0;

  while (!team || skip < team.matchCount) {
    const query = `{
      team(teamId: "${teamId}") {
        matchCount
        matches(skip: ${skip}, count: ${PAGE_SIZE}) {
          id
          index
          matchData
          ratingUpdates { name ratingBefore ratingAfter ratingAdjust }
        }
      }
    }`;
    const data = await hlorenziGraphql<{ team: HlorenziTeamResponse | null }>(query);
    if (!data.team) throw new Error(`Could not fetch Hlorenzi season ${teamId}`);

    if (!team) team = { ...data.team, matches: [] };
    team.matches.push(...data.team.matches);
    skip += PAGE_SIZE;
  }

  team.matches.sort((a, b) => a.index - b.index);
  return team;
}

async function repairSeason(target: SeasonRepairTarget) {
  const seasonId = seasonIdFor(target.teamId);
  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true, name: true },
  });
  if (!season) {
    console.log(`[skip] ${target.label}: season ${seasonId} does not exist locally.`);
    return;
  }

  const hlorenziSeason = await fetchSeason(target.teamId);
  let repairedPlayers = 0;
  let repairedAdjustments = 0;
  let skippedPlayers = 0;
  let skippedAdjustments = 0;

  await prisma.$transaction(
    async (tx) => {
      for (const match of hlorenziSeason.matches) {
        const ratingUpdateByName = new Map(
          (match.ratingUpdates ?? []).map((update): [string, HlorenziRatingUpdateResponse] => [
            normalizeName(update.name),
            update,
          ])
        );
        if (ratingUpdateByName.size === 0) continue;

        const mogi = await tx.mogi.findUnique({
          where: { id: mogiIdFor(match.id) },
          include: {
            teams: {
              include: {
                players: {
                  include: { player: { select: { name: true } } },
                  orderBy: [{ slotIndex: "asc" }, { isSubstitute: "asc" }, { id: "asc" }],
                },
              },
            },
          },
        });

        if (mogi) {
          for (const team of mogi.teams) {
            for (const mogiPlayer of team.players) {
              const ratingUpdate = ratingUpdateByName.get(normalizeName(mogiPlayer.player.name));
              if (!ratingUpdate) {
                skippedPlayers += 1;
                continue;
              }

              const mmrBefore = ratingToStoredMmr(ratingUpdate.ratingBefore, mogiPlayer.mmrBefore);
              const mmrAfter = ratingToStoredMmr(
                ratingUpdate.ratingAfter - (Number(ratingUpdate.ratingAdjust) || 0),
                mogiPlayer.mmrAfter
              );
              const mmrChange = mmrAfter - mmrBefore;

              if (
                mogiPlayer.mmrBefore !== mmrBefore ||
                mogiPlayer.mmrAfter !== mmrAfter ||
                mogiPlayer.mmrChange !== mmrChange
              ) {
                repairedPlayers += 1;
                if (!DRY_RUN) {
                  await tx.mogiPlayer.update({
                    where: { id: mogiPlayer.id },
                    data: { mmrBefore, mmrAfter, mmrChange },
                  });
                }
              }
            }
          }
        }

        const matchData = safeJsonParse<HlorenziMatchData>(match.matchData, {});
        const adjustments = matchData.ratingAdjustments ?? [];
        for (const [adjustmentIndex, adjustment] of adjustments.entries()) {
          const ratingUpdate = ratingUpdateByName.get(normalizeName(adjustment.name));
          if (!ratingUpdate) {
            skippedAdjustments += 1;
            continue;
          }

          const ratingAdjust = Number(ratingUpdate.ratingAdjust) || 0;
          const updateIsAdjustmentOnly =
            Math.abs(ratingUpdate.ratingBefore - (ratingUpdate.ratingAfter - ratingAdjust)) <
            0.000001;
          const mmrBefore = ratingToStoredMmr(
            updateIsAdjustmentOnly
              ? ratingUpdate.ratingBefore
              : ratingUpdate.ratingAfter - ratingAdjust
          );
          const mmrAfter = ratingToStoredMmr(ratingUpdate.ratingAfter, mmrBefore + adjustment.ratingDelta);
          const amount = Number(adjustment.ratingDelta) || 0;

          const existingAdjustment = await tx.mmrAdjustment.findUnique({
            where: { id: adjustmentIdFor(match.id, adjustmentIndex) },
            select: { id: true, amount: true, mmrBefore: true, mmrAfter: true },
          });
          if (!existingAdjustment) {
            skippedAdjustments += 1;
            continue;
          }

          if (
            existingAdjustment.amount !== amount ||
            existingAdjustment.mmrBefore !== mmrBefore ||
            existingAdjustment.mmrAfter !== mmrAfter
          ) {
            repairedAdjustments += 1;
            if (!DRY_RUN) {
              await tx.mmrAdjustment.update({
                where: { id: existingAdjustment.id },
                data: { amount, mmrBefore, mmrAfter },
              });
            }
          }
        }
      }

      if (!DRY_RUN) {
        const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, seasonId);
        await recalculateSeasonMmr(tx, seasonId, baseMmrByPlayerId);
      }
    },
    { timeout: 600000 }
  );

  console.log(
    `[ok] ${target.label}: repaired ${repairedPlayers} player rows and ${repairedAdjustments} adjustment rows` +
      (skippedPlayers || skippedAdjustments
        ? `; skipped ${skippedPlayers} player rows and ${skippedAdjustments} adjustments`
        : "")
  );
}

async function main() {
  const targets =
    selectedTeamIds.size > 0
      ? SEASONS.filter((target) => selectedTeamIds.has(target.teamId))
      : SEASONS;

  for (const target of targets) {
    await repairSeason(target);
  }

  console.log(DRY_RUN ? "Dry run complete." : "Repair complete.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
