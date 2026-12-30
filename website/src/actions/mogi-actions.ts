"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { hasCurrentAdminAccount } from "@/lib/current-admin";
import { buildHlorenziText, generateHlorenziTableImage } from "@/lib/hlorenzi";
import { scoreSeparatorOf } from "@/lib/table-style";
import { calculateMogiPlayerMmrChanges } from "@/lib/mmr";
import { getSeasonMmrFormulaSettings } from "@/lib/mmr-formula-settings";
import { clampMmr, DEFAULT_MINIMUM_MMR } from "@/lib/mmr-limits";
import { placementMmrForScore } from "@/lib/placement-mmr";
import { parseMogiPasteText, type ParsedPlayer, type ParsedTeam } from "@/lib/mogi-paste-parser";
import { competitionRanks } from "@/lib/ranking";
import {
  getCurrentSeasonMmrStateByPlayerId,
  getSeasonBaseMmrByPlayerId,
  recalculateSeasonMmr,
} from "@/lib/recalculate-season-mmr";
import { adjustMmrChangeForSubstitution } from "@/lib/substitution-mmr";
import { normalizeSeasonCategory } from "@/lib/season-categories";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import { getSeasonPlacementRules } from "@/lib/season-placement-rules";
import { MOGI_FORMAT_LABELS, MOGI_FORMAT_SHAPE, getFormatForShape } from "@/lib/mogi-format";
import { mogiTableTitle, normalizeMogiTier } from "@/lib/mogi-tier";
import {
  createMogiInputSchema,
  updateMogiInputSchema,
  type CreateMogiInput,
  type UpdateMogiInput,
} from "@/lib/validation";
import type { MogiFormat } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export type CreateMogiResult = { error: string } | { success: true; mogiId: string };
export type UpdateMogiResult = { error: string } | { success: true; mogiId: string };
export type BulkHlorenziGenerateResult =
  | { error: string }
  | {
      done: boolean;
      failed: number;
      generated: number;
      nextCursor?: string;
      processed: number;
      errors: { id: string; message: string }[];
    };

type SubmittedTeam = CreateMogiInput["teams"][number];

type MogiParticipantForCreate = {
  playerId: string;
  raceScores: number[];
  slotIndex: number;
  isSubstitute: boolean;
  subInRace: number | null;
  subOutRace: number | null;
  subPenalty: number;
  didNotFinish: boolean;
};

type MogiForHlorenziGeneration = NonNullable<
  Awaited<ReturnType<typeof getMogiForHlorenziGeneration>>
>;

async function hasAdminSession(): Promise<boolean> {
  return hasCurrentAdminAccount();
}

async function resolvePlayersByName(
  tx: Prisma.TransactionClient,
  names: string[],
  defaultMmr: number
): Promise<Map<string, { id: string; name: string }>> {
  const existingPlayers = await tx.player.findMany();
  const byLowerName = new Map(existingPlayers.map((player) => [player.name.toLowerCase(), player]));
  const resolved = new Map<string, { id: string; name: string }>();

  for (const rawName of names) {
    const name = rawName.trim();
    const lowerName = name.toLowerCase();
    const existing = byLowerName.get(lowerName);
    if (existing) {
      resolved.set(lowerName, { id: existing.id, name: existing.name });
      continue;
    }

    const created = await tx.player.create({
      data: { name, mmr: defaultMmr, peakMmr: defaultMmr },
    });
    byLowerName.set(lowerName, created);
    resolved.set(lowerName, { id: created.id, name: created.name });
  }

  return resolved;
}

function normalizeParsedTeamsForApp(
  teams: ParsedTeam[]
): { format: MogiFormat; teams: ParsedTeam[] } | { error: string } {
  const teamCount = teams.length;
  const teamSize = teams[0]?.players.length ?? 0;
  const directFormat = getFormatForShape(teamCount, teamSize);
  if (directFormat) return { format: directFormat, teams };

  // Hlorenzi FFA text is commonly represented as one block containing all 12 players,
  // while the app stores FFA internally as 12 one-player teams.
  if (teamCount === 1 && teamSize === MOGI_FORMAT_SHAPE.FFA.teamCount) {
    return {
      format: "FFA",
      teams: teams[0].players.map((player) => ({ tag: "", players: [player] })),
    };
  }

  return { error: `Parsed ${teamCount} teams of ${teamSize} - no format matches that shape.` };
}

