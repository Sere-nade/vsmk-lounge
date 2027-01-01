import { randomInt, randomOrder, rankNumber, SCORES_RANK_WEIGHT } from "@/lib/cpu-order";
import {
  drawLineup,
  LineupError,
  LOBBY_SIZE,
  teamTag,
  type Lineup,
  type LineupEntry,
  type LineupPlayer,
} from "@/lib/lineup";
import type { MogiFormat } from "@/generated/prisma/enums";
import type { RankTier } from "@/lib/ranks";
import { FFA_TABLE_COLOR, TEAM_TABLE_COLORS, type ScoreSeparator } from "@/lib/table-style";

export const GP_COUNT = 3;

export type PointSystem = "MK8DX" | "MKWII";

/** Points handed out to 12 players over the 4 races of a GP, and the lowest possible score. */
const POINT_SYSTEMS: Record<PointSystem, { gpTotal: number; min: number; separator: ScoreSeparator }> = {
  MK8DX: { gpTotal: 328, min: 4, separator: "+" },
  MKWII: { gpTotal: 292, min: 1, separator: "|" },
};

const key = (name: string) => name.trim().toLowerCase();

export type GpPoints = {
  /** Points by lineup name, only for the names that could be matched */
  points: Record<string, number>;
  /** Names from the pasted text that aren't in the lineup */
  unmatched: string[];
  /** Lineup names without points yet */
  missing: string[];
  error: string | null;
};

/**
 * Reads the points posted by the bot after a GP: one "name|points" line per player.
 * The names are those of the skins, so `aliases` links the ones that differ from the lineup.
 */
export function readGpPoints(
  text: string,
  entries: LineupEntry[],
  aliases: Record<string, string>
): GpPoints {
  const result: GpPoints = { points: {}, unmatched: [], missing: [], error: null };
  const byName = new Map(entries.map((entry) => [key(entry.name), entry.name]));
  const seen = new Set<string>();

  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const match = line.match(/^(.*?)\s*\|\s*(\d+)\s*(?:\||$)/);
    if (!match) {
      result.error = `This line isn't "name|points": ${line}`;
      return result;
    }
    const [, skin, points] = match;
    if (seen.has(key(skin))) {
      result.error = `${skin} appears twice.`;
      return result;
    }
    seen.add(key(skin));
    const name = byName.get(key(aliases[key(skin)] ?? skin));
    if (!name) result.unmatched.push(skin);
    else if (name in result.points) {
      result.error = `Two names are linked to ${name}.`;
      return result;
    } else result.points[name] = Number(points);
  }
  result.missing = entries.map((entry) => entry.name).filter((name) => !(name in result.points));
  return result;
}

export function isComplete(gp: GpPoints): boolean {
  return gp.error === null && gp.missing.length === 0 && gp.unmatched.length === 0;
}

// Random scores, from last place to first
const RANGE_SCORES = [[10, 22], [11, 24], [12, 26], [13, 27], [14, 29], [15, 31], [16, 33], [17, 36], [18, 38], [21, 43], [23, 45], [25, 48]];
// Extra luck, added one time out of ten
const RANGE_BONUS = [[-3, 3], [-3, 3], [-3, 3], [-3, 3], [-4, 4], [-4, 4], [-4, 4], [-4, 4], [-4, 4], [-5, 6], [-5, 8], [-6, 12]];
// Totals that can't be reached with four races
const FORBIDDEN_SCORES = [56, 58, 59];

function rollScores(rankBonuses: number[], system: PointSystem): number[] | null {
  const { gpTotal, min } = POINT_SYSTEMS[system];
  for (let attempt = 0; attempt < 5000; attempt++) {
    const scores = RANGE_SCORES.map(([low, high], i) => {
      for (let roll = 0; roll < 200; roll++) {
        let score = randomInt(low, high) + rankBonuses[i];
        if (randomInt(1, 10) === 1) score += randomInt(RANGE_BONUS[i][0], RANGE_BONUS[i][1]);
        if (score >= min && score <= 60 && !FORBIDDEN_SCORES.includes(score)) return score;
      }
      return NaN;
    });
    if (scores.reduce((sum, score) => sum + score, 0) === gpTotal) return scores;
  }
  return null;
}

/** Invents believable points for one GP: higher ranks tend to score more, with some luck. */
export function randomGpPoints(
  entries: LineupEntry[],
  ranks: RankTier[],
  system: PointSystem
): Record<string, number> {
  const players = entries.map(({ name, mmr }) => {
    if (mmr === null) {
      throw new LineupError(`${name} isn't on the leaderboard, so their scores can't be invented.`);
    }
    return { name, mmr };
  });
  if (players.length !== LOBBY_SIZE) throw new LineupError(`A table needs ${LOBBY_SIZE} players.`);

  const numbers = players.map((player) => rankNumber(player.mmr, ranks));
  const average = numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
  const bonuses = numbers
    .map((n) => (Math.abs(n - average) > 0.5 ? Math.floor((n - average) * 2.5) : 0))
    .sort((a, b) => a - b)
    .map((bonus) => (bonus < 0 ? Math.floor(bonus * 0.5) : bonus));
  // Extreme rank gaps can make the total unreachable, so fall back to no rank bonus
  const scores = rollScores(bonuses, system) ?? rollScores(bonuses.map(() => 0), system);
  if (!scores) throw new LineupError("Couldn't make up scores, please try again.");

  const order = randomOrder(players, ranks, SCORES_RANK_WEIGHT);
  return Object.fromEntries(order.map((name, i) => [name, scores[scores.length - 1 - i]]));
}

