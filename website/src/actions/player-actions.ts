"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hasCurrentAdminAccount } from "@/lib/current-admin";
import { playerProfilePath } from "@/lib/player-urls";
import {
  getCurrentSeasonMmrStateByPlayerId,
  getSeasonBaseMmrByPlayerId,
  recalculateSeasonMmr,
} from "@/lib/recalculate-season-mmr";
import { normalizeSeasonCategory, seasonCategoryQueryValue } from "@/lib/season-categories";
import {
  mmrAdjustmentFormSchema,
  playerFormSchema,
  playerRenameFormSchema,
} from "@/lib/validation";

export type PlayerFormState = { error?: string } | undefined;
export type MmrAdjustmentFormState = { error?: string; success?: string } | undefined;
export type MmrAdjustmentManageFormState = { error?: string; success?: string } | undefined;
export type PlayerRenameFormState = { error?: string; success?: string } | undefined;
export type PlayerSeasonDeleteFormState = { error?: string; success?: string } | undefined;
export type NeverPlayedPlayersDeleteFormState =
  | { error?: string; success?: string }
  | undefined;

function adjustmentIdFromFormData(formData: FormData): string {
  return String(formData.get("adjustmentId") ?? "").trim();
}

async function revalidatePlayerMmrChanges(player: { id: string; name: string }, seasonId: string) {
  const mogis = await prisma.mogi.findMany({
    where: { seasonId },
    select: { id: true },
  });

  revalidatePath("/admin/players");
  revalidatePath(`/admin/players/${player.id}/edit`);
  revalidatePath("/leaderboard");
  revalidatePath("/stats");
  revalidatePath(`/players/${player.id}`);
  revalidatePath(playerProfilePath(player));
  revalidatePath(`/seasons/${seasonId}`);
  for (const mogi of mogis) {
    revalidatePath(`/mogis/${mogi.id}`);
  }
}

function formBoolean(value: FormDataEntryValue | null): boolean {
  return value === "1" || value === "true" || value === "yes";
}

function earlierDate(a: Date | null | undefined, b: Date | null | undefined): Date | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return a <= b ? a : b;
}

async function findPlayerByNameInsensitive(name: string) {
  const players = await prisma.player.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const normalizedName = name.trim().toLowerCase();
  return (
    players.find((player) => player.name.toLowerCase() === normalizedName) ?? null
  );
}

export async function createPlayerAction(
  _prevState: PlayerFormState,
  formData: FormData
): Promise<PlayerFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const parsed = playerFormSchema.safeParse({
    name: formData.get("name"),
    discordId: formData.get("discordId"),
    countryCode: formData.get("countryCode"),
    mmr: formData.get("mmr"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const { name, discordId, countryCode, mmr } = parsed.data;

  try {
    await prisma.player.create({
      data: {
        name,
        discordId: discordId || null,
        countryCode: countryCode || null,
        mmr,
        peakMmr: mmr,
      },
    });
  } catch {
    return { error: "A player with that name or Discord ID already exists." };
  }

  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
  redirect("/admin/players");
}

export async function updatePlayerAction(
  playerId: string,
  _prevState: PlayerFormState,
  formData: FormData
): Promise<PlayerFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const parsed = playerFormSchema.safeParse({
    name: formData.get("name"),
    discordId: formData.get("discordId"),
    countryCode: formData.get("countryCode"),
    mmr: formData.get("mmr"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const { name, discordId, countryCode, mmr } = parsed.data;
  const category = normalizeSeasonCategory(formData.get("category"));

  const existing = await prisma.player.findUnique({ where: { id: playerId } });
  if (!existing) {
    return { error: "Player not found." };
  }

  let recalculatedSeasonId: string | null = null;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.player.update({
        where: { id: playerId },
        data: {
          name,
          discordId: discordId || null,
          countryCode: countryCode || null,
        },
      });

      const activeSeason = await tx.season.findFirst({
        where: { category, isActive: true },
        select: { id: true, startingMmr: true },
      });
      if (!activeSeason) {
        await tx.player.update({
          where: { id: playerId },
          data: { mmr, peakMmr: mmr },
        });
        return;
      }

      await tx.playerSeasonPlacement.upsert({
        where: { seasonId_playerId: { seasonId: activeSeason.id, playerId } },
        create: { seasonId: activeSeason.id, playerId, mmr, source: "MANUAL" },
        update: { mmr, source: "MANUAL" },
      });

      const [activeSeasonMogiCount, activeSeasonAdjustmentCount] = await Promise.all([
        tx.mogiPlayer.count({
          where: { playerId, mogiTeam: { mogi: { seasonId: activeSeason.id } } },
        }),
        tx.mmrAdjustment.count({ where: { playerId, seasonId: activeSeason.id } }),
      ]);
      if (activeSeasonMogiCount === 0 && activeSeasonAdjustmentCount === 0) {
        return;
      }

      const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, activeSeason.id);
      baseMmrByPlayerId.set(playerId, mmr);
      await recalculateSeasonMmr(tx, activeSeason.id, baseMmrByPlayerId);
      recalculatedSeasonId = activeSeason.id;
    });
  } catch (error) {
    console.error("Player update failed", error);
    return { error: "Could not update player. Make sure the name and Discord ID are unique." };
  }

  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
  revalidatePath("/stats");
  revalidatePath(`/players/${playerId}`);
  revalidatePath(playerProfilePath(existing));
  revalidatePath(playerProfilePath({ id: playerId, name }));
  if (recalculatedSeasonId) {
    revalidatePath(`/seasons/${recalculatedSeasonId}`);
    const mogis = await prisma.mogi.findMany({
      where: { seasonId: recalculatedSeasonId },
      select: { id: true },
    });
    for (const mogi of mogis) {
      revalidatePath(`/mogis/${mogi.id}`);
    }
  }
  redirect(`/admin/players?category=${seasonCategoryQueryValue(category)}`);
}