function scoreTotal(scores: number[]): number {
  return scores.reduce((sum, score) => sum + score, 0);
}

function namesForParsedPlayer(player: ParsedPlayer): string[] {
  return [player.name, ...(player.substitution ? [player.substitution.name] : [])];
}

function combineScoreColumns(a: number[], b: number[]): number[] {
  const length = Math.max(a.length, b.length);
  return Array.from({ length }, (_, index) => (a[index] ?? 0) + (b[index] ?? 0));
}

function tablePlayersForSubmittedTeam(
  team: SubmittedTeam,
  nameByPlayerId: Map<string, string>,
  raceCount: number
): { name: string; raceScores: number[] }[] {
  return team.players.map((player) => {
    if (!player.substitution) {
      return {
        name: nameByPlayerId.get(player.playerId)!,
        raceScores: player.raceScores,
      };
    }

    const starterRaces = Math.max(0, player.substitution.subInRace - 1);
    const subRaces = Math.max(0, raceCount - player.substitution.subInRace + 1);
    const starterName = nameByPlayerId.get(player.playerId)!;
    const subName = nameByPlayerId.get(player.substitution.playerId)!;

    return {
      name: `${starterName}(${starterRaces})/${subName}(${subRaces})`,
      raceScores: combineScoreColumns(player.raceScores, player.substitution.raceScores),
    };
  });
}

function participantsForSubmittedTeam(team: SubmittedTeam): MogiParticipantForCreate[] {
  return team.players.flatMap((player, slotIndex) => {
    const starter: MogiParticipantForCreate = {
      playerId: player.playerId,
      raceScores: player.raceScores,
      slotIndex,
      isSubstitute: false,
      subInRace: null,
      subOutRace: player.substitution ? player.substitution.subInRace - 1 : null,
      subPenalty: player.penalty ?? 0,
      didNotFinish: Boolean(player.substitution),
    };

    if (!player.substitution) return [starter];

    const sub: MogiParticipantForCreate = {
      playerId: player.substitution.playerId,
      raceScores: player.substitution.raceScores,
      slotIndex,
      isSubstitute: true,
      subInRace: player.substitution.subInRace,
      subOutRace: null,
      subPenalty: player.substitution.penalty ?? 0,
      didNotFinish: false,
    };

    return [starter, sub];
  });
}

