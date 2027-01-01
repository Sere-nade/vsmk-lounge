import "server-only";

import { loungeTable, randomTable, type RandomTable } from "@/lib/event-table";
import {
  LineupError,
  NEVER_CPU,
  randomFormat,
  randomTier,
  type LineupPlayer,
} from "@/lib/lineup";
import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import { computeSeasonDataForAllPlayers } from "@/lib/player-stats";
import { prisma } from "@/lib/prisma";
import type { RankTier } from "@/lib/ranks";
import { selectSeasonForCategory } from "@/lib/season-categories";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";
import { createTrustedMogiFromPaste } from "@/lib/trusted-mogi-create";

/** Choices for the time between two automatic events, in minutes. */
export const CPU_EVENT_INTERVALS = [5, 10, 15, 20, 30, 60, 120, 240];

/**
 * How much of the rank gaps counts in the made-up scores. With all of it, the best CPUs keep
 * winning and climb past 18000 MMR within months, and the worst drop further below 0. It counts
 * more in the top tiers, so a few CPUs can stay around Master.
 */
const RANK_INFLUENCE = 0.15;
const TOP_RANK_INFLUENCE = 0.65;
const TOP_TIERS = ["S", "A"];

const SETTINGS_ID = "cpu-events";
const CHECK_EVERY_MS = 15_000;

export async function getCpuEventSettings() {
  return prisma.cpuEventSettings.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID },
    update: {},
  });
}

export async function updateCpuEventSettings(data: {
  enabled?: boolean;
  intervalMinutes?: number;
  peopleCheckedAt?: Date;
  lastError?: string | null;
}) {
  await getCpuEventSettings();
  await prisma.cpuEventSettings.update({ where: { id: SETTINGS_ID }, data });
}

/**
 * Players who may take part: nobody marked as a real person, and nobody added since the owner
 * last checked the list, because a new player could be a real person too.
 */
async function eligibleCpus(peopleCheckedAt: Date) {
  const rows = await prisma.player.findMany({
    where: {
      isActive: true,
      isHuman: false,
      discordId: null,
      createdAt: { lte: peopleCheckedAt },
    },
    select: { id: true, name: true, countryCode: true },
  });
  const neverCpu = new Set(NEVER_CPU.map((name) => name.toLowerCase()));
  return rows.filter((player) => !neverCpu.has(player.name.toLowerCase()));
}

function drawTable(players: LineupPlayer[], ranks: RankTier[]): RandomTable {
  // Some tiers can run out of CPUs as their MMR changes, so try others
  for (let attempt = 1; ; attempt++) {
    try {
      const tier = randomTier();
      const influence = TOP_TIERS.includes(tier) ? TOP_RANK_INFLUENCE : RANK_INFLUENCE;
      return randomTable(tier, randomFormat(), players, ranks, "MK8DX", influence);
    } catch (error) {
      if (!(error instanceof LineupError) || attempt >= 50) throw error;
    }
  }
}

async function publishCpuEvent(peopleCheckedAt: Date, playedAt: Date): Promise<void> {
  const seasons = await prisma.season.findMany({ orderBy: { startDate: "desc" } });
  const season = selectSeasonForCategory(seasons, undefined, "rr")?.selectedSeason;
  if (!season?.isActive) throw new Error("There's no active RR season.");

  const [cpus, seasonData, ranks] = await Promise.all([
    eligibleCpus(peopleCheckedAt),
    computeSeasonDataForAllPlayers(season.id),
    getSeasonRankTiers(season.id),
  ]);
  const inSeason = cpus.filter((cpu) => seasonData.has(cpu.id));
  const table = drawTable(
    inSeason.map(({ id, name, countryCode }) => ({
      name,
      countryCode,
      mmr: seasonData.get(id)!.mmr,
      neverCpu: false,
      skinId: null,
    })),
    ranks
  );
  const { lineup, gps, system } = table;
  const result = await createTrustedMogiFromPaste({
    seasonId: season.id,
    sourceText: loungeTable(lineup, MOGI_FORMAT_LABELS[lineup.format], gps, system),
    playedAt,
    tier: lineup.tier,
    automaticFor: new Set(inSeason.map((cpu) => cpu.id)),
  });
  if ("error" in result) throw new Error(result.error);
}

/** Publishes an event if the last one is old enough. Does nothing while the switch is off. */
export async function publishDueCpuEvent(now = new Date()): Promise<boolean> {
  const { enabled, intervalMinutes, peopleCheckedAt, lastEventAt } = await getCpuEventSettings();
  if (!enabled || !peopleCheckedAt) return false;
  if (lastEventAt && now.getTime() - lastEventAt.getTime() < intervalMinutes * 60_000) {
    return false;
  }
  // Only one server can take this turn, even if two run during an update of the site
  const { count } = await prisma.cpuEventSettings.updateMany({
    where: { id: SETTINGS_ID, enabled: true, lastEventAt },
    data: { lastEventAt: now },
  });
  if (count === 0) return false;

  try {
    await publishCpuEvent(peopleCheckedAt, now);
    await updateCpuEventSettings({ lastError: null });
    return true;
  } catch (error) {
    console.error("Automatic CPU event failed", error);
    await updateCpuEventSettings({
      lastError: error instanceof Error ? error.message : "Something went wrong.",
    });
    return false;
  }
}

const globalForCpuEvents = globalThis as unknown as { cpuEventTimer?: NodeJS.Timeout };

/** Runs for as long as the server does. The database remembers when the last event was. */
export function startCpuEvents(): void {
  if (globalForCpuEvents.cpuEventTimer) return;
  let busy = false;
  const check = async () => {
    if (busy) return;
    busy = true;
    try {
      await publishDueCpuEvent();
    } catch (error) {
      console.error("Couldn't check for a due CPU event", error);
    } finally {
      busy = false;
    }
  };
  globalForCpuEvents.cpuEventTimer = setInterval(check, CHECK_EVERY_MS);
  globalForCpuEvents.cpuEventTimer.unref();
}
