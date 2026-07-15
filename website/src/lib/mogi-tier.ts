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
