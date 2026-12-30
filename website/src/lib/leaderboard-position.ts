import { prisma } from "@/lib/prisma";
import type { SeasonPlayerData } from "@/lib/player-stats";
import { compareByMmr } from "@/lib/ranking";

/** A player's place on the season's leaderboard, or null when they aren't on it. */
export async function leaderboardPosition(
  player: { id: string; name: string },
  season: Map<string, SeasonPlayerData>
): Promise<number | null> {
  const mmr = season.get(player.id)?.mmr;
  if (mmr === undefined) return null;
  const higher = [...season.values()].filter((other) => other.mmr > mmr).length;
  const tied = await prisma.player.findMany({
    where: { id: { in: [...season].filter(([, other]) => other.mmr === mmr).map(([id]) => id) } },
    select: { name: true },
  });
  const tiedAhead = tied.filter(({ name }) => compareByMmr({ mmr, name }, { mmr, name: player.name }) < 0);
  return higher + tiedAhead.length + 1;
}
