import type { LineupEntry } from "@/lib/lineup";
import { getRankForMmr, getRankIndex, type RankTier } from "@/lib/ranks";

/** How much the ranks weigh against pure luck. Same values as the old All-in-one app. */
export const ORDER_RANK_WEIGHT = 3.3;
export const SCORES_RANK_WEIGHT = 2.3;

export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Position of a player's rank within the season, starting at 1. */
export function rankNumber(mmr: number, ranks: RankTier[]): number {
  return getRankIndex(getRankForMmr(mmr, ranks).name, ranks) + 1;
}

/** Random finishing order, best first. Higher ranks tend to finish higher. */
export function randomOrder(
  players: { name: string; mmr: number }[],
  ranks: RankTier[],
  rankWeight: number
): string[] {
  return players
    .map(({ name, mmr }) => ({
      name,
      rating:
        5000 +
        randomInt(-1000, 1000) +
        randomInt(Math.round(150 * rankWeight), Math.round(350 * rankWeight)) *
          rankNumber(mmr, ranks) +
        Math.random(), // no ties
    }))
    .sort((a, b) => b.rating - a.rating)
    .map(({ name }) => name);
}

/**
 * A CPU that did very well in a GP must start the next one near the bottom of the order.
 * Returns how many of the lowest places it may take, or null when it is free to go anywhere.
 */
export function bottomPlaces(previousPoints: number | undefined): number | null {
  if (previousPoints === undefined || previousPoints < 45) return null;
  return previousPoints >= 55 ? 3 : 5;
}

function respectsLimits(order: string[], previous: Record<string, number>): boolean {
  return order.every((name, i) => {
    const places = bottomPlaces(previous[name]);
    return places === null || i >= order.length - places;
  });
}

/** CPU order for one GP, best first, rerolled until it respects the previous GP's results. */
export function rollCpuOrder(
  cpus: LineupEntry[],
  ranks: RankTier[],
  previous: Record<string, number> = {}
): string[] {
  const players = cpus.map(({ name, mmr }) => ({ name, mmr: mmr ?? 0 }));
  let order: string[] = [];
  for (let attempt = 0; attempt < 3000; attempt++) {
    order = randomOrder(players, ranks, ORDER_RANK_WEIGHT);
    if (respectsLimits(order, previous)) return order;
  }
  // Rare or impossible to reach by luck: move the limited CPUs to the bottom ourselves.
  const limit = (name: string) => bottomPlaces(previous[name]) ?? Infinity;
  return [...order].sort((a, b) => (limit(a) === limit(b) ? 0 : limit(b) - limit(a)));
}
