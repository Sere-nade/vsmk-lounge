export const DEFAULT_MOGI_TIER = "All";

export function normalizeMogiTier(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return DEFAULT_MOGI_TIER;

  const normalized = raw.replace(/\btier\b/gi, " ").replace(/\s+/g, " ").trim();
  return normalized || DEFAULT_MOGI_TIER;
}

export function formatMogiTierLabel(value: unknown): string {
  return `Tier ${normalizeMogiTier(value)}`;
}

/** Tier written in the title of a pasted table, e.g. "#title Tier AB 2v2". */
export function tierFromTableText(tableText: string): string | null {
  return tableText.match(/^\s*#title\s+tier\s+([a-z0-9]+)\b/i)?.[1].toUpperCase() ?? null;
}

/** Title shown on the table image, or null for an event without a tier. */
export function mogiTableTitle(tier: unknown, formatLabel: string): string | null {
  const name = normalizeMogiTier(tier);
  return name === DEFAULT_MOGI_TIER ? null : `Tier ${name} ${formatLabel}`;
}