export async function renamePlayerAction(
  playerId: string,
  _prevState: PlayerRenameFormState,
  formData: FormData
): Promise<PlayerRenameFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const parsed = playerRenameFormSchema.safeParse({
    name: formData.get("name"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid player name." };
  }

  const { name } = parsed.data;
  const mergeConfirmed = formBoolean(formData.get("mergeConfirmed"));
  const existing = await prisma.player.findUnique({
    where: { id: playerId },
    select: {
      id: true,
      name: true,
      discordId: true,
      countryCode: true,
      mkpcSkin: true,
      isActive: true,
    },
  });
  if (!existing) return { error: "Player not found." };
  if (existing.name === name) return { success: "Name is already up to date." };

  const mergeTarget = await findPlayerByNameInsensitive(name);
  if (mergeTarget && mergeTarget.id !== existing.id) {
    if (!mergeConfirmed) {
      return {
        error: `A player named ${mergeTarget.name} already exists. Confirm the merge to move ${existing.name}'s history into ${mergeTarget.name}.`,
      };
    }

    const targetPlayer = { id: mergeTarget.id, name: mergeTarget.name };
    let affectedSeasonIds: string[] = [];
    let touchedMogiIds: string[] = [];

    try {
      await prisma.$transaction(
        async (tx) => {
          const target = await tx.player.findUnique({
            where: { id: mergeTarget.id },
            select: {
              id: true,
              name: true,
              discordId: true,
              countryCode: true,
              mkpcSkin: true,
              isActive: true,
            },
          });
          if (!target) throw new Error("Merge target not found.");

          const appearances = await tx.mogiPlayer.findMany({
            where: { playerId: { in: [existing.id, target.id] } },
            select: {
              id: true,
              playerId: true,
              mogiTeamId: true,
              mogiTeam: {
                select: {
                  mogiId: true,
                  mogi: {
                    select: {
                      id: true,
                      seasonId: true,
                      playedAt: true,
                      createdAt: true,
                    },
                  },
                },
              },
            },
          });

          const playerIdsByMogiId = new Map<string, Set<string>>();
          for (const appearance of appearances) {
            const mogiId = appearance.mogiTeam.mogiId;
            const playerIds = playerIdsByMogiId.get(mogiId) ?? new Set<string>();
            playerIds.add(appearance.playerId);
            playerIdsByMogiId.set(mogiId, playerIds);
          }
          const conflictingMogiIds = [...playerIdsByMogiId.entries()]
            .filter(([, playerIds]) => playerIds.has(existing.id) && playerIds.has(target.id))
            .map(([mogiId]) => mogiId);
          if (conflictingMogiIds.length > 0) {
            throw new Error(
              `Both players appear in ${conflictingMogiIds.length} same mogi${
                conflictingMogiIds.length === 1 ? "" : "s"
              }. Edit those mogis first, then merge.`
            );
          }

          const [adjustments, placements] = await Promise.all([
            tx.mmrAdjustment.findMany({
              where: { playerId: { in: [existing.id, target.id] } },
              select: {
                id: true,
                playerId: true,
                seasonId: true,
                adjustedAt: true,
                createdAt: true,
              },
            }),
            tx.playerSeasonPlacement.findMany({
              where: { playerId: { in: [existing.id, target.id] } },
              select: { id: true, playerId: true, seasonId: true, mmr: true, source: true },
            }),
          ]);

          const seasonIds = new Set<string>();
          const touchedMogis = new Set<string>();
          const earliestBySeasonAndPlayer = new Map<string, Date>();
          for (const appearance of appearances) {
            seasonIds.add(appearance.mogiTeam.mogi.seasonId);
            touchedMogis.add(appearance.mogiTeam.mogi.id);
            const key = `${appearance.mogiTeam.mogi.seasonId}:${appearance.playerId}`;
            const occurredAt = earlierDate(
              appearance.mogiTeam.mogi.playedAt,
              appearance.mogiTeam.mogi.createdAt
            );
            earliestBySeasonAndPlayer.set(
              key,
              earlierDate(earliestBySeasonAndPlayer.get(key), occurredAt)!
            );
          }
          for (const adjustment of adjustments) {
            seasonIds.add(adjustment.seasonId);
            const key = `${adjustment.seasonId}:${adjustment.playerId}`;
            const occurredAt = earlierDate(adjustment.adjustedAt, adjustment.createdAt);
            earliestBySeasonAndPlayer.set(
              key,
              earlierDate(earliestBySeasonAndPlayer.get(key), occurredAt)!
            );
          }
          for (const placement of placements) {
            seasonIds.add(placement.seasonId);
          }

          affectedSeasonIds = [...seasonIds];
          touchedMogiIds = [...touchedMogis];

          for (const seasonId of affectedSeasonIds) {
            const sourcePlacement = placements.find(
              (placement) => placement.seasonId === seasonId && placement.playerId === existing.id
            );
            const targetPlacement = placements.find(
              (placement) => placement.seasonId === seasonId && placement.playerId === target.id
            );
            if (!sourcePlacement) continue;

            if (!targetPlacement) {
              await tx.playerSeasonPlacement.update({
                where: { id: sourcePlacement.id },
                data: { playerId: target.id },
              });
              continue;
            }

            const sourceFirstAt = earliestBySeasonAndPlayer.get(`${seasonId}:${existing.id}`);
            const targetFirstAt = earliestBySeasonAndPlayer.get(`${seasonId}:${target.id}`);
            const sourceStartedFirst =
              sourceFirstAt != null && (targetFirstAt == null || sourceFirstAt <= targetFirstAt);

            if (sourceStartedFirst) {
              await tx.playerSeasonPlacement.update({
                where: { id: targetPlacement.id },
                data: { mmr: sourcePlacement.mmr, source: sourcePlacement.source },
              });
            }

            await tx.playerSeasonPlacement.delete({ where: { id: sourcePlacement.id } });
          }

          await tx.mogiPlayer.updateMany({
            where: { playerId: existing.id },
            data: { playerId: target.id },
          });
          await tx.mmrAdjustment.updateMany({
            where: { playerId: existing.id },
            data: { playerId: target.id },
          });

          await tx.player.update({
            where: { id: target.id },
            data: {
              countryCode: target.countryCode ?? existing.countryCode,
              mkpcSkin: target.mkpcSkin ?? existing.mkpcSkin,
              isActive: target.isActive || existing.isActive,
            },
          });

          await tx.player.delete({ where: { id: existing.id } });

          if (!target.discordId && existing.discordId) {
            await tx.player.update({
              where: { id: target.id },
              data: { discordId: existing.discordId },
            });
          }

          for (const seasonId of affectedSeasonIds) {
            const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, seasonId);
            await recalculateSeasonMmr(tx, seasonId, baseMmrByPlayerId);
          }
        },
        { timeout: 120000 }
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not merge players.";
      console.error("Player merge failed", error);
      return { error: message };
    }

    revalidatePath("/admin/players");
    revalidatePath(`/admin/players/${existing.id}/edit`);
    revalidatePath(`/admin/players/${targetPlayer.id}/edit`);
    revalidatePath("/leaderboard");
    revalidatePath("/records");
    revalidatePath("/stats");
    revalidatePath(playerProfilePath(existing));
    revalidatePath(playerProfilePath(targetPlayer));
    for (const seasonId of affectedSeasonIds) {
      revalidatePath(`/seasons/${seasonId}`);
    }
    for (const mogiId of touchedMogiIds) {
      revalidatePath(`/mogis/${mogiId}`);
    }

    return {
      success: `Merged ${existing.name} into ${targetPlayer.name}.`,
    };
  }

  try {
    await prisma.player.update({
      where: { id: playerId },
      data: { name },
    });
  } catch {
    return { error: "A player with that name already exists." };
  }

  const touchedMogis = await prisma.mogi.findMany({
    where: {
      teams: {
        some: {
          players: {
            some: { playerId },
          },
        },
      },
    },
    select: { id: true },
  });

  revalidatePath("/admin/players");
  revalidatePath(`/admin/players/${playerId}/edit`);
  revalidatePath("/leaderboard");
  revalidatePath("/records");
  revalidatePath("/stats");
  revalidatePath(playerProfilePath(existing));
  revalidatePath(playerProfilePath({ id: playerId, name }));
  for (const mogi of touchedMogis) {
    revalidatePath(`/mogis/${mogi.id}`);
  }

  return { success: `Renamed ${existing.name} to ${name}.` };
}

export async function addPlayerMmrAdjustmentAction(
  playerId: string,
  _prevState: MmrAdjustmentFormState,
  formData: FormData
): Promise<MmrAdjustmentFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const parsed = mmrAdjustmentFormSchema.safeParse({
    amount: formData.get("amount"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid adjustment." };
  }
  const category = normalizeSeasonCategory(formData.get("category"));

  const player = await prisma.player.findUnique({ where: { id: playerId } });
  if (!player) return { error: "Player not found." };

  const activeSeason = await prisma.season.findFirst({
    where: { category, isActive: true },
    select: { id: true, startingMmr: true },
  });
  if (!activeSeason) return { error: "Create or activate a season before adding adjustments." };

  const { amount, reason } = parsed.data;
  const trimmedReason = reason?.trim() ?? "";

  try {
    await prisma.$transaction(async (tx) => {
      const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, activeSeason.id);
      if (!baseMmrByPlayerId.has(playerId)) {
        baseMmrByPlayerId.set(playerId, activeSeason.startingMmr);
      }

      await tx.mmrAdjustment.create({
        data: {
          seasonId: activeSeason.id,
          playerId,
          amount,
          mmrBefore: 0,
          mmrAfter: 0,
          reason: trimmedReason || null,
        },
      });

      await recalculateSeasonMmr(tx, activeSeason.id, baseMmrByPlayerId);
    });
  } catch (error) {
    console.error("MMR adjustment failed", error);
    return { error: "Could not add the MMR adjustment." };
  }

  revalidatePath("/admin/players");
  revalidatePath(`/admin/players/${playerId}/edit`);
  revalidatePath("/leaderboard");
  revalidatePath("/stats");
  revalidatePath(`/players/${playerId}`);
  revalidatePath(playerProfilePath(player));
  revalidatePath(`/seasons/${activeSeason.id}`);
  return { success: "MMR adjustment added." };
}

export async function updatePlayerMmrAdjustmentAction(
  _prevState: MmrAdjustmentManageFormState,
  formData: FormData
): Promise<MmrAdjustmentManageFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const adjustmentId = adjustmentIdFromFormData(formData);
  if (!adjustmentId) return { error: "Adjustment not found." };

  const parsed = mmrAdjustmentFormSchema.safeParse({
    amount: formData.get("amount"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid adjustment." };
  }

  const existing = await prisma.mmrAdjustment.findUnique({
    where: { id: adjustmentId },
    include: { player: { select: { id: true, name: true } } },
  });
  if (!existing) return { error: "Adjustment not found." };

  const { amount, reason } = parsed.data;
  const trimmedReason = reason?.trim() ?? "";

  try {
    await prisma.$transaction(
      async (tx) => {
        const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, existing.seasonId);
        await tx.mmrAdjustment.update({
          where: { id: adjustmentId },
          data: {
            amount,
            reason: trimmedReason || null,
          },
        });
        await recalculateSeasonMmr(tx, existing.seasonId, baseMmrByPlayerId);
      },
      { timeout: 120000 }
    );
  } catch (error) {
    console.error("MMR adjustment update failed", error);
    return { error: "Could not update the MMR adjustment." };
  }

  await revalidatePlayerMmrChanges(existing.player, existing.seasonId);
  return { success: "Adjustment updated." };
}

export async function deletePlayerMmrAdjustmentAction(
  _prevState: MmrAdjustmentManageFormState,
  formData: FormData
): Promise<MmrAdjustmentManageFormState> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const adjustmentId = adjustmentIdFromFormData(formData);
  if (!adjustmentId) return { error: "Adjustment not found." };

  const existing = await prisma.mmrAdjustment.findUnique({
    where: { id: adjustmentId },
    include: { player: { select: { id: true, name: true } } },
  });
  if (!existing) return { error: "Adjustment not found." };

  try {
    await prisma.$transaction(
      async (tx) => {
        const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, existing.seasonId);
        await tx.mmrAdjustment.delete({ where: { id: adjustmentId } });
        await recalculateSeasonMmr(tx, existing.seasonId, baseMmrByPlayerId);
      },
      { timeout: 120000 }
    );
  } catch (error) {
    console.error("MMR adjustment delete failed", error);
    return { error: "Could not delete the MMR adjustment." };
  }

  await revalidatePlayerMmrChanges(existing.player, existing.seasonId);
  return { success: "Adjustment deleted." };
}

