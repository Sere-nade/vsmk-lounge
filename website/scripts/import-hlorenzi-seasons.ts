import "dotenv/config";

import { copyFileSync, existsSync } from "node:fs";
import { basename, join } from "node:path";
import { prisma } from "../src/lib/prisma";
import { calculateMogiPlayerMmrChanges } from "../src/lib/mmr";
import { clampMmr } from "../src/lib/mmr-limits";
import { competitionRanks } from "../src/lib/ranking";
import { getIconForRankName } from "../src/lib/ranks";
import type { MogiFormat, SeasonCategory } from "../src/generated/prisma/enums";

type SeasonImportTarget = {
  category: SeasonCategory;
  label: string;
  seasonNumber: number;
  teamId: string;
  url: string;
};

type HlorenziTeamResponse = {
  id: string;
  name: string;
  createDate: number;
  activityDate: number;
  matchCount: number;
  ratingMin: number | null;
  ratingAverageByTeam: boolean | null;
  ratingMk8dxMmr: {
    initial: number | null;
    scalingFactors: number[] | null;
    baselines: number[] | null;
  } | null;
  tiers: { name: string; lowerBound: number; color: string }[] | null;
  players: HlorenziLoungePlayerResponse[] | null;
  matches: HlorenziMatchResponse[];
};

type HlorenziLoungePlayerResponse = {
  name: string;
  initialRating: number | null;
};

type HlorenziMatchResponse = {
  id: string;
  index: number;
  playDate: number;
  createDate: number;
  modifyDate: number;
  matchData: string;
  ratingUpdates: HlorenziRatingUpdateResponse[] | null;
};

type HlorenziRatingUpdateResponse = {
  name: string;
  ratingBefore: number;
  ratingAfter: number;
  ratingAdjust: number;
  firstMatch: boolean | null;
};

type HlorenziMatchData = {
  date?: number;
  game?: string;
  ratingMult?: number;
  ratingAdjustments?: { name: string; ratingDelta: number }[];
  teams?: HlorenziTeamData[];
};

type HlorenziTeamData = {
  tag?: string;
  penalty?: number;
  players?: HlorenziPlayerData[];
};

type HlorenziPlayerData = {
  name: string;
  scores?: number[];
  penalty?: number;
};

type ImportPlayer = {
  id: string;
  name: string;
};

type BuiltParticipant = {
  playerId: string;
  playerName: string;
  raceScores: number[];
  score: number;
  slotIndex: number;
  isSubstitute: boolean;
  subInRace: number | null;
  subOutRace: number | null;
  subPenalty: number;
};

type BuiltTeam = {
  tag: string | null;
  score: number;
  participants: BuiltParticipant[];
};

const SEASONS: SeasonImportTarget[] = [
  { category: "RT", label: "Season 1", seasonNumber: 1, teamId: "VFhV5W", url: "https://gb.hlorenzi.com/reg/VFhV5W" },
  { category: "RT", label: "Season 2", seasonNumber: 2, teamId: "D7D6u-", url: "https://gb.hlorenzi.com/reg/D7D6u-" },
  { category: "RT", label: "Season 3", seasonNumber: 3, teamId: "226vyt", url: "https://gb.hlorenzi.com/reg/226vyt" },
  { category: "RT", label: "Season 4", seasonNumber: 4, teamId: "xxwuMY", url: "https://gb.hlorenzi.com/reg/xxwuMY" },
  { category: "RT", label: "Season 5", seasonNumber: 5, teamId: "W2cWZm", url: "https://gb.hlorenzi.com/reg/W2cWZm" },
  { category: "RT", label: "Season 6", seasonNumber: 6, teamId: "ChbDNG", url: "https://gb.hlorenzi.com/reg/ChbDNG" },
  { category: "CT", label: "Season 1", seasonNumber: 1, teamId: "Y6ND2_", url: "https://gb.hlorenzi.com/reg/Y6ND2_" },
  { category: "CT", label: "Season 2", seasonNumber: 2, teamId: "Bu5C_D", url: "https://gb.hlorenzi.com/reg/Bu5C_D" },
  { category: "TT", label: "Season 1", seasonNumber: 1, teamId: "Cc7nfW", url: "https://gb.hlorenzi.com/reg/Cc7nfW" },
];

