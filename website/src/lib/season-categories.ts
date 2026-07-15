import { resolveSeasonParam, type SeasonUrlTarget } from "@/lib/season-urls";

export const SEASON_CATEGORIES = ["RT", "CT", "TT"] as const;

export type SeasonCategory = (typeof SEASON_CATEGORIES)[number];

export const SEASON_CATEGORY_CODES: Record<SeasonCategory, string> = {
  RT: "RR",
  CT: "CT",
  TT: "TT",
};

export const SEASON_CATEGORY_LABELS: Record<SeasonCategory, string> = {
  RT: "VSMK",
  CT: "Custom Tracks",
  TT: "Time Trial",
};

export type SeasonWithCategory = SeasonUrlTarget & {
  category: string;
  isActive: boolean;
};

export function normalizeSeasonCategory(value: unknown): SeasonCategory {
  const normalized = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (normalized === "RR") return "RT";
  return SEASON_CATEGORIES.includes(normalized as SeasonCategory)
    ? (normalized as SeasonCategory)
    : "RT";
}

export function seasonCategoryQueryValue(category: SeasonCategory): string {
  return SEASON_CATEGORY_CODES[category].toLowerCase();
}

export function categoryLabel(category: SeasonCategory): string {
  return SEASON_CATEGORY_CODES[category];
}

export function selectSeasonForCategory<TSeason extends SeasonWithCategory>(
  seasons: TSeason[],
  seasonParam?: string,
  categoryParam?: string
): {
  category: SeasonCategory;
  categorySeasons: TSeason[];
  selectedSeason: TSeason;
} | null {
  if (seasons.length === 0) return null;

  const hasCategoryParam =
    typeof categoryParam === "string" && categoryParam.trim().length > 0;
  const explicitSeason = hasCategoryParam ? undefined : resolveSeasonParam(seasons, seasonParam);
  const category = hasCategoryParam
    ? normalizeSeasonCategory(categoryParam)
    : explicitSeason
      ? normalizeSeasonCategory(explicitSeason.category)
      : normalizeSeasonCategory(categoryParam);
  const categorySeasons = seasons.filter(
    (season) => normalizeSeasonCategory(season.category) === category
  );
  const selectedSeason =
    (explicitSeason && normalizeSeasonCategory(explicitSeason.category) === category
      ? explicitSeason
      : resolveSeasonParam(categorySeasons, seasonParam)) ??
    categorySeasons.find((season) => season.isActive) ??
    categorySeasons[0];

  if (!selectedSeason) return null;
  return { category, categorySeasons, selectedSeason };
}
