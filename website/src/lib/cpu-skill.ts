import type { LineupEntry } from "@/lib/lineup";

/** Extra top speed in Mario Kart PC for each 1000 MMR above the lineup's average CPU. */
const SPEED_PER_1000_MMR = 0.02;
const MAX_CHANGE = 0.15;

/**
 * How fast each CPU is compared to the tier's normal speed, from its MMR and the other CPUs'.
 * 1.02 is 2% faster. The average stays at 1, so the tier's difficulty doesn't change.
 */
export function cpuSkills(cpus: LineupEntry[]): Map<string, number> {
  const average = cpus.reduce((sum, cpu) => sum + (cpu.mmr ?? 0), 0) / Math.max(1, cpus.length);
  return new Map(
    cpus.map((cpu) => {
      const change = (((cpu.mmr ?? 0) - average) / 1000) * SPEED_PER_1000_MMR;
      const limited = Math.max(-MAX_CHANGE, Math.min(MAX_CHANGE, change));
      return [cpu.name, Math.round((1 + limited) * 10000) / 10000];
    })
  );
}