export async function setPlayerActiveAction(playerId: string, isActive: boolean) {
  if (!(await hasCurrentAdminAccount())) return;

  await prisma.player.update({ where: { id: playerId }, data: { isActive } });
  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
}

export async function deletePlayerFromSeasonAction(
  playerId: string,
  seasonId: string,
  previousState: PlayerSeasonDeleteFormState,
  formData: FormData
): Promise<PlayerSeasonDeleteFormState> {
  void previousState;
  void formData;

  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const trimmedPlayerId = playerId.trim();
  const trimmedSeasonId = seasonId.trim();
  if (!trimmedPlayerId || !trimmedSeasonId) {
    return { error: "Missing player or season." };
  }

  const [player, season, seasonMogiCount] = await Promise.all([
    prisma.player.findUnique({
      where: { id: trimmedPlayerId },
      select: { id: true, name: true },
    }),
    prisma.season.findUnique({
      where: { id: trimmedSeasonId },
      select: { id: true, name: true },
    }),
    prisma.mogiPlayer.count({
      where: {
        playerId: trimmedPlayerId,
        mogiTeam: { mogi: { seasonId: trimmedSeasonId } },
      },
    }),
  ]);

  if (!player) return { error: "Player not found." };
  if (!season) return { error: "Season not found." };
  if (seasonMogiCount > 0) {
    return {
      error:
        "This player already played mogis in this season, so they can't be deleted without breaking table history.",
    };
  }

  let deletedPlayer = false;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.mmrAdjustment.deleteMany({
        where: { playerId: trimmedPlayerId, seasonId: trimmedSeasonId },
      });
      await tx.playerSeasonPlacement.deleteMany({
        where: { playerId: trimmedPlayerId, seasonId: trimmedSeasonId },
      });

      const remainingMogiCount = await tx.mogiPlayer.count({
        where: { playerId: trimmedPlayerId },
      });
      const remainingAdjustmentCount = await tx.mmrAdjustment.count({
        where: { playerId: trimmedPlayerId },
      });
      const remainingPlacementCount = await tx.playerSeasonPlacement.count({
        where: { playerId: trimmedPlayerId },
      });

      if (
        remainingMogiCount === 0 &&
        remainingAdjustmentCount === 0 &&
        remainingPlacementCount === 0
      ) {
        await tx.player.delete({ where: { id: trimmedPlayerId } });
        deletedPlayer = true;
      }
    });
  } catch (error) {
    console.error("Player season delete failed", error);
    return { error: "Could not delete this player safely." };
  }

  revalidatePath("/admin/players");
  revalidatePath(`/admin/players/${trimmedPlayerId}/edit`);
  revalidatePath("/leaderboard");
  revalidatePath("/stats");
  revalidatePath(`/players/${trimmedPlayerId}`);
  revalidatePath(playerProfilePath(player));
  revalidatePath(`/seasons/${trimmedSeasonId}`);

  return {
    success: deletedPlayer
      ? `Deleted ${player.name}.`
      : `Removed ${player.name} from ${season.name}. Their other season history was kept.`,
  };
}

