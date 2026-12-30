import "server-only";

import { prisma } from "@/lib/prisma";
import { generateHlorenziTableImage } from "@/lib/hlorenzi";
import { calculateMogiPlayerMmrChanges } from "@/lib/mmr";
import { getSeasonMmrFormulaSettings } from "@/lib/mmr-formula-settings";
import {
  DEFAULT_RACE_COUNT,
  MOGI_FORMAT_LABELS,
  MOGI_FORMAT_SHAPE,
  getFormatForShape,
} from "@/lib/mogi-format";
import { clampMmr, DEFAULT_MINIMUM_MMR } from "@/lib/mmr-limits";
import { placementMmrForScore } from "@/lib/placement-mmr";
import { parseMogiPasteText, type ParsedPlayer, type ParsedTeam } from "@/lib/mogi-paste-parser";
import { competitionRanks } from "@/lib/ranking";
import { getCurrentSeasonMmrStateByPlayerId } from "@/lib/recalculate-season-mmr";
import { normalizeSeasonCategory } from "@/lib/season-categories";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import { mogiTableTitle, normalizeMogiTier } from "@/lib/mogi-tier";
import { getSeasonPlacementRules } from "@/lib/season-placement-rules";
import { adjustMmrChangeForSubstitution } from "@/lib/substitution-mmr";
import type { MogiFormat } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

type SubmittedPlayer = {
  playerId: string;
  raceScores: number[];
  substitution?: {
    playerId: string;
    subInRace: number;
    raceScores: number[];
  };
};

type SubmittedTeam = {
  tag?: string;
  players: SubmittedPlayer[];
};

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

type TrustedMogiPenalty = {
  name: string;
  penalty: number;
};

export type TrustedMogiCreateInput = {
  seasonId: string;
  sourceText: string;
  submittedByDiscordId?: string;
  playedAt?: Date;
  raceCount?: number;
  roomNumber?: number | null;
  tableImage?: Uint8Array<ArrayBufferLike> | null;
  tier?: string | null;
  notes?: string | null;
  penalties?: TrustedMogiPenalty[];
  /**
   * For an event published by the site itself: the only players it may contain. Its table image
   * is made when someone first opens it.
   */
  automaticFor?: Set<string>;
};

export type TrustedMogiCreateResult =
  | { error: string }
  | { success: true; format: MogiFormat; mogiId: string; tableImage: Uint8Array<ArrayBuffer> | null };

function normalizeParsedTeamsForApp(
  teams: ParsedTeam[]
): { format: MogiFormat; teams: ParsedTeam[] } | { error: string } {
  const teamCount = teams.length;
  const teamSize = teams[0]?.players.length ?? 0;
  const directFormat = getFormatForShape(teamCount, teamSize);
  if (directFormat) return { format: directFormat, teams };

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

function normalizeImageBytes(image: Uint8Array<ArrayBufferLike>): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(image.byteLength);
  result.set(image);
  return result;
}

function namesForParsedPlayer(player: ParsedPlayer): string[] {
  return [player.name, ...(player.substitution ? [player.substitution.name] : [])];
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
    byLowerName.set(created.name.toLowerCase(), created);
    resolved.set(created.name.toLowerCase(), created);
  }

  return resolved;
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
      subPenalty: 0,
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
      subPenalty: 0,
      didNotFinish: false,
    };

    return [starter, sub];
  });
}

function normalizePenaltyAmount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.abs(Math.trunc(value)), 100000);
}

function penaltySummary(penalties: TrustedMogiPenalty[]): string | null {
  const lines = penalties
    .map((penalty) => {
      const name = penalty.name.trim();
      const amount = normalizePenaltyAmount(penalty.penalty);
      return name && amount > 0 ? `${name} -${amount}` : null;
    })
    .filter(Boolean);

  return lines.length ? `Penalties:\n${lines.join("\n")}` : null;
}

export function parseSubmittedMogiText(
  sourceText: string
): { format: MogiFormat; teams: ParsedTeam[] } | { error: string } {
  const parsedText = parseMogiPasteText(sourceText);
  if (!parsedText.ok) return { error: parsedText.error };
  return normalizeParsedTeamsForApp(parsedText.teams);
}