async function getMogiForHlorenziGeneration(mogiId: string) {
  return prisma.mogi.findUnique({
    where: { id: mogiId },
    include: {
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
}

function tableTextForMogi(mogi: MogiForHlorenziGeneration): string {
  return (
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
    )
  );
}

export async function createMogiAction(input: CreateMogiInput): Promise<CreateMogiResult> {
  if (!(await hasAdminSession())) return { error: "Unauthorized." };

  const parsed = createMogiInputSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const data = parsed.data;
  const format = data.format as MogiFormat;
  const shape = MOGI_FORMAT_SHAPE[format];

  if (data.teams.length !== shape.teamCount) {
    return { error: `${format} requires exactly ${shape.teamCount} teams.` };
  }
  for (const team of data.teams) {
    if (team.players.length !== shape.teamSize) {
      return { error: `${format} requires exactly ${shape.teamSize} players per team.` };
    }
    for (const player of team.players) {
      if (!player.substitution) continue;
      if (player.substitution.playerId === player.playerId) {
        return { error: "A player cannot sub in for themself." };
      }
      if (player.substitution.subInRace > data.raceCount) {
        return { error: "A sub-in race cannot be after the mogi's race count." };
      }
      if (player.substitution.raceScores.length !== player.raceScores.length) {
        return {
          error: "A sub's score columns must match the starter's score columns.",
        };
      }
    }
  }

  const participantsByTeam = data.teams.map(participantsForSubmittedTeam);
  const allPlayerIds = participantsByTeam.flatMap((team) =>
    team.map((participant) => participant.playerId)
  );
  if (new Set(allPlayerIds).size !== allPlayerIds.length) {
    return { error: "The same player can't appear more than once in a mogi." };
  }

  const [season, players, minimumMmrRows, formula] = await Promise.all([
    prisma.season.findUnique({
      where: { id: data.seasonId },
      select: {
        category: true,
        id: true,
        startingMmr: true,
        usesExplicitPlayerBase: true,
      },
    }),
    prisma.player.findMany({ where: { id: { in: allPlayerIds } } }),
    prisma.$queryRaw<{ minimumMmr: number }[]>`
      SELECT "minimumMmr" AS "minimumMmr"
      FROM "Season"
      WHERE "id" = ${data.seasonId}
      LIMIT 1
    `,
    getSeasonMmrFormulaSettings(prisma, data.seasonId),
  ]);
  if (!season) {
    return { error: "Season not found." };
  }
  if (players.length !== allPlayerIds.length) {
    return { error: "One or more selected players could not be found." };
  }
  const category = normalizeSeasonCategory(season.category);
  const seasonStateByPlayerId = await getCurrentSeasonMmrStateByPlayerId(
    prisma,
    data.seasonId,
    allPlayerIds,
    season.startingMmr
  );
  const [rankTiers, placementRules, existingPlacements, priorMogiPlayers, priorAdjustments] = await Promise.all([
    getSeasonRankTiers(data.seasonId),
    getSeasonPlacementRules(prisma, data.seasonId, category),
    prisma.playerSeasonPlacement.findMany({
      where: { seasonId: data.seasonId, playerId: { in: allPlayerIds } },
      select: { playerId: true, mmr: true },
    }),
    prisma.mogiPlayer.findMany({
      where: { playerId: { in: allPlayerIds }, mogiTeam: { mogi: { seasonId: data.seasonId } } },
      select: { playerId: true },
      distinct: ["playerId"],
    }),
    prisma.mmrAdjustment.findMany({
      where: { seasonId: data.seasonId, playerId: { in: allPlayerIds } },
      select: { playerId: true },
      distinct: ["playerId"],
    }),
  ]);
  const placementMmrByPlayerId = new Map(
    existingPlacements.map((placement): [string, number] => [placement.playerId, placement.mmr])
  );
  const playerIdsWithPriorResults = new Set([
    ...priorMogiPlayers.map((player) => player.playerId),
    ...priorAdjustments.map((adjustment) => adjustment.playerId),
  ]);
  const autoPlacementMmrByPlayerId = new Map<string, number>();
  for (const team of participantsByTeam) {
    for (const participant of team) {
      const existingPlacementMmr = placementMmrByPlayerId.get(participant.playerId);
      const shouldAutoPlace =
        !playerIdsWithPriorResults.has(participant.playerId) &&
        existingPlacementMmr == null;
      if (!shouldAutoPlace) continue;
      autoPlacementMmrByPlayerId.set(
        participant.playerId,
        placementMmrForScore({
          category,
          fallbackMmr: season.startingMmr,
          participant: {
            isSubstitute: participant.isSubstitute,
            score: scoreTotal(participant.raceScores),
            subInRace: participant.subInRace,
            subOutRace: participant.subOutRace,
          },
          raceCount: data.raceCount,
          rankTiers,
          placementRules,
        })
      );
    }
  }
  const mmrByPlayerId = new Map(
    players.map((p) => [
      p.id,
      autoPlacementMmrByPlayerId.get(p.id) ??
        seasonStateByPlayerId.get(p.id)?.mmr ??
        season.startingMmr,
    ])
  );
  const peakMmrByPlayerId = new Map(
    players.map((p) => [
      p.id,
      autoPlacementMmrByPlayerId.get(p.id) ??
        seasonStateByPlayerId.get(p.id)?.peakMmr ??
        season.startingMmr,
    ])
  );
  const nameByPlayerId = new Map(players.map((p) => [p.id, p.name]));
  const minimumMmr = Number(minimumMmrRows[0]?.minimumMmr ?? DEFAULT_MINIMUM_MMR);

  const tableText = buildHlorenziText(
    format,
    data.teams.map((team) => ({
      tag: team.tag,
      players: tablePlayersForSubmittedTeam(team, nameByPlayerId, data.raceCount),
    })),
    scoreSeparatorOf(data.sourceText)
  );

  let tableImage: Uint8Array<ArrayBuffer>;
  try {
    tableImage = await generateHlorenziTableImage(
      tableText,
      new Date(data.playedAt),
      data.raceCount,
      mogiTableTitle(data.tier, MOGI_FORMAT_LABELS[format])
    );
  } catch (error) {
    console.error("Hlorenzi table generation failed", error);
    return {
      error:
        error instanceof Error
          ? `Couldn't generate the Hlorenzi table: ${error.message}`
          : "Couldn't generate the Hlorenzi table.",
    };
  }

  // Each team's total score is the sum of its players' race scores.
  const teamScores = participantsByTeam.map((team) =>
    team.reduce((sum, participant) => sum + scoreTotal(participant.raceScores), 0)
  );

  // Rank teams by score (competition ranking - ties share a rank, e.g. 1, 2, 2, 4).
  const teamRanks = competitionRanks(teamScores);

  // Unified MMR path for every format - FFA is just 12 teams of 1, no branch needed.
  const teamsForMmr = data.teams.map((team, i) => ({
    avgMmr:
      team.players.reduce((sum, player) => sum + mmrByPlayerId.get(player.playerId)!, 0) /
      team.players.length,
    playerMmrs: team.players.map((player) => mmrByPlayerId.get(player.playerId)!),
    score: teamScores[i],
  }));
  const playerChangesByTeam = calculateMogiPlayerMmrChanges(teamsForMmr, data.raceCount, formula);

  const mogiId = await prisma.$transaction(async (tx) => {
    for (const [playerId, mmr] of autoPlacementMmrByPlayerId) {
      await tx.playerSeasonPlacement.upsert({
        where: { seasonId_playerId: { seasonId: data.seasonId, playerId } },
        create: {
          seasonId: data.seasonId,
          playerId,
          mmr,
          source: "AUTO",
        },
        update: {
          mmr,
          source: "AUTO",
        },
      });
    }

    const mogi = await tx.mogi.create({
      data: {
        seasonId: data.seasonId,
        format,
        playedAt: new Date(data.playedAt),
        raceCount: data.raceCount,
        roomNumber: data.roomNumber,
        tier: normalizeMogiTier(data.tier),
        notes: data.notes || null,
        sourceText: tableText,
        tableImage,
      },
    });

    for (let i = 0; i < data.teams.length; i++) {
      const team = data.teams[i];
      const participants = participantsByTeam[i];
      const teamParticipantsForRules = participants.map((teamParticipant) => ({
        ...teamParticipant,
        score: scoreTotal(teamParticipant.raceScores),
      }));
      const mogiTeam = await tx.mogiTeam.create({
        data: {
          mogiId: mogi.id,
          tag: team.tag || null,
          score: teamScores[i],
          rank: teamRanks[i].rank,
          isTied: teamRanks[i].isTied,
        },
      });
      for (const participant of participants) {
        const rawChange = playerChangesByTeam[i]?.[participant.slotIndex] ?? 0;
        const score = scoreTotal(participant.raceScores);
        const change = adjustMmrChangeForSubstitution(
          rawChange,
          { ...participant, score },
          data.raceCount,
          teamParticipantsForRules,
          { applyReducedLoss: format !== "TEAMS_6" }
        );
        const mmrBefore = mmrByPlayerId.get(participant.playerId)!;
        const mmrAfter = clampMmr(mmrBefore + change, minimumMmr);
        const mmrChange = mmrAfter - mmrBefore;
        await tx.mogiPlayer.create({
          data: {
            mogiTeamId: mogiTeam.id,
            playerId: participant.playerId,
            raceScores: participant.raceScores.join("|"),
            score,
            mmrBefore,
            mmrAfter,
            mmrChange,
            slotIndex: participant.slotIndex,
            isSubstitute: participant.isSubstitute,
            subInRace: participant.subInRace,
            subOutRace: participant.subOutRace,
            subPenalty: participant.subPenalty,
            didNotFinish: participant.didNotFinish,
          },
        });
        await tx.player.update({
          where: { id: participant.playerId },
          data: {
            mmr: mmrAfter,
            peakMmr: Math.max(mmrAfter, peakMmrByPlayerId.get(participant.playerId)!),
          },
        });
      }
    }

    return mogi.id;
  });

  revalidatePath("/leaderboard");
  revalidatePath("/admin/mogis");
  revalidatePath(`/mogis/${mogiId}`);

  return { success: true, mogiId };
}

export async function updateMogiAction(input: UpdateMogiInput): Promise<UpdateMogiResult> {
  if (!(await hasAdminSession())) return { error: "Unauthorized." };

  const parsed = updateMogiInputSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const data = parsed.data;
  const playedAt = new Date(data.playedAt);

  const existingMogi = await prisma.mogi.findUnique({
    where: { id: data.mogiId },
    include: { season: true },
  });
  if (!existingMogi) return { error: "Mogi not found." };

  const parsedText = parseMogiPasteText(data.sourceText);
  if (!parsedText.ok) return { error: parsedText.error };

  const normalized = normalizeParsedTeamsForApp(parsedText.teams);
  if ("error" in normalized) return { error: normalized.error };
  const { format } = normalized;

  let tableImage: Uint8Array<ArrayBuffer>;
  try {
    tableImage = await generateHlorenziTableImage(
      data.sourceText,
      playedAt,
      data.raceCount,
      mogiTableTitle(data.tier, MOGI_FORMAT_LABELS[format])
    );
  } catch (error) {
    console.error("Hlorenzi table generation failed while editing mogi", error);
    return {
      error:
        error instanceof Error
          ? `Couldn't generate the Hlorenzi table: ${error.message}`
          : "Couldn't generate the Hlorenzi table.",
    };
  }

  const allNames = normalized.teams.flatMap((team) =>
    team.players.flatMap((player) => namesForParsedPlayer(player))
  );
  const penaltyByLowerName = new Map(
    (data.penalties ?? []).map((penalty) => [penalty.name.toLowerCase(), penalty.penalty])
  );

  try {
    await prisma.$transaction(async (tx) => {
      const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, existingMogi.seasonId);
      const playersByLowerName = await resolvePlayersByName(
        tx,
        allNames,
        existingMogi.season.startingMmr
      );

      const teams: SubmittedTeam[] = normalized.teams.map((team) => ({
        tag: team.tag,
        players: team.players.map((player) => {
          const resolvedPlayer = playersByLowerName.get(player.name.toLowerCase());
          if (!resolvedPlayer) {
            throw new Error(`Could not resolve player "${player.name}".`);
          }
          const resolvedSub = player.substitution
            ? playersByLowerName.get(player.substitution.name.toLowerCase())
            : null;
          if (player.substitution && !resolvedSub) {
            throw new Error(`Could not resolve player "${player.substitution.name}".`);
          }
          return {
            playerId: resolvedPlayer.id,
            penalty: penaltyByLowerName.get(resolvedPlayer.name.toLowerCase()) ?? 0,
            raceScores: player.scores,
            substitution:
              player.substitution && resolvedSub
                ? {
                    playerId: resolvedSub.id,
                    subInRace: player.substitution.subInRace,
                    penalty: penaltyByLowerName.get(resolvedSub.name.toLowerCase()) ?? 0,
                    raceScores: player.substitution.scores,
                  }
                : undefined,
          };
        }),
      }));

      for (const team of teams) {
        for (const player of team.players) {
          if (!player.substitution) continue;
          if (player.substitution.playerId === player.playerId) {
            throw new Error("A player cannot sub in for themself.");
          }
          if (player.substitution.subInRace > data.raceCount) {
            throw new Error("A sub-in race cannot be after the mogi's race count.");
          }
          if (player.substitution.raceScores.length !== player.raceScores.length) {
            throw new Error("A sub's score columns must match the starter's score columns.");
          }
        }
      }

      const participantsByTeam = teams.map(participantsForSubmittedTeam);
      const allPlayerIds = participantsByTeam.flatMap((team) =>
        team.map((player) => player.playerId)
      );
      if (new Set(allPlayerIds).size !== allPlayerIds.length) {
        throw new Error("The same player can't appear more than once in a mogi.");
      }

      const teamScores = participantsByTeam.map((team) =>
        team.reduce((sum, participant) => sum + scoreTotal(participant.raceScores), 0)
      );
      const teamRanks = competitionRanks(teamScores);

      await tx.mogiPlayer.deleteMany({ where: { mogiTeam: { mogiId: existingMogi.id } } });
      await tx.mogiTeam.deleteMany({ where: { mogiId: existingMogi.id } });
      await tx.mogi.update({
        where: { id: existingMogi.id },
        data: {
          format,
          playedAt,
          raceCount: data.raceCount,
          roomNumber: data.roomNumber ?? null,
          tier: normalizeMogiTier(data.tier),
          notes: data.notes || null,
          sourceText: data.sourceText,
          tableImage,
        },
      });

      for (let teamIndex = 0; teamIndex < teams.length; teamIndex++) {
        const team = teams[teamIndex];
        const mogiTeam = await tx.mogiTeam.create({
          data: {
            mogiId: existingMogi.id,
            tag: team.tag || null,
            score: teamScores[teamIndex],
            rank: teamRanks[teamIndex].rank,
            isTied: teamRanks[teamIndex].isTied,
          },
        });

        const participants = participantsByTeam[teamIndex];
        for (const participant of participants) {
          await tx.mogiPlayer.create({
            data: {
              mogiTeamId: mogiTeam.id,
              playerId: participant.playerId,
              raceScores: participant.raceScores.join("|"),
              score: scoreTotal(participant.raceScores),
              mmrBefore: 0,
              mmrAfter: 0,
              mmrChange: 0,
              slotIndex: participant.slotIndex,
              isSubstitute: participant.isSubstitute,
              subInRace: participant.subInRace,
              subOutRace: participant.subOutRace,
              subPenalty: participant.subPenalty,
              didNotFinish: participant.didNotFinish,
            },
          });
        }
      }

      await recalculateSeasonMmr(tx, existingMogi.seasonId, baseMmrByPlayerId);
    });
  } catch (error) {
    console.error("Mogi update failed", error);
    return {
      error: error instanceof Error ? error.message : "Could not update this mogi.",
    };
  }

  revalidatePath("/leaderboard");
  revalidatePath("/admin/mogis");
  revalidatePath("/admin/players");
  revalidatePath(`/mogis/${existingMogi.id}`);
  revalidatePath(`/seasons/${existingMogi.seasonId}`);

  return { success: true, mogiId: existingMogi.id };
}

export async function deleteMogiAction(mogiId: string): Promise<{ error?: string }> {
  if (!(await hasAdminSession())) return { error: "Unauthorized." };

  let seasonId: string;
  let remainingMogiIds: string[];
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const mogi = await tx.mogi.findUnique({
          where: { id: mogiId },
          select: { id: true, seasonId: true },
        });
        if (!mogi) throw new Error("Mogi not found.");

        // Capture each player's starting point before deleting. This matters when
        // the deleted mogi was a player's first event; their later history should
        // replay from the deleted mogi's mmrBefore, not from the next event's stale
        // mmrBefore.
        const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, mogi.seasonId);
        await tx.mogi.delete({ where: { id: mogi.id } });
        await recalculateSeasonMmr(tx, mogi.seasonId, baseMmrByPlayerId);

        const remainingMogis = await tx.mogi.findMany({
          where: { seasonId: mogi.seasonId },
          select: { id: true },
        });

        return {
          seasonId: mogi.seasonId,
          remainingMogiIds: remainingMogis.map((remainingMogi) => remainingMogi.id),
        };
      },
      { timeout: 120000 }
    );
    seasonId = result.seasonId;
    remainingMogiIds = result.remainingMogiIds;
  } catch (error) {
    console.error("Mogi delete failed", error);
    return { error: error instanceof Error ? error.message : "Could not delete this mogi." };
  }

  revalidatePath("/leaderboard");
  revalidatePath("/admin/mogis");
  revalidatePath("/admin/players");
  revalidatePath("/records");
  revalidatePath("/seasons");
  revalidatePath(`/seasons/${seasonId}`);
  revalidatePath(`/mogis/${mogiId}`);
  for (const remainingMogiId of remainingMogiIds) {
    revalidatePath(`/mogis/${remainingMogiId}`);
  }
  return {};
}

