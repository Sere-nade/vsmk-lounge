export interface RankTier {
  name: string;
  minMmr: number;
  color: string;
  icon?: string | null;
}

// Names/order/colors/icons match mkwlounge.gg's real division scheme (confirmed via
// their statistics page); thresholds are our own (tunable), spaced evenly across this
// app's MMR range.
export const DEFAULT_RANK_TIERS: RankTier[] = [
  { name: "Iron", minMmr: 0, color: "#817876", icon: "/icons/iron.png" },
  { name: "Copper", minMmr: 600, color: "#cf6853", icon: "/icons/copper.png" },
  { name: "Bronze", minMmr: 1200, color: "#cd7f32", icon: "/icons/bronze.png" },
  { name: "Silver", minMmr: 1800, color: "#b7bec4", icon: "/icons/silver.png" },
  { name: "Gold", minMmr: 2400, color: "#ffd700", icon: "/icons/gold.png" },
  { name: "Platinum", minMmr: 3000, color: "#3fabb8", icon: "/icons/platinum.png" },
  { name: "Emerald", minMmr: 3600, color: "#87f19b", icon: "/icons/emerald.png" },
  { name: "Sapphire", minMmr: 4200, color: "#286cd3", icon: "/icons/sapphire.png" },
  { name: "Ruby", minMmr: 4800, color: "#f1383a", icon: "/icons/ruby.png" },
  { name: "Diamond", minMmr: 5400, color: "#b9f2ff", icon: "/icons/diamond.png" },
  { name: "Pearl", minMmr: 6000, color: "#f0d9e8", icon: "/icons/pearl.png" },
  { name: "Master", minMmr: 6600, color: "#cfe2f3", icon: "/icons/master.png" },
  { name: "Grandmaster", minMmr: 7200, color: "#971717", icon: "/icons/grandmaster.png" },
];

export const RANK_TIERS = DEFAULT_RANK_TIERS;

export const RANK_ICON_OPTIONS = [
  { key: "grandmaster", label: "Grandmaster", path: "/icons/grandmaster.png" },
  { key: "platinum", label: "Platinum", path: "/icons/platinum.png" },
  { key: "sapphire", label: "Sapphire", path: "/icons/sapphire.png" },
  { key: "diamond", label: "Diamond", path: "/icons/diamond.png" },
  { key: "emerald", label: "Emerald", path: "/icons/emerald.png" },
  { key: "copper", label: "Copper", path: "/icons/copper.png" },
  { key: "bronze", label: "Bronze", path: "/icons/bronze.png" },
  { key: "silver", label: "Silver", path: "/icons/silver.png" },
  { key: "master", label: "Master", path: "/icons/master.png" },
  { key: "pearl", label: "Pearl", path: "/icons/pearl.png" },
  { key: "ruby", label: "Ruby", path: "/icons/ruby.png" },
  { key: "gold", label: "Gold", path: "/icons/gold.png" },
  { key: "iron", label: "Iron", path: "/icons/iron.png" },
  { key: "new_amethyst", label: "New Amethyst", path: "/icons/new_amethyst.png" },
  { key: "new_bronze", label: "New Bronze", path: "/icons/new_bronze.png" },
  { key: "new_champion", label: "New Champion", path: "/icons/new_champion.png" },
  { key: "new_diamond", label: "New Diamond", path: "/icons/new_diamond.png" },
  {
    key: "new_diamond_outline",
    label: "New Diamond Outline",
    path: "/icons/new_diamond_outline.png",
  },
  { key: "new_emerald", label: "New Emerald", path: "/icons/new_emerald.png" },
  { key: "new_gold", label: "New Gold", path: "/icons/new_gold.png" },
  { key: "new_legend", label: "New Legend", path: "/icons/new_legend.png" },
  { key: "new_master", label: "New Master", path: "/icons/new_master.png" },
  { key: "new_opal", label: "New Opal", path: "/icons/new_opal.png" },
  { key: "new_platinum", label: "New Platinum", path: "/icons/new_platinum.png" },
  { key: "new_quartz", label: "New Quartz", path: "/icons/new_quartz.png" },
  { key: "new_ruby", label: "New Ruby", path: "/icons/new_ruby.png" },
  { key: "new_silver", label: "New Silver", path: "/icons/new_silver.png" },
  { key: "new_zircon", label: "New Zircon", path: "/icons/new_zircon.png" },
  { key: "mk8dx_iron", label: "MK8DX Iron", path: "/icons/mk8dx_iron.png" },
  { key: "mk8dx_bronze", label: "MK8DX Bronze", path: "/icons/mk8dx_bronze.png" },
  { key: "mk8dx_silver", label: "MK8DX Silver", path: "/icons/mk8dx_silver.png" },
  { key: "mk8dx_gold", label: "MK8DX Gold", path: "/icons/mk8dx_gold.png" },
  {
    key: "mk8dx_platinum",
    label: "MK8DX Platinum",
    path: "/icons/mk8dx_platinum.png",
  },
  { key: "mk8dx_sapphire", label: "MK8DX Sapphire", path: "/icons/mk8dx_sapphire.png" },
  { key: "mk8dx_ruby", label: "MK8DX Ruby", path: "/icons/mk8dx_ruby.png" },
  { key: "mk8dx_diamond", label: "MK8DX Diamond", path: "/icons/mk8dx_diamond.png" },
  { key: "mk8dx_master", label: "MK8DX Master", path: "/icons/mk8dx_master.png" },
  {
    key: "mk8dx_grandmaster",
    label: "MK8DX Grandmaster",
    path: "/icons/mk8dx_grandmaster.png",
  },
] as const;

const KNOWN_RANK_ICONS = [
  ...RANK_ICON_OPTIONS.map((icon) => [icon.key.replace(/_/g, " "), icon.path] as const),
  ...RANK_ICON_OPTIONS.map((icon) => [
    icon.key.replace(/^new_/, "").replace(/_/g, " "),
    icon.path,
  ] as const),
].sort(([a], [b]) => b.length - a.length);

export function getIconForRankName(name: string): string | null {
  const normalized = name.toLowerCase();
  return KNOWN_RANK_ICONS.find(([rankName]) => normalized.includes(rankName))?.[1] ?? null;
}

export function normalizeRankTiers(
  tiers: { name: string; minMmr: number; color: string; icon?: string | null }[]
): RankTier[] {
  const normalized = tiers
    .filter((tier) => tier.name.trim())
    .map((tier) => ({
      name: tier.name,
      minMmr: tier.minMmr,
      color: tier.color,
      icon: Object.hasOwn(tier, "icon") ? (tier.icon ?? null) : getIconForRankName(tier.name),
    }))
    .sort((a, b) => a.minMmr - b.minMmr);

  return normalized.length > 0 ? normalized : DEFAULT_RANK_TIERS;
}

export function getRankForMmr(mmr: number, tiers: RankTier[] = DEFAULT_RANK_TIERS): RankTier {
  const rankTiers = normalizeRankTiers(tiers);
  for (let i = rankTiers.length - 1; i >= 0; i--) {
    if (mmr >= rankTiers[i].minMmr) return rankTiers[i];
  }
  return rankTiers[0];
}

/** Index of a tier within the season's tiers, e.g. for promotion/demotion comparisons. */
export function getRankIndex(name: string, tiers: RankTier[] = DEFAULT_RANK_TIERS): number {
  return normalizeRankTiers(tiers).findIndex((t) => t.name === name);
}

/** A rank's color, lightened so that the dark ones stay readable as text. */
export function rankTextColor(color: string): string {
  return `color-mix(in srgb, ${color} 72%, white)`;
}
