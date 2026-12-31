import type { MogiFormat } from "@/generated/prisma/enums";
import { MOGI_FORMAT_SHAPE, MOGI_FORMATS } from "@/lib/mogi-format";
import { getRankForMmr, type RankTier } from "@/lib/ranks";

export const LOBBY_SIZE = 12;

/** Difficulties of Mario Kart PC, in its order and with its names. */
export const MKPC_DIFFICULTIES = ["Easy", "Medium", "Difficult", "Extreme", "Impossible"] as const;

/** How Mario Kart PC is set up for a tier. */
export type MkpcSettings = {
  difficulty: (typeof MKPC_DIFFICULTIES)[number];
  /** The human's acceleration, speed, handling and weight, from 0 to 24 as in MKPC's editor */
  stats: [number, number, number, number];
  /**
   * Speed of the CPUs compared to the difficulty's normal speed. Set so that the average CPU's
   * lead in top speed over the human grows by 3.4 points per tier, from 5% in G to 52% in X.
   */
  cpuSpeed: number;
};

export type LineupTier = MkpcSettings & {
  name: string;
  /** Lowest and highest rank of the CPUs. Names must match the season's ranks. */
  low: string;
  high: string;
  inRandom: boolean;
};

export const LINEUP_TIERS: LineupTier[] = [
  { name: "X", low: "Diamond 1", high: "Grandmaster", inRandom: false, difficulty: "Impossible", stats: [5, 5, 5, 5], cpuSpeed: 1 },
  { name: "S", low: "Pearl 2", high: "Grandmaster", inRandom: true, difficulty: "Impossible", stats: [7, 7, 7, 7], cpuSpeed: 0.998 },
  { name: "A", low: "Pearl 1", high: "Grandmaster", inRandom: true, difficulty: "Impossible", stats: [9, 9, 9, 9], cpuSpeed: 0.995 },
  { name: "AB", low: "Sapphire 2", high: "Pearl 1", inRandom: true, difficulty: "Impossible", stats: [12, 12, 12, 12], cpuSpeed: 1.004 },
  { name: "B", low: "Sapphire 1", high: "Sapphire 2", inRandom: true, difficulty: "Extreme", stats: [0, 0, 0, 0], cpuSpeed: 1.024 },
  { name: "BC", low: "Platinum 2", high: "Sapphire 1", inRandom: true, difficulty: "Extreme", stats: [1, 1, 1, 1], cpuSpeed: 1.012 },
  { name: "C", low: "Platinum 1", high: "Platinum 2", inRandom: true, difficulty: "Extreme", stats: [2, 2, 2, 2], cpuSpeed: 0.998 },
  { name: "CD", low: "Gold 2", high: "Platinum 1", inRandom: true, difficulty: "Extreme", stats: [3, 3, 3, 3], cpuSpeed: 0.984 },
  { name: "D", low: "Gold 1", high: "Gold 2", inRandom: true, difficulty: "Extreme", stats: [4, 4, 4, 4], cpuSpeed: 0.97 },
  { name: "DE", low: "Silver 2", high: "Gold 1", inRandom: true, difficulty: "Extreme", stats: [5, 5, 5, 5], cpuSpeed: 0.954 },
  { name: "E", low: "Silver 1", high: "Silver 2", inRandom: true, difficulty: "Extreme", stats: [7, 7, 7, 7], cpuSpeed: 0.948 },
  { name: "EF", low: "Bronze 2", high: "Silver 1", inRandom: true, difficulty: "Difficult", stats: [0, 0, 0, 0], cpuSpeed: 1.003 },
  { name: "F", low: "Bronze 1", high: "Bronze 2", inRandom: true, difficulty: "Difficult", stats: [2, 2, 2, 2], cpuSpeed: 0.997 },
  { name: "FG", low: "Iron 2", high: "Bronze 1", inRandom: true, difficulty: "Difficult", stats: [3, 3, 3, 3], cpuSpeed: 0.978 },
  { name: "G", low: "Iron 1", high: "Iron 2", inRandom: true, difficulty: "Difficult", stats: [4, 4, 4, 4], cpuSpeed: 0.959 },
];

/** Chance (%) of each format when the mode is left on Random. */
export const MODE_ODDS: Record<MogiFormat, number> = {
  FFA: 9,
  TEAMS_2: 84,
  TEAMS_3: 4,
  TEAMS_4: 2,
  TEAMS_6: 1,
};

/**
 * Real people who must never be drawn as a CPU. Players with a Discord ID, or ticked in
 * Admin > CPU events, are already left out.
 */
export const NEVER_CPU: string[] = [];

export type LineupPlayer = {
  name: string;
  mmr: number;
  countryCode: string | null;
  neverCpu: boolean;
  /** Character of this player in Mario Kart PC */
  skinId: number | null;
};

export type LineupEntry = {
  name: string;
  /** null when a human isn't on the leaderboard */
  mmr: number | null;
  countryCode: string | null;
  human: boolean;
};

export type Lineup = {
  tier: string;
  format: MogiFormat;
  teams: LineupEntry[][];
  /** One tag per team, empty in FFA. Lineups saved before tags existed have none. */
  tags?: string[];
};