export async function regenerateHlorenziTableAction(
  mogiId: string
): Promise<{ error?: string }> {
  if (!(await hasAdminSession())) return { error: "Unauthorized." };

  const mogi = await getMogiForHlorenziGeneration(mogiId);
  if (!mogi) return { error: "Mogi not found." };

  try {
    const tableImage = await generateHlorenziTableImage(
      tableTextForMogi(mogi),
      mogi.playedAt,
      mogi.raceCount,
      mogiTableTitle(mogi.tier, MOGI_FORMAT_LABELS[mogi.format])
    );
    await prisma.mogi.update({ where: { id: mogiId }, data: { tableImage } });
  } catch (error) {
    console.error("Hlorenzi table regeneration failed", error);
    return {
      error:
        error instanceof Error
          ? `Couldn't generate the Hlorenzi table: ${error.message}`
          : "Couldn't generate the Hlorenzi table.",
    };
  }

  revalidatePath(`/mogis/${mogiId}`);
  revalidatePath("/admin/mogis");
  return {};
}

export async function regenerateHlorenziTablesBatchAction(input: {
  batchSize?: number;
  cursor?: string;
  overwrite?: boolean;
}): Promise<BulkHlorenziGenerateResult> {
  if (!(await hasAdminSession())) return { error: "Unauthorized." };

  const batchSize = Math.max(1, Math.min(Number(input.batchSize) || 5, 10));
  const where: Prisma.MogiWhereInput = {
    isAutomatic: false,
    ...(input.cursor ? { id: { gt: input.cursor } } : {}),
    ...(input.overwrite ? {} : { tableImage: null }),
  };
  const mogis = await prisma.mogi.findMany({
    where,
    orderBy: { id: "asc" },
    take: batchSize,
    include: {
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

  let generated = 0;
  const errors: { id: string; message: string }[] = [];

  for (const mogi of mogis) {
    try {
      const tableImage = await generateHlorenziTableImage(
        tableTextForMogi(mogi),
        mogi.playedAt,
        mogi.raceCount,
        mogiTableTitle(mogi.tier, MOGI_FORMAT_LABELS[mogi.format])
      );
      await prisma.mogi.update({ where: { id: mogi.id }, data: { tableImage } });
      generated += 1;
      revalidatePath(`/mogis/${mogi.id}`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Couldn't generate the Hlorenzi table.";
      console.error(`Bulk Hlorenzi generation failed for ${mogi.id}`, error);
      errors.push({ id: mogi.id, message });
    }
  }

  const nextCursor = mogis.at(-1)?.id;
  const done = mogis.length < batchSize;
  revalidatePath("/admin/mogis");

  return {
    done,
    failed: errors.length,
    generated,
    nextCursor: done ? undefined : nextCursor,
    processed: mogis.length,
    errors,
  };
}