function chunks<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, index * size + size)
  );
}

export async function deleteNeverPlayedPlayersAction(
  previousState: NeverPlayedPlayersDeleteFormState,
  formData: FormData
): Promise<NeverPlayedPlayersDeleteFormState> {
  void previousState;
  void formData;

  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };

  const players = await prisma.player.findMany({
    where: { mogiPlayers: { none: {} } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  if (players.length === 0) {
    return { success: "No never-played players to remove." };
  }

  const playerIds = players.map((player) => player.id);

  try {
    await prisma.$transaction(async (tx) => {
      for (const idChunk of chunks(playerIds, 400)) {
        await tx.mmrAdjustment.deleteMany({ where: { playerId: { in: idChunk } } });
        await tx.playerSeasonPlacement.deleteMany({ where: { playerId: { in: idChunk } } });
        await tx.player.deleteMany({ where: { id: { in: idChunk } } });
      }
    });
  } catch (error) {
    console.error("Never-played player cleanup failed", error);
    return { error: "Could not remove never-played players safely." };
  }

  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
  revalidatePath("/stats");
  revalidatePath("/seasons");

  return {
    success: `Removed ${players.length} never-played player${
      players.length === 1 ? "" : "s"
    }.`,
  };
}

export type ResolvedPlayer = { id: string; name: string; mmr: number; wasCreated: boolean };

/**
 * Used by the mogi paste-parser flow: looks up each name case-insensitively and creates
 * a new Player (at the active season's starting MMR) for any that don't exist yet, so the
 * admin can log a mogi immediately. New players' placement MMR can still be corrected via
 * the player edit page; if they already have active-season history, that season's MMR
 * chain is recalculated from the new placement.
 */
export async function ensurePlayersExistAction(
  names: string[],
  seasonId?: string
): Promise<ResolvedPlayer[]> {
  if (!(await hasCurrentAdminAccount())) throw new Error("Unauthorized.");

  const existing = await prisma.player.findMany();
  const byLowerName = new Map(existing.map((p) => [p.name.toLowerCase(), p]));

  const season = seasonId
    ? await prisma.season.findUnique({
        where: { id: seasonId },
        select: { id: true, startingMmr: true },
      })
    : await prisma.season.findFirst({
        where: { category: "RT", isActive: true },
        select: { id: true, startingMmr: true },
      });
  const defaultMmr = season?.startingMmr ?? 1000;

  const results: ResolvedPlayer[] = [];
  for (const rawName of names) {
    const name = rawName.trim();
    const found = byLowerName.get(name.toLowerCase());
    if (found) {
      results.push({ id: found.id, name: found.name, mmr: found.mmr, wasCreated: false });
      continue;
    }
    const created = await prisma.player.create({
      data: { name, mmr: defaultMmr, peakMmr: defaultMmr },
    });
    byLowerName.set(created.name.toLowerCase(), created);
    results.push({ id: created.id, name: created.name, mmr: created.mmr, wasCreated: true });
  }

  if (season) {
    const stateByPlayerId = await getCurrentSeasonMmrStateByPlayerId(
      prisma,
      season.id,
      results.map((player) => player.id),
      season.startingMmr
    );
    for (const player of results) {
      player.mmr = stateByPlayerId.get(player.id)?.mmr ?? season.startingMmr;
    }
  }

  revalidatePath("/admin/players");
  revalidatePath("/leaderboard");
  return results;
}