export type RandomTable = {
  lineup: Lineup;
  gps: Record<string, number>[];
  system: PointSystem;
};

/**
 * A whole event played by 12 CPUs of a tier, results included.
 * `rankInfluence` is how much of the rank gaps in the room counts in the scores: 1 is all of it,
 * 0 leaves only luck.
 */
export function randomTable(
  tier: string,
  format: MogiFormat,
  players: LineupPlayer[],
  ranks: RankTier[],
  system: PointSystem,
  rankInfluence = 1
): RandomTable {
  const lineup = drawLineup(tier, format, [], players, ranks);
  const entries = lineup.teams.flat();
  const average = entries.reduce((sum, entry) => sum + (entry.mmr ?? 0), 0) / entries.length;
  const scored = entries.map((entry) => ({
    ...entry,
    mmr: entry.mmr === null ? null : average + rankInfluence * (entry.mmr - average),
  }));
  const gps = Array.from({ length: GP_COUNT }, () => randomGpPoints(scored, ranks, system));
  return { lineup, gps, system };
}

const CPU_FLAGS = ["FR", "DE", "IT", "ES", "SE", "NO", "US", "CA", "GB", "MX", "NL", "DK", "FI", "IE", "JP"];

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export type RankedTeam = {
  rank: number;
  total: number;
  players: LineupEntry[];
  /** null in FFA */
  tag: string | null;
};

/** Teams (or single players in FFA) from first to last. Equal totals share the same rank. */
export function rankTeams(lineup: Lineup, gps: Record<string, number>[]): RankedTeam[] {
  const total = (name: string) => gps.reduce((sum, gp) => sum + (gp[name] ?? 0), 0);
  const groups = lineup.format === "FFA" ? lineup.teams[0].map((entry) => [entry]) : lineup.teams;
  const teams = groups
    .map((players, i) => ({
      tag: lineup.format === "FFA" ? null : teamTag(lineup, i),
      players: [...players].sort((a, b) => total(b.name) - total(a.name)),
      total: players.reduce((sum, player) => sum + total(player.name), 0),
    }))
    .sort((a, b) => b.total - a.total);
  return teams.map((team) => ({
    ...team,
    rank: teams.findIndex((other) => other.total === team.total) + 1,
  }));
}

/** Table for gb.hlorenzi.com/table. Without any GP it is an empty template. */
export function hlorenziTable(
  lineup: Lineup,
  modeLabel: string,
  gps: Record<string, number>[],
  system: PointSystem
): string {
  const { separator } = POINT_SYSTEMS[system];
  const line = (entry: LineupEntry) => {
    // CPUs without a country get a random flag, like in the old All-in-one app
    const flag = entry.countryCode ?? (entry.human ? null : pick(CPU_FLAGS));
    const scores = gps.length > 0 ? gps.map((gp) => gp[entry.name]).join(separator) : "0";
    return `${entry.name} ${flag ? `[${flag}] ` : ""}${scores}`;
  };
  const title = `#title Tier ${lineup.tier} ${modeLabel}`;
  if (lineup.format === "FFA") {
    return [title, `FFA - Free for All ${FFA_TABLE_COLOR}`, ...lineup.teams[0].map(line)].join("\n");
  }
  const teams = gps.length > 0 ? rankTeams(lineup, gps) : lineup.teams.map((players, i) => ({ tag: teamTag(lineup, i), players }));
  const blocks = teams.map((team, i) =>
    [
      system === "MK8DX" ? `${team.tag} ${TEAM_TABLE_COLORS[i % 2]}` : team.tag,
      ...team.players.map(line),
    ].join("\n")
  );
  return `${title}\n${blocks.join("\n\n")}`;
}

/** Same results in the format of this site's own "add mogi" form (see mogi-paste-parser). */
export function loungeTable(
  lineup: Lineup,
  modeLabel: string,
  gps: Record<string, number>[],
  system: PointSystem
): string {
  const { separator } = POINT_SYSTEMS[system];
  const teams = rankTeams(lineup, gps);
  const blocks = teams.map((team) =>
    [team.tag ?? String(team.rank), ...team.players.map((p) => `${p.name} ${gps.map((gp) => gp[p.name]).join(separator)}`)].join("\n")
  );
  // The form reads the tier from the title
  return `#title Tier ${lineup.tier} ${modeLabel}\n${blocks.join("\n\n")}`;
}