export async function createTrustedMogiFromPaste(
  input: TrustedMogiCreateInput
): Promise<TrustedMogiCreateResult> {
  const sourceText = input.sourceText.trim();
  if (!sourceText) return { error: "Paste text is required." };

  const raceCount = input.raceCount ?? DEFAULT_RACE_COUNT;
  if (!Number.isInteger(raceCount) || raceCount < 1 || raceCount > 99) {
    return { error: "Race count must be between 1 and 99." };
  }

  const parsed = parseSubmittedMogiText(sourceText);
  if ("error" in parsed) return parsed;

  const season = await prisma.season.findUnique({
    where: { id: input.seasonId },
    select: {
      category: true,
      id: true,
      startingMmr: true,
      usesExplicitPlayerBase: true,
    },
  });
  if (!season) return { error: "Season not found." };
  const category = normalizeSeasonCategory(season.category);
  const rankTiers = await getSeasonRankTiers(input.seasonId);

  const allNames = parsed.teams.flatMap((team) =>
    team.players.flatMap((player) => namesForParsedPlayer(player))
  );
  const playedAt = input.playedAt ?? new Date();
  let tableImage: Uint8Array<ArrayBuffer> | null = null;
  if (input.tableImage) {
    tableImage = normalizeImageBytes(input.tableImage);
  } else if (!input.automaticFor) {
    try {
      tableImage = await generateHlorenziTableImage(
        sourceText,
        playedAt,
        input.raceCount ?? DEFAULT_RACE_COUNT,
        mogiTableTitle(input.tier, MOGI_FORMAT_LABELS[parsed.format])
      );
    } catch (error) {
      console.error("Discord Hlorenzi table generation failed", error);
      return {
        error:
          error instanceof Error
            ? `Couldn't generate the Hlorenzi table: ${error.message}`
            : "Couldn't generate the Hlorenzi table.",
      };
    }
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const playersByLowerName = await resolvePlayersByName(tx, allNames, season.startingMmr);
        const penaltyByPlayerId = new Map<string, number>();
        for (const penalty of input.penalties ?? []) {
          const name = penalty.name.trim();
          const amount = normalizePenaltyAmount(penalty.penalty);
          if (!name || amount <= 0) continue;

          const resolvedPlayer = playersByLowerName.get(name.toLowerCase());
          if (!resolvedPlayer) {
            throw new Error(`Penalty player "${name}" was not found in this submitted table.`);
          }

          penaltyByPlayerId.set(
            resolvedPlayer.id,
            (penaltyByPlayerId.get(resolvedPlayer.id) ?? 0) + amount
          );
        }

        const teams: SubmittedTeam[] = parsed.teams.map((team) => ({
          tag: team.tag,
          players: team.players.map((player) => {
            const resolvedPlayer = playersByLowerName.get(player.name.toLowerCase());
            if (!resolvedPlayer) throw new Error(`Could not resolve player "${player.name}".`);
            const resolvedSub = player.substitution
              ? playersByLowerName.get(player.substitution.name.toLowerCase())
              : null;
            if (player.substitution && !resolvedSub) {
              throw new Error(`Could not resolve player "${player.substitution.name}".`);
            }

            return {
              playerId: resolvedPlayer.id,
              raceScores: player.scores,
              substitution:
                player.substitution && resolvedSub
                  ? {
                      playerId: resolvedSub.id,
                      subInRace: player.substitution.subInRace,
                      raceScores: player.substitution.scores,
                    }
                  : undefined,
            };
          }),
        }));

        const participantsByTeam = teams.map(participantsForSubmittedTeam);
        for (const team of participantsByTeam) {
          for (const participant of team) {
            participant.subPenalty = penaltyByPlayerId.get(participant.playerId) ?? participant.subPenalty;
          }
        }
        const allPlayerIds = participantsByTeam.flatMap((team) =>
          team.map((participant) => participant.playerId)
        );
        // Also undoes any player created above for a name that wasn't recognized
        if (input.automaticFor && !allPlayerIds.every((id) => input.automaticFor!.has(id))) {
          throw new Error("An automatic event can only contain known CPUs.");
        }
        if (new Set(allPlayerIds).size !== allPlayerIds.length) {
          throw new Error("The same player can't appear more than once in a mogi.");
        }

        const [players, minimumMmrRows, formula] = await Promise.all([
          tx.player.findMany({ where: { id: { in: allPlayerIds } } }),
          tx.$queryRaw<{ minimumMmr: number }[]>`
            SELECT "minimumMmr" AS "minimumMmr"
            FROM "Season"
            WHERE "id" = ${input.seasonId}
            LIMIT 1
          `,
          getSeasonMmrFormulaSettings(tx, input.seasonId),
        ]);
        if (players.length !== allPlayerIds.length) {
          throw new Error("One or more selected players could not be found.");
        }

        const seasonStateByPlayerId = await getCurrentSeasonMmrStateByPlayerId(
          tx,
          input.seasonId,
          allPlayerIds,
          season.startingMmr
        );
        const [placementRules, existingPlacements, priorMogiPlayers, priorAdjustments] = await Promise.all([
          getSeasonPlacementRules(tx, input.seasonId, category),
          tx.playerSeasonPlacement.findMany({
            where: { seasonId: input.seasonId, playerId: { in: allPlayerIds } },
            select: { playerId: true, mmr: true },
          }),
          tx.mogiPlayer.findMany({
            where: {
              playerId: { in: allPlayerIds },
              mogiTeam: { mogi: { seasonId: input.seasonId } },
            },
            select: { playerId: true },
            distinct: ["playerId"],
          }),
          tx.mmrAdjustment.findMany({
            where: { seasonId: input.seasonId, playerId: { in: allPlayerIds } },
            select: { playerId: true },
            distinct: ["playerId"],
          }),
        ]);
        const placementMmrByPlayerId = new Map(
          existingPlacements.map((placement): [string, number] => [
            placement.playerId,
            placement.mmr,
          ])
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
                raceCount,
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
        const minimumMmr = Number(minimumMmrRows[0]?.minimumMmr ?? DEFAULT_MINIMUM_MMR);

        const teamScores = participantsByTeam.map((team) =>
          team.reduce((sum, participant) => sum + scoreTotal(participant.raceScores), 0)
        );
        const teamRanks = competitionRanks(teamScores);
        const teamsForMmr = teams.map((team, i) => ({
          avgMmr:
            team.players.reduce((sum, player) => sum + mmrByPlayerId.get(player.playerId)!, 0) /
            team.players.length,
          playerMmrs: team.players.map((player) => mmrByPlayerId.get(player.playerId)!),
          score: teamScores[i],
        }));
        const playerChangesByTeam = calculateMogiPlayerMmrChanges(
          teamsForMmr,
          raceCount,
          formula
        );

        for (const [playerId, mmr] of autoPlacementMmrByPlayerId) {
          await tx.playerSeasonPlacement.upsert({
            where: { seasonId_playerId: { seasonId: input.seasonId, playerId } },
            create: {
              seasonId: input.seasonId,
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
            seasonId: input.seasonId,
            format: parsed.format,
            playedAt,
            raceCount,
            roomNumber: input.roomNumber ?? null,
            tier: normalizeMogiTier(input.tier),
            notes:
              [
                input.notes?.trim(),
                penaltySummary(input.penalties ?? []),
                input.submittedByDiscordId
                  ? `Submitted from Discord by ${input.submittedByDiscordId}`
                  : null,
              ]
                .filter(Boolean)
                .join("\n") || null,
            sourceText,
            tableImage,
            isAutomatic: Boolean(input.automaticFor),
          },
        });

        for (let teamIndex = 0; teamIndex < teams.length; teamIndex++) {
          const team = teams[teamIndex];
          const participants = participantsByTeam[teamIndex];
          const teamParticipantsForRules = participants.map((participant) => ({
            ...participant,
            score: scoreTotal(participant.raceScores),
          }));
          const mogiTeam = await tx.mogiTeam.create({
            data: {
              mogiId: mogi.id,
              tag: team.tag || null,
              score: teamScores[teamIndex],
              rank: teamRanks[teamIndex].rank,
              isTied: teamRanks[teamIndex].isTied,
            },
          });

          for (const participant of participants) {
            const rawChange = playerChangesByTeam[teamIndex]?.[participant.slotIndex] ?? 0;
            const score = scoreTotal(participant.raceScores);
            const change = adjustMmrChangeForSubstitution(
              rawChange,
              { ...participant, score },
              raceCount,
              teamParticipantsForRules,
              { applyReducedLoss: parsed.format !== "TEAMS_6" }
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

        return { success: true, format: parsed.format, mogiId: mogi.id, tableImage };
      },
      { timeout: 120000 }
    );
  } catch (error) {
    console.error("Trusted mogi creation failed", error);
    return { error: error instanceof Error ? error.message : "Could not create this mogi." };
  }
}
