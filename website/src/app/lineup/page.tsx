import type { Metadata } from "next";
import { connection } from "next/server";
import { LineupPickerLoader } from "@/components/lineup-picker-loader";
import { hasCurrentAdminAccount } from "@/lib/current-admin";
import { NEVER_CPU, type LineupPlayer } from "@/lib/lineup";
import { skinNumber, skinOf } from "@/lib/mkpc-skins";
import { computeSeasonDataForAllPlayers } from "@/lib/player-stats";
import { prisma } from "@/lib/prisma";
import { selectSeasonForCategory } from "@/lib/season-categories";
import { getSeasonRankTiers } from "@/lib/season-rank-tiers";

export const metadata: Metadata = { title: "Lineup - VSMK" };

export default async function LineupPage() {
  await connection();

  const seasons = await prisma.season.findMany({ orderBy: { startDate: "desc" } });
  const season = selectSeasonForCategory(seasons, undefined, "rr")?.selectedSeason;
  if (!season) {
    return (
      <div>
        <h1 className="lounge-heading mb-4">Lineup</h1>
        <p className="text-center text-zinc-500">No seasons yet.</p>
      </div>
    );
  }

  const [seasonData, rankTiers, isAdmin] = await Promise.all([
    computeSeasonDataForAllPlayers(season.id),
    getSeasonRankTiers(season.id),
    hasCurrentAdminAccount(),
  ]);
  const rows = await prisma.player.findMany({
    where: { id: { in: [...seasonData.keys()] }, isActive: true },
    select: { id: true, name: true, countryCode: true, discordId: true, isHuman: true, mkpcSkin: true },
  });
  const neverCpu = new Set(NEVER_CPU.map((name) => name.toLowerCase()));
  // Only whether a player is human goes to the browser, never the Discord ID itself.
  const players: LineupPlayer[] = rows.map((player) => ({
    name: player.name,
    mmr: seasonData.get(player.id)?.mmr ?? season.startingMmr,
    countryCode: player.countryCode,
    neverCpu:
      player.isHuman || Boolean(player.discordId) || neverCpu.has(player.name.toLowerCase()),
    skinId: skinNumber(skinOf(player)?.key),
  }));

  return (
    <div>
      <h1 className="lounge-heading mb-4">Lineup</h1>
      <LineupPickerLoader
        players={players}
        rankTiers={rankTiers}
        seasonName={season.name}
        isAdmin={isAdmin}
      />
    </div>
  );
}
