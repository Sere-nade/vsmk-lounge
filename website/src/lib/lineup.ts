import type { MogiFormat } from "@/generated/prisma/enums";
import { MOGI_FORMAT_SHAPE, MOGI_FORMATS } from "@/lib/mogi-format";
import { getRankForMmr, type RankTier } from "@/lib/ranks";

export const LOBBY_SIZE = 12;

/** Lowest and highest rank of the CPUs in each tier. Names must match the season's ranks. */
export const LINEUP_TIERS: { name: string; low: string; high: string; inRandom: boolean }[] = [
  { name: "X", low: "Diamond 1", high: "Grandmaster", inRandom: false },
  { name: "S", low: "Pearl 2", high: "Grandmaster", inRandom: true },
  { name: "A", low: "Pearl 1", high: "Grandmaster", inRandom: true },
  { name: "AB", low: "Sapphire 2", high: "Pearl 1", inRandom: true },
  { name: "B", low: "Sapphire 1", high: "Sapphire 2", inRandom: true },
  { name: "BC", low: "Platinum 2", high: "Sapphire 1", inRandom: true },
  { name: "C", low: "Platinum 1", high: "Platinum 2", inRandom: true },
  { name: "CD", low: "Gold 2", high: "Platinum 1", inRandom: true },
  { name: "D", low: "Gold 1", high: "Gold 2", inRandom: true },
  { name: "DE", low: "Silver 2", high: "Gold 1", inRandom: true },
  { name: "E", low: "Silver 1", high: "Silver 2", inRandom: true },
  { name: "EF", low: "Bronze 2", high: "Silver 1", inRandom: true },
  { name: "F", low: "Bronze 1", high: "Bronze 2", inRandom: true },
  { name: "FG", low: "Iron 2", high: "Bronze 1", inRandom: true },
  { name: "G", low: "Iron 1", high: "Iron 2", inRandom: true },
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
 * Real people who must never be drawn as a CPU. Players with a Discord ID are already
 * left out, so this is only for humans who don't have one set on the site.
 */
export const NEVER_CPU: string[] = [];

export type LineupPlayer = {
  name: string;
  mmr: number;
  countryCode: string | null;
  neverCpu: boolean;
};

export type LineupEntry = {
  name: string;
  /** null when a human isn't on the leaderboard */
  mmr: number | null;
  countryCode: string | null;
  human: boolean;
};

export type Lineup = { tier: string; format: MogiFormat; teams: LineupEntry[][] };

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
  if (humans.length === 0) throw new LineupError("Add at least one human player.");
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
    return { tier, format, teams: [[...humanEntries, ...cpus]] };
  }
  const { teamCount, teamSize } = MOGI_FORMAT_SHAPE[format];
  const everyone = shuffle([...humanEntries, ...cpus]);
  const teams = Array.from({ length: teamCount }, (_, i) =>
    everyone.slice(i * teamSize, (i + 1) * teamSize)
  );
  return { tier, format, teams };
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
    return lineup.format === "FFA" ? names.join("\n") : `Team ${i + 1}: ${names.join(", ")}`;
  });
  return [`Tier ${lineup.tier} ${modeLabel}`, ...lines].join("\n");
}

const CPU_FLAGS = ["FR", "DE", "IT", "ES", "SE", "NO", "US", "CA", "GB", "MX", "NL", "DK", "FI", "IE", "JP"];

/** Empty table for gb.hlorenzi.com/table, in its MK8DX format. */
export function tableTemplate(lineup: Lineup, modeLabel: string): string {
  const line = (entry: LineupEntry) => {
    // CPUs without a country get a random flag, like in the old All-in-one app
    const flag = entry.countryCode ?? (entry.human ? null : pick(CPU_FLAGS));
    return `${entry.name} ${flag ? `[${flag}] ` : ""}0`;
  };
  const title = `#title Tier ${lineup.tier} ${modeLabel}`;
  if (lineup.format === "FFA") {
    return [title, "FFA - Free for All #4981CE", ...lineup.teams[0].map(line)].join("\n");
  }
  const blocks = lineup.teams.map((team, i) =>
    [`1 ${i % 2 === 0 ? "#1D6ADF" : "#4A82CF"}`, ...team.map(line)].join("\n")
  );
  return `${title}\n${blocks.join("\n\n")}`;
}