const GRAPHQL_URL = "https://gb.hlorenzi.com/api/v1/graphql";
const PAGE_SIZE = 200;
const DB_PATH = process.env.DATABASE_URL?.replace(/^file:/, "") || "dev.db";
const SHOULD_REPLACE = process.argv.includes("--replace");
const DRY_RUN = process.argv.includes("--dry-run");
const VERBOSE_SKIPS = process.argv.includes("--verbose-skips");

function seasonIdFor(teamId: string) {
  return `hlorenzi_${teamId}`;
}

function mogiIdFor(matchId: string) {
  return `hlorenzi_match_${matchId}`;
}

function teamIdFor(matchId: string, teamIndex: number) {
  return `hlorenzi_team_${matchId}_${teamIndex}`;
}

function mogiPlayerIdFor(matchId: string, teamIndex: number, playerIndex: number, suffix = "") {
  return `hlorenzi_mp_${matchId}_${teamIndex}_${playerIndex}${suffix}`;
}

function adjustmentIdFor(matchId: string, adjustmentIndex: number) {
  return `hlorenzi_adjustment_${matchId}_${adjustmentIndex}`;
}

function placementIdFor(seasonId: string, playerId: string) {
  return `placement_${seasonId}_${playerId}`;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function asFiniteNumber(value: unknown, fallback: number): number {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function ratingToStoredMmr(value: unknown, fallback: number): number {
  return Math.trunc(asFiniteNumber(value, fallback));
}

function formatDateDirective(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function scoreTotal(scores: number[]) {
  return scores.reduce((sum, score) => sum + score, 0);
}

function normalizedPlayerName(name: string): string {
  return name.trim().toLowerCase();
}

const COMBINED_SUB_NAME = /^(.+?)\((\d+)\)\/(.+?)\((\d+)\)$/;

function splitCombinedSubScores(
  scores: number[],
  starterRaces: number,
  subRaces: number
): { starterScores: number[]; subScores: number[] } {
  const totalRaces = starterRaces + subRaces;
  const racesPerColumn = totalRaces / scores.length;
  if (!Number.isFinite(racesPerColumn) || racesPerColumn <= 0) {
    return { starterScores: scores, subScores: scores.map(() => 0) };
  }

  const starterScores: number[] = [];
  const subScores: number[] = [];
  for (let index = 0; index < scores.length; index += 1) {
    const columnStartRace = Math.floor(index * racesPerColumn) + 1;
    const columnEndRace = Math.floor((index + 1) * racesPerColumn);
    const score = scores[index] ?? 0;

    if (columnEndRace <= starterRaces) {
      starterScores.push(score);
      subScores.push(0);
    } else if (columnStartRace > starterRaces) {
      starterScores.push(0);
      subScores.push(score);
    } else {
      starterScores.push(score);
      subScores.push(0);
    }
  }

  return { starterScores, subScores };
}

function racesPlayedBySubstitute(
  participant: { isSubstitute?: boolean | null; subInRace?: number | null },
  raceCount: number
): number {
  if (!participant.isSubstitute || participant.subInRace == null) return raceCount;
  return Math.max(0, raceCount - participant.subInRace + 1);
}

function adjustMmrChangeForSubstitution(
  rawChange: number,
  participant: {
    isSubstitute?: boolean | null;
    subInRace?: number | null;
    subOutRace?: number | null;
    subPenalty?: number | null;
  },
  raceCount: number
): number {
  const penalty = Math.max(0, participant.subPenalty ?? 0);
  let adjustedChange: number;

  if (participant.isSubstitute && participant.subInRace != null) {
    adjustedChange =
      rawChange <= 0 ? 0 : Math.round(rawChange * (racesPlayedBySubstitute(participant, raceCount) / raceCount));
  } else if (participant.subOutRace != null) {
    adjustedChange = Math.min(0, rawChange);
  } else {
    adjustedChange = rawChange;
  }

  return adjustedChange - penalty;
}

function formatForTeams(teams: BuiltTeam[]): MogiFormat | null {
  const teamCount = teams.length;
  const slotsPerTeam = teams[0]?.participants.filter((player) => !player.isSubstitute).length ?? 0;
  if (teamCount >= 2 && slotsPerTeam === 1) return "FFA";
  if (teamCount === 6 && slotsPerTeam === 2) return "TEAMS_2";
  if (teamCount === 4 && slotsPerTeam === 3) return "TEAMS_3";
  if (teamCount === 3 && slotsPerTeam === 4) return "TEAMS_4";
  if (teamCount === 2 && slotsPerTeam === 6) return "TEAMS_6";
  return null;
}

function buildSourceText(teams: BuiltTeam[], playedAt: Date, adjustments: { name: string; ratingDelta: number }[]) {
  const tableText = teams
    .map((team) =>
      [
        team.tag || "-",
        ...team.participants
          .filter((player) => !player.isSubstitute)
          .map((player) => `${player.playerName} ${player.raceScores.join("|")}`),
      ].join("\n")
    )
    .join("\n\n");

  const adjustmentText = adjustments
    .filter((adjustment) => adjustment.ratingDelta !== 0)
    .map((adjustment) => `${adjustment.name} !${adjustment.ratingDelta}`)
    .join("\n");

  return [`#date ${formatDateDirective(playedAt)}`, tableText, adjustmentText].filter(Boolean).join("\n\n");
}

function isAdjustmentOnlyTable(matchData: HlorenziMatchData): boolean {
  const teams = matchData.teams ?? [];
  if (teams.length !== 1) return false;
  const team = teams[0];
  const players = team.players ?? [];
  return (
    (team.tag ?? "").toLowerCase() === "penalty" &&
    players.length === 1 &&
    players[0].name.toLowerCase() === "adjustments" &&
    (players[0].scores ?? []).every((score) => Number(score) === 0)
  );
}

function ratingSettingsFrom(team: HlorenziTeamResponse) {
  const baselines = team.ratingMk8dxMmr?.baselines ?? [];
  const scalingFactors = team.ratingMk8dxMmr?.scalingFactors ?? [];
  return {
    initial: asFiniteNumber(team.ratingMk8dxMmr?.initial, 1000),
    baselines: {
      1: asFiniteNumber(baselines[0], 19),
      2: asFiniteNumber(baselines[1], 39),
      3: asFiniteNumber(baselines[2], 59),
      4: asFiniteNumber(baselines[3], 79),
      5: asFiniteNumber(baselines[4], 89),
      6: asFiniteNumber(baselines[5], 99),
    },
    scalingFactors: {
      1: asFiniteNumber(scalingFactors[0], 2.1),
      2: asFiniteNumber(scalingFactors[1], 3),
      3: asFiniteNumber(scalingFactors[2], 3.2),
      4: asFiniteNumber(scalingFactors[3], 3.35),
      5: asFiniteNumber(scalingFactors[4], 3.475),
      6: asFiniteNumber(scalingFactors[5], 3.5),
    },
    useAverageTeamRating: Boolean(team.ratingAverageByTeam ?? true),
  };
}

async function hlorenziGraphql<T>(query: string): Promise<T> {
  const response = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: { "content-type": "text/plain;charset=UTF-8" },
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

async function fetchSeason(target: SeasonImportTarget): Promise<HlorenziTeamResponse> {
  let team: HlorenziTeamResponse | null = null;
  let skip = 0;

  while (!team || skip < team.matchCount) {
    const query = `{
      team(teamId: "${target.teamId}") {
        id
        name
        createDate
        activityDate
        ratingMin
        ratingAverageByTeam
        tiers { name lowerBound color }
        ratingMk8dxMmr { initial scalingFactors baselines }
        players { name initialRating }
        matchCount
        matches(skip: ${skip}, count: ${PAGE_SIZE}) {
          id
          index
          playDate
          createDate
          modifyDate
          matchData
          ratingUpdates { name ratingBefore ratingAfter ratingAdjust firstMatch }
        }
      }
    }`;
    const data = await hlorenziGraphql<{ team: HlorenziTeamResponse | null }>(query);
    if (!data.team) throw new Error(`Could not fetch Hlorenzi season ${target.url}`);

    if (!team) {
      team = { ...data.team, matches: [] };
    }
    team.matches.push(...data.team.matches);
    skip += PAGE_SIZE;
  }

  team.matches.sort((a, b) => a.index - b.index || a.playDate - b.playDate);
  return team;
}

async function deleteExistingImportedSeason(tx: typeof prisma, seasonId: string) {
  await tx.$executeRawUnsafe(
    `DELETE FROM "MogiPlayer" WHERE "mogiTeamId" IN (SELECT "id" FROM "MogiTeam" WHERE "mogiId" IN (SELECT "id" FROM "Mogi" WHERE "seasonId" = ?))`,
    seasonId
  );
  await tx.$executeRawUnsafe(
    `DELETE FROM "MogiTeam" WHERE "mogiId" IN (SELECT "id" FROM "Mogi" WHERE "seasonId" = ?)`,
    seasonId
  );
  await tx.mogi.deleteMany({ where: { seasonId } });
  await tx.mmrAdjustment.deleteMany({ where: { seasonId } });
  await tx.playerSeasonPlacement.deleteMany({ where: { seasonId } });
  await tx.seasonRankTier.deleteMany({ where: { seasonId } });
  await tx.seasonMmrFormula.deleteMany({ where: { seasonId } });
  await tx.season.deleteMany({ where: { id: seasonId } });
}

async function resolvePlayer(name: string, lowerNameToPlayer: Map<string, ImportPlayer>): Promise<ImportPlayer> {
  const normalizedName = name.trim();
  const lowerName = normalizedName.toLowerCase();
  const cached = lowerNameToPlayer.get(lowerName);
  if (cached) return cached;

  const existingPlayers = await prisma.player.findMany({
    where: { name: { equals: normalizedName } },
    select: { id: true, name: true },
    take: 1,
  });
  const existing = existingPlayers[0];
  if (existing) {
    lowerNameToPlayer.set(lowerName, existing);
    return existing;
  }

  const created = await prisma.player.create({
    data: { name: normalizedName },
    select: { id: true, name: true },
  });
  lowerNameToPlayer.set(lowerName, created);
  return created;
}

async function buildTeams(
  matchId: string,
  matchData: HlorenziMatchData,
  lowerNameToPlayer: Map<string, ImportPlayer>
): Promise<BuiltTeam[]> {
  const teams: BuiltTeam[] = [];
  for (const [teamIndex, team] of (matchData.teams ?? []).entries()) {
    const participants: BuiltParticipant[] = [];
    const namesUsedInTeam = new Map<string, number>();
    const resolveTeamPlayer = async (name: string, playerIndex: number) => {
      const trimmed = name.trim();
      const key = trimmed.toLowerCase();
      const count = namesUsedInTeam.get(key) ?? 0;
      namesUsedInTeam.set(key, count + 1);

      // Some old Hlorenzi records reuse placeholder names like "Player" or
      // "Blank" inside the same team. Our schema correctly forbids the same
      // player twice on one team, so keep the visible base name but make the DB
      // player unique enough to import the historical row.
      const lookupName =
        count === 0 ? trimmed : `${trimmed} (${matchId}-${teamIndex + 1}-${playerIndex + 1})`;
      return resolvePlayer(lookupName, lowerNameToPlayer);
    };

    for (const [playerIndex, player] of (team.players ?? []).entries()) {
      const rawScores = (player.scores ?? []).map((score) => Number(score) || 0);
      const scorePenalty = Number(player.penalty ?? 0) || 0;
      const subMatch = player.name.trim().match(COMBINED_SUB_NAME);

      if (subMatch) {
        const [, starterName, starterRacesText, subName, subRacesText] = subMatch;
        const starterRaces = Number(starterRacesText);
        const subRaces = Number(subRacesText);
        const starter = await resolveTeamPlayer(starterName, playerIndex);
        const sub = await resolveTeamPlayer(subName, playerIndex);
        const { starterScores, subScores } = splitCombinedSubScores(rawScores, starterRaces, subRaces);
        const slotIndex = playerIndex;

        participants.push({
          playerId: starter.id,
          playerName: starter.name,
          raceScores: starterScores,
          score: scoreTotal(starterScores) + scorePenalty,
          slotIndex,
          isSubstitute: false,
          subInRace: null,
          subOutRace: starterRaces,
          subPenalty: 0,
        });
        participants.push({
          playerId: sub.id,
          playerName: sub.name,
          raceScores: subScores,
          score: scoreTotal(subScores),
          slotIndex,
          isSubstitute: true,
          subInRace: starterRaces + 1,
          subOutRace: null,
          subPenalty: 0,
        });
      } else {
        const resolved = await resolveTeamPlayer(player.name, playerIndex);
        participants.push({
          playerId: resolved.id,
          playerName: resolved.name,
          raceScores: rawScores,
          score: scoreTotal(rawScores) + scorePenalty,
          slotIndex: playerIndex,
          isSubstitute: false,
          subInRace: null,
          subOutRace: null,
          subPenalty: 0,
        });
      }
    }

    teams.push({
      tag: team.tag?.trim() || `Team ${teamIndex + 1}`,
      score: participants.reduce((sum, player) => sum + player.score, Number(team.penalty ?? 0) || 0),
      participants,
    });
  }

  const populatedTeams = teams.filter((team) => team.participants.length > 0);
  const onlyTeam = populatedTeams[0];
  const singleFfaTeam =
    populatedTeams.length === 1 &&
    onlyTeam.participants.filter((player) => !player.isSubstitute).length > 1;

  if (!singleFfaTeam) return populatedTeams;

  return onlyTeam.participants
    .filter((player) => !player.isSubstitute)
    .map((player, playerIndex) => ({
      tag: String(playerIndex + 1),
      score: player.score,
      participants: [
        {
          ...player,
          slotIndex: 0,
        },
      ],
    }));
}

async function importSeason(
  target: SeasonImportTarget,
  team: HlorenziTeamResponse,
  activeSeasonIdsByCategory: Map<SeasonCategory, string>,
  lowerNameToPlayer: Map<string, ImportPlayer>
) {
  const seasonId = seasonIdFor(target.teamId);
  const existing = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true },
  });
  const existingPlacementRules = existing
    ? await prisma.seasonPlacementRule.findMany({
        where: { seasonId },
        orderBy: { position: "asc" },
        select: {
          rankName: true,
          minScore: true,
          maxScore: true,
          placementMmr: true,
          position: true,
        },
      })
    : [];
  if (existing && !SHOULD_REPLACE) {
    throw new Error(
      `${team.name} already exists as ${seasonId}. Re-run with --replace after confirming the backup.`
    );
  }

  const settings = ratingSettingsFrom(team);
  const minimumMmr = asFiniteNumber(team.ratingMin, -2000);
  const firstMatchDate = new Date(team.matches[0]?.playDate ?? team.createDate);
  const lastMatchDate = new Date(team.matches.at(-1)?.playDate ?? team.activityDate);
  const isActive = activeSeasonIdsByCategory.get(target.category) === seasonId;
  const currentMmrByPlayerId = new Map<string, number>();
  const peakMmrByPlayerId = new Map<string, number>();
  const baseMmrByPlayerId = new Map<string, number>();
  const initialMmrByName = new Map(
    (team.players ?? []).map((player): [string, number] => [
      normalizedPlayerName(player.name),
      ratingToStoredMmr(player.initialRating, settings.initial),
    ])
  );
  const touchedPlayerIds = new Set<string>();
  let importedMogis = 0;
  let importedAdjustments = 0;
  let skippedTables = 0;

  await prisma.$transaction(
    async (tx) => {
      if (existing) {
        await deleteExistingImportedSeason(tx as typeof prisma, seasonId);
      }

      if (isActive) {
        await tx.season.updateMany({
          where: { category: target.category, isActive: true, id: { not: seasonId } },
          data: { isActive: false },
        });
      }

      await tx.season.create({
        data: {
          id: seasonId,
          name: team.name || `${target.category} ${target.label}`,
          category: target.category,
          startDate: firstMatchDate,
          endDate: isActive ? null : lastMatchDate,
          isActive,
          usesExplicitPlayerBase: true,
          startingMmr: settings.initial,
          minimumMmr,
          createdAt: new Date(team.createDate),
          mmrFormula: {
            create: {
              id: `formula_${seasonId}`,
              soloBaseline: settings.baselines[1],
              duoBaseline: settings.baselines[2],
              trioBaseline: settings.baselines[3],
              fourPlayerBaseline: settings.baselines[4],
              fivePlayerBaseline: settings.baselines[5],
              sixPlayerBaseline: settings.baselines[6],
              soloScaling: settings.scalingFactors[1],
              duoScaling: settings.scalingFactors[2],
              trioScaling: settings.scalingFactors[3],
              fourPlayerScaling: settings.scalingFactors[4],
              fivePlayerScaling: settings.scalingFactors[5],
              sixPlayerScaling: settings.scalingFactors[6],
              useAverageTeamRating: settings.useAverageTeamRating,
            },
          },
          rankTiers: {
            create: (team.tiers ?? []).map((tier, index) => ({
              name: tier.name,
              minMmr: asFiniteNumber(tier.lowerBound, minimumMmr),
              color: tier.color,
              icon: getIconForRankName(tier.name),
              position: index,
            })),
          },
          placementRules: existingPlacementRules.length
            ? {
                create: existingPlacementRules.map((rule) => ({
                  rankName: rule.rankName,
                  minScore: rule.minScore,
                  maxScore: rule.maxScore,
                  placementMmr: rule.placementMmr,
                  position: rule.position,
                })),
              }
            : undefined,
        },
      });
    },
    { timeout: 120000 }
  );

  const initialMmrForName = (name: string) =>
    initialMmrByName.get(normalizedPlayerName(name)) ?? settings.initial;

  const ensurePlayerBaseMmr = (playerId: string, playerName: string) => {
    if (!baseMmrByPlayerId.has(playerId)) {
      baseMmrByPlayerId.set(playerId, initialMmrForName(playerName));
    }
    if (!currentMmrByPlayerId.has(playerId)) {
      const baseMmr = baseMmrByPlayerId.get(playerId) ?? settings.initial;
      currentMmrByPlayerId.set(playerId, baseMmr);
      peakMmrByPlayerId.set(playerId, baseMmr);
    }
  };

  for (const match of team.matches) {
    const matchData = safeJsonParse<HlorenziMatchData>(match.matchData, {});
    const playedAt = new Date(match.playDate || matchData.date || match.createDate);
    const createdAt = new Date(match.createDate || match.playDate);
    const ratingAdjustments = (matchData.ratingAdjustments ?? []).filter((adjustment) =>
      adjustment.name?.trim()
    );
    const ratingUpdateByName = new Map(
      (match.ratingUpdates ?? []).map((update): [string, HlorenziRatingUpdateResponse] => [
        normalizedPlayerName(update.name),
        update,
      ])
    );
    const ratingUpdateForName = (name: string) => ratingUpdateByName.get(normalizedPlayerName(name));

    const teams = await buildTeams(match.id, matchData, lowerNameToPlayer);
    for (const participant of teams.flatMap((importTeam) => importTeam.participants)) {
      ensurePlayerBaseMmr(participant.playerId, participant.playerName);
    }
    const adjustmentOnly = isAdjustmentOnlyTable(matchData);

    if (teams.length > 0 && !adjustmentOnly) {
      const format = formatForTeams(teams);
      if (!format) {
        skippedTables += 1;
        if (VERBOSE_SKIPS) {
          console.warn(
            `[${target.category} S${target.seasonNumber}] Skipped match #${match.index + 1} (${match.id}) because the team shape is unsupported.`
          );
        }
      } else {
        const raceCount = Math.max(1, Math.round(asFiniteNumber(matchData.ratingMult, 1) * 12));
        const teamRanks = competitionRanks(teams.map((importTeam) => importTeam.score));
        const slotsByTeam = teams.map((importTeam) =>
          [...new Set(importTeam.participants.map((player) => player.slotIndex))]
            .sort((a, b) => a - b)
            .map((slotIndex) => {
              const slotPlayers = importTeam.participants.filter((player) => player.slotIndex === slotIndex);
              return slotPlayers.find((player) => !player.isSubstitute) ?? slotPlayers[0];
            })
        );

        const currentMmrForPlayer = (playerId: string) => {
          if (!currentMmrByPlayerId.has(playerId)) {
            const baseMmr = baseMmrByPlayerId.get(playerId) ?? settings.initial;
            currentMmrByPlayerId.set(playerId, baseMmr);
            peakMmrByPlayerId.set(playerId, baseMmr);
          }
          return currentMmrByPlayerId.get(playerId)!;
        };

        const playerChangesByTeam = calculateMogiPlayerMmrChanges(
          teams.map((importTeam, teamIndex) => {
            const ratingPlayers = slotsByTeam[teamIndex];
            const playerMmrs = ratingPlayers.map((player) => currentMmrForPlayer(player.playerId));
            return {
              score: importTeam.score,
              avgMmr: playerMmrs.reduce((sum, mmr) => sum + mmr, 0) / playerMmrs.length,
              playerMmrs,
            };
          }),
          raceCount,
          {
            baselines: settings.baselines,
            scalingFactors: settings.scalingFactors,
            useAverageTeamRating: settings.useAverageTeamRating,
          }
        );

        const rowsForCreate = teams.map((importTeam, teamIndex) => {
          const slotPositionByIndex = new Map(
            slotsByTeam[teamIndex].map((slotPlayer, slotPosition) => [slotPlayer.slotIndex, slotPosition])
          );

          return {
            id: teamIdFor(match.id, teamIndex),
            tag: importTeam.tag,
            score: importTeam.score,
            rank: teamRanks[teamIndex].rank,
            isTied: teamRanks[teamIndex].isTied,
            players: {
              create: importTeam.participants.map((participant, playerIndex) => {
                const slotPosition = slotPositionByIndex.get(participant.slotIndex) ?? playerIndex;
                const rawChange = playerChangesByTeam[teamIndex]?.[slotPosition] ?? 0;
                const ratingUpdate = ratingUpdateForName(participant.playerName);
                const ratingAdjust = ratingUpdate ? Number(ratingUpdate.ratingAdjust) || 0 : 0;
                const fallbackMmrBefore = currentMmrForPlayer(participant.playerId);
                const mmrBefore = ratingUpdate
                  ? ratingToStoredMmr(ratingUpdate.ratingBefore, fallbackMmrBefore)
                  : fallbackMmrBefore;
                const change = ratingUpdate
                  ? ratingToStoredMmr(ratingUpdate.ratingAfter - ratingAdjust, mmrBefore) - mmrBefore
                  : adjustMmrChangeForSubstitution(rawChange, participant, raceCount);
                const mmrAfter = clampMmr(mmrBefore + change, minimumMmr);
                const mmrChange = mmrAfter - mmrBefore;
                currentMmrByPlayerId.set(participant.playerId, mmrAfter);
                peakMmrByPlayerId.set(
                  participant.playerId,
                  Math.max(peakMmrByPlayerId.get(participant.playerId) ?? mmrBefore, mmrAfter)
                );
                touchedPlayerIds.add(participant.playerId);

                return {
                  id: mogiPlayerIdFor(
                    match.id,
                    teamIndex,
                    playerIndex,
                    participant.isSubstitute ? "_sub" : ""
                  ),
                  playerId: participant.playerId,
                  raceScores: participant.raceScores.join("|"),
                  score: participant.score,
                  mmrBefore,
                  mmrAfter,
                  mmrChange,
                  slotIndex: participant.slotIndex,
                  isSubstitute: participant.isSubstitute,
                  subInRace: participant.subInRace,
                  subOutRace: participant.subOutRace,
                  subPenalty: participant.subPenalty,
                };
              }),
            },
          };
        });

        await prisma.mogi.create({
          data: {
            id: mogiIdFor(match.id),
            seasonId,
            format,
            tier: "All",
            playedAt,
            raceCount,
            sourceText: buildSourceText(teams, playedAt, ratingAdjustments),
            createdAt,
            teams: { create: rowsForCreate },
          },
        });
        importedMogis += 1;
      }
    }

    if (ratingAdjustments.length > 0) {
      await prisma.$transaction(
        async (tx) => {
          for (const [adjustmentIndex, adjustment] of ratingAdjustments.entries()) {
            const player = await resolvePlayer(adjustment.name, lowerNameToPlayer);
            ensurePlayerBaseMmr(player.id, adjustment.name);

            const ratingUpdate = ratingUpdateForName(adjustment.name);
            const fallbackMmrBefore = currentMmrByPlayerId.get(player.id)!;
            const ratingAdjust = Number(ratingUpdate?.ratingAdjust) || 0;
            const updateIsAdjustmentOnly = Boolean(
              ratingUpdate &&
                Math.abs(ratingUpdate.ratingBefore - (ratingUpdate.ratingAfter - ratingAdjust)) < 0.000001
            );
            const mmrBefore = ratingUpdate
              ? ratingToStoredMmr(
                  updateIsAdjustmentOnly ? ratingUpdate.ratingBefore : fallbackMmrBefore,
                  fallbackMmrBefore
                )
              : fallbackMmrBefore;
            const amount = Number(adjustment.ratingDelta) || 0;
            const mmrAfter = ratingUpdate
              ? clampMmr(ratingToStoredMmr(ratingUpdate.ratingAfter, mmrBefore + amount), minimumMmr)
              : clampMmr(mmrBefore + amount, minimumMmr);
            currentMmrByPlayerId.set(player.id, mmrAfter);
            peakMmrByPlayerId.set(player.id, Math.max(peakMmrByPlayerId.get(player.id) ?? mmrBefore, mmrAfter));
            touchedPlayerIds.add(player.id);

            await tx.mmrAdjustment.create({
              data: {
                id: adjustmentIdFor(match.id, adjustmentIndex),
                seasonId,
                playerId: player.id,
                amount,
                mmrBefore,
                mmrAfter,
                reason: `Hlorenzi adjustment from match #${match.index + 1}`,
                adjustedAt: new Date(playedAt.getTime() + 1),
                createdAt,
              },
            });
            importedAdjustments += 1;
          }
        },
        { timeout: 120000 }
      );
    }

    if ((match.index + 1) % 100 === 0 || match.index === team.matches.at(-1)?.index) {
      console.log(
        `[${target.category} S${target.seasonNumber}] Imported through match #${match.index + 1}/${team.matchCount}`
      );
    }
  }

  await prisma.$transaction(
    async (tx) => {
      for (const playerId of touchedPlayerIds) {
        const placementMmr = baseMmrByPlayerId.get(playerId) ?? settings.initial;
        await tx.playerSeasonPlacement.upsert({
          where: { seasonId_playerId: { seasonId, playerId } },
          create: {
            id: placementIdFor(seasonId, playerId),
            seasonId,
            playerId,
            mmr: placementMmr,
            source: "IMPORT",
          },
          update: { mmr: placementMmr, source: "IMPORT" },
        });

        if (isActive && target.category === "RT") {
          const mmr = currentMmrByPlayerId.get(playerId) ?? placementMmr;
          await tx.player.update({
            where: { id: playerId },
            data: {
              mmr,
              peakMmr: peakMmrByPlayerId.get(playerId) ?? mmr,
            },
          });
        }
      }
    },
    { timeout: 120000 }
  );

  return {
    adjustments: importedAdjustments,
    mogis: importedMogis,
    players: touchedPlayerIds.size,
    skippedTables,
  };
}

function backupDatabase() {
  if (!existsSync(DB_PATH)) {
    console.warn(`Database ${DB_PATH} was not found; no backup created.`);
    return null;
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
  const backupPath = join(process.cwd(), `${basename(DB_PATH)}.backup-hlorenzi-seasons-${stamp}`);
  copyFileSync(DB_PATH, backupPath);
  return backupPath;
}

async function main() {
  console.log(`Preparing to import ${SEASONS.length} Hlorenzi seasons...`);
  const activeSeasonIdsByCategory = new Map<SeasonCategory, string>();
  for (const category of ["RT", "CT", "TT"] as SeasonCategory[]) {
    const latest = [...SEASONS].reverse().find((season) => season.category === category);
    if (latest) activeSeasonIdsByCategory.set(category, seasonIdFor(latest.teamId));
  }

  const fetched = [];
  for (const target of SEASONS) {
    console.log(`[${target.category} S${target.seasonNumber}] Fetching ${target.url}`);
    const team = await fetchSeason(target);
    fetched.push({ target, team });
    console.log(
      `[${target.category} S${target.seasonNumber}] ${team.name}: ${team.matchCount} matches, ${team.tiers?.length ?? 0} ranks`
    );
  }

  if (DRY_RUN) {
    console.log("Dry run complete. No database changes were made.");
    return;
  }

  const backupPath = backupDatabase();
  if (backupPath) console.log(`Backup created: ${backupPath}`);

  const existingPlayers = await prisma.player.findMany({
    select: { id: true, name: true },
  });
  const lowerNameToPlayer = new Map(
    existingPlayers.map((player): [string, ImportPlayer] => [player.name.toLowerCase(), player])
  );

  for (const { target, team } of fetched) {
    const summary = await importSeason(target, team, activeSeasonIdsByCategory, lowerNameToPlayer);
    console.log(
      `[${target.category} S${target.seasonNumber}] Done: ${summary.mogis} mogis, ${summary.adjustments} adjustments, ${summary.players} players, ${summary.skippedTables} skipped tables.`
    );
  }

  await prisma.$disconnect();
  console.log("All Hlorenzi seasons imported.");
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
