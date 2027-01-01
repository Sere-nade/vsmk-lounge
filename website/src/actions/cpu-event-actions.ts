"use server";

import { revalidatePath } from "next/cache";
import { CPU_EVENT_INTERVALS, getCpuEventSettings, updateCpuEventSettings } from "@/lib/cpu-events";
import { isCurrentAdminOwner } from "@/lib/current-admin";
import { prisma } from "@/lib/prisma";

type Result = { error?: string };

const UNAUTHORIZED = { error: "Only the owner can change CPU events." };

/** Saves who is a real person. Everyone else who was on the list counts as a CPU. */
export async function saveRealPeopleAction(
  playerIds: string[],
  listLoadedAt: number
): Promise<Result> {
  if (!(await isCurrentAdminOwner())) return UNAUTHORIZED;
  if (!Array.isArray(playerIds) || !playerIds.every((id) => typeof id === "string") || !Number.isFinite(listLoadedAt)) {
    return { error: "That list isn't valid." };
  }
  const { enabled } = await getCpuEventSettings();
  if (enabled && playerIds.length === 0) {
    return { error: "Turn CPU events off before unticking everyone." };
  }
  await prisma.$transaction([
    prisma.player.updateMany({
      // The list only shows active players, so leave the others as they are
      where: { isHuman: true, isActive: true, id: { notIn: playerIds } },
      data: { isHuman: false },
    }),
    prisma.player.updateMany({ where: { id: { in: playerIds } }, data: { isHuman: true } }),
  ]);
  // A player added while the list was open hasn't been checked
  await updateCpuEventSettings({ peopleCheckedAt: new Date(Math.min(listLoadedAt, Date.now())) });
  revalidatePath("/admin/cpu-events");
  revalidatePath("/lineup");
  return {};
}

export async function setCpuEventsAction(enabled: boolean): Promise<Result> {
  if (!(await isCurrentAdminOwner())) return UNAUTHORIZED;
  if (enabled) {
    const [{ peopleCheckedAt }, people] = await Promise.all([
      getCpuEventSettings(),
      prisma.player.count({ where: { isHuman: true } }),
    ]);
    if (!peopleCheckedAt || people === 0) {
      return { error: "Tick the real people below and save first, so they're never picked." };
    }
  }
  await updateCpuEventSettings({ enabled: Boolean(enabled), lastError: null });
  revalidatePath("/admin/cpu-events");
  return {};
}

export async function setCpuEventIntervalAction(minutes: number): Promise<Result> {
  if (!(await isCurrentAdminOwner())) return UNAUTHORIZED;
  if (!CPU_EVENT_INTERVALS.includes(minutes)) return { error: "Choose a time from the list." };
  await updateCpuEventSettings({ intervalMinutes: minutes });
  revalidatePath("/admin/cpu-events");
  return {};
}