export const MAX_TAG_LENGTH = 4;

/** Different letters, like the tags of a Lounge event. */
function randomTags(amount: number): string[] {
  return shuffle([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"]).slice(0, amount);
}

/** Text a visitor typed, made safe for tables, where a tag is a single word. */
export function cleanTag(text: string): string {
  return [...text.replace(/[\s#]/g, "")].slice(0, MAX_TAG_LENGTH).join("");
}

/** A team's tag, or its number while it has none. */
export function teamTag(lineup: Lineup, team: number): string {
  return lineup.tags?.[team] || String(team + 1);
}

/** A problem the visitor can fix, safe to show as is. */
export class LineupError extends Error {}

const key = (name: string) => name.trim().toLowerCase();

export function parseHumans(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function isMmrInTier(mmr: number, tierName: string, ranks: RankTier[]): boolean {
  const tier = LINEUP_TIERS.find((t) => t.name === tierName);
  const low = ranks.findIndex((rank) => rank.name === tier?.low);
  const high = ranks.findIndex((rank) => rank.name === tier?.high);
  if (low === -1 || high === -1) {
    throw new LineupError(`Tier ${tierName} uses a rank that doesn't exist this season.`);
  }
  const rank = getRankForMmr(mmr, ranks).name;
  const index = ranks.findIndex((r) => r.name === rank);
  return index >= low && index <= high;
}

export function cpuPool(
  tierName: string,
  taken: string[],
  players: LineupPlayer[],
  ranks: RankTier[]
): LineupPlayer[] {
  const excluded = new Set(taken.map(key));
  return players.filter(
    (player) =>
      !player.neverCpu &&
      !excluded.has(key(player.name)) &&
      isMmrInTier(player.mmr, tierName, ranks)
  );
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function randomTier(): string {
  return pick(LINEUP_TIERS.filter((tier) => tier.inRandom)).name;
}

export function randomFormat(): MogiFormat {
  const total = MOGI_FORMATS.reduce((sum, format) => sum + MODE_ODDS[format], 0);
  let roll = Math.random() * total;
  for (const format of MOGI_FORMATS) {
    roll -= MODE_ODDS[format];
    if (roll < 0) return format;
  }
  return MOGI_FORMATS[0];
}

export function drawLineup(
  tier: string,
  format: MogiFormat,
  humans: string[],
  players: LineupPlayer[],
  ranks: RankTier[]
): Lineup {
  if (humans.length > LOBBY_SIZE) {
    throw new LineupError(`A lobby has ${LOBBY_SIZE} players at most.`);
  }
  const duplicate = humans.find((name, i) => humans.findIndex((n) => key(n) === key(name)) !== i);
  if (duplicate) throw new LineupError(`${duplicate} is listed twice.`);

  const byName = new Map(players.map((player) => [key(player.name), player]));
  const humanEntries: LineupEntry[] = humans.map((name) => {
    const known = byName.get(key(name));
    return {
      name: known?.name ?? name,
      mmr: known?.mmr ?? null,
      countryCode: known?.countryCode ?? null,
      human: true,
    };
  });

  const needed = LOBBY_SIZE - humans.length;
  const pool = cpuPool(tier, humans, players, ranks);
  if (pool.length < needed) {
    throw new LineupError(
      `Tier ${tier} only has ${pool.length} available CPUs, but ${needed} are needed. Pick another tier.`
    );
  }
  const cpus = shuffle(pool).slice(0, needed).map(toCpu);

  if (format === "FFA") {
    cpus.sort((a, b) => (b.mmr ?? 0) - (a.mmr ?? 0));
    return { tier, format, teams: [[...humanEntries, ...cpus]], tags: [] };
  }
  const { teamCount, teamSize } = MOGI_FORMAT_SHAPE[format];
  const everyone = shuffle([...humanEntries, ...cpus]);
  const teams = Array.from({ length: teamCount }, (_, i) =>
    everyone.slice(i * teamSize, (i + 1) * teamSize)
  );
  return { tier, format, teams, tags: randomTags(teamCount) };
}

function toCpu({ name, mmr, countryCode }: LineupPlayer): LineupEntry {
  return { name, mmr, countryCode, human: false };
}

/** Replaces one CPU with another from the same tier, or returns null if none is left. */
export function swapCpu(
  lineup: Lineup,
  name: string,
  players: LineupPlayer[],
  ranks: RankTier[]
): Lineup | null {
  const taken = lineup.teams.flat().map((entry) => entry.name);
  const pool = cpuPool(lineup.tier, taken, players, ranks);
  if (pool.length === 0) return null;
  const replacement = toCpu(pick(pool));
  return {
    ...lineup,
    teams: lineup.teams.map((team) =>
      team.map((entry) => (!entry.human && entry.name === name ? replacement : entry))
    ),
  };
}

export function lineupText(lineup: Lineup, modeLabel: string): string {
  const lines = lineup.teams.map((team, i) => {
    const names = team.map((entry) => entry.name);
    return lineup.format === "FFA" ? names.join("\n") : `${teamTag(lineup, i)}: ${names.join(", ")}`;
  });
  return [`Tier ${lineup.tier} ${modeLabel}`, ...lines].join("\n");
}
