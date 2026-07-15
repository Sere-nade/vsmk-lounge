export const DEFAULT_MINIMUM_MMR = -2000;
export const MIN_MMR = -100000;
export const MAX_MMR = 20000;

export function clampMmr(mmr: number, minimumMmr = DEFAULT_MINIMUM_MMR): number {
  return Math.max(minimumMmr, Math.min(MAX_MMR, mmr));
}
