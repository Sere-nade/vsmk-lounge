/**
 * Competition ranking (ties share a rank, e.g. 1, 2, 2, 4) over a list of scores.
 * Returned array is aligned index-for-index with the input.
 */
export function competitionRanks(scores: number[]): { rank: number; isTied: boolean }[] {
  const order = scores.map((score, index) => ({ index, score })).sort((a, b) => b.score - a.score);
  const rankByIndex = new Map<number, number>();
  const tiedByIndex = new Map<number, boolean>();
  for (const entry of order) {
    const rank = order.findIndex((e) => e.score === entry.score) + 1;
    const tiedCount = order.filter((e) => e.score === entry.score).length;
    rankByIndex.set(entry.index, rank);
    tiedByIndex.set(entry.index, tiedCount > 1);
  }
  return scores.map((_, i) => ({ rank: rankByIndex.get(i)!, isTied: tiedByIndex.get(i)! }));
}

const ORDINAL_SUFFIXES: Record<string, string> = { one: "st", two: "nd", few: "rd", other: "th" };
const pluralRules = new Intl.PluralRules("en-US", { type: "ordinal" });

export function ordinal(n: number): string {
  return `${n}${ORDINAL_SUFFIXES[pluralRules.select(n)]}`;
}

/** Crown for 1st, medals for 2nd/3rd, null otherwise (render an ordinal instead). */
export function rankIcon(rank: number): string | null {
  if (rank === 1) return "\u{1F451}"; // crown
  if (rank === 2) return "\u{1F948}"; // silver medal
  if (rank === 3) return "\u{1F949}"; // bronze medal
  return null;
}

/** Leaderboard order: highest MMR first, then by name so that equal players keep one order. */
export function compareByMmr(
  a: { mmr: number; name: string },
  b: { mmr: number; name: string }
): number {
  return b.mmr - a.mmr || a.name.localeCompare(b.name, "en");
}
