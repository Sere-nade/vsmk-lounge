import type { SeasonCategory } from "@/lib/season-categories";
import type { RankTier } from "@/lib/ranks";

export type PlacementRule = {
  rankName: string;
  minScore: number;
  maxScore: number | null;
  placementMmr: number | null;
};

type PlacementParticipant = {
  isSubstitute: boolean;
  score: number;
  subInRace: number | null;
  subOutRace: number | null;
};

export const DEFAULT_PLACEMENT_RANK_NAMES = [
  "iron",
  "copper",
  "bronze",
  "silver",
  "gold",
] as const;

const DEFAULT_RT_PLACEMENT_RULES: PlacementRule[] = [
  { rankName: "iron", minScore: 0, maxScore: 29, placementMmr: null },
  { rankName: "copper", minScore: 30, maxScore: 49, placementMmr: null },
  { rankName: "bronze", minScore: 50, maxScore: 79, placementMmr: null },
  { rankName: "silver", minScore: 80, maxScore: 99, placementMmr: null },
  { rankName: "gold", minScore: 100, maxScore: null, placementMmr: null },
];

const DEFAULT_NON_RT_PLACEMENT_RULES: PlacementRule[] = [
  { rankName: "iron", minScore: 0, maxScore: 29, placementMmr: null },
  { rankName: "bronze", minScore: 30, maxScore: 79, placementMmr: null },
  { rankName: "silver", minScore: 80, maxScore: 99, placementMmr: null },
  { rankName: "gold", minScore: 100, maxScore: null, placementMmr: null },
];

function compact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function defaultPlacementRulesForCategory(category: SeasonCategory): PlacementRule[] {
  return category === "RT"
    ? DEFAULT_RT_PLACEMENT_RULES.map((rule) => ({ ...rule }))
    : DEFAULT_NON_RT_PLACEMENT_RULES.map((rule) => ({ ...rule }));
}

export function normalizePlacementRankName(value: string, allowedRankNames?: string[]): string | null {
  const normalized = compact(value);
  if (!normalized) return null;

  if (allowedRankNames?.length) {
    return (
      allowedRankNames.find((rankName) => compact(rankName) === normalized) ??
      allowedRankNames.find((rankName) => compact(rankName).includes(normalized)) ??
      null
    );
  }

  return (
    DEFAULT_PLACEMENT_RANK_NAMES.find((rankName) => normalized.includes(rankName)) ?? value.trim()
  );
}

export function suggestedPlacementMmrForRank(rankName: string, rankTiers: RankTier[]): number | null {
  const sortedTiers = [...rankTiers].sort((a, b) => a.minMmr - b.minMmr);
  const normalizedRankName = compact(rankName);
  const exactRankIndex = sortedTiers.findIndex((tier) => compact(tier.name) === normalizedRankName);
  const rankIndex =
    exactRankIndex >= 0
      ? exactRankIndex
      : sortedTiers.findIndex((tier) => compact(tier.name).includes(normalizedRankName));
  if (rankIndex < 0) return null;

  const rankTier = sortedTiers[rankIndex];
  const nextTier = sortedTiers[rankIndex + 1];
  if (!nextTier) return rankTier.minMmr;

  return Math.round(rankTier.minMmr + (nextTier.minMmr - rankTier.minMmr) / 2);
}

function normalizedScoreForPlacement(
  participant: PlacementParticipant,
  raceCount: number
): number {
  const playedRaces = participant.isSubstitute
    ? Math.max(1, raceCount - (participant.subInRace ?? 1) + 1)
    : participant.subOutRace != null
      ? Math.max(1, participant.subOutRace)
      : Math.max(1, raceCount);

  return participant.score * (12 / playedRaces);
}

export function placementRankNameForScore(
  category: SeasonCategory,
  participant: PlacementParticipant,
  raceCount: number,
  placementRules = defaultPlacementRulesForCategory(category)
): string {
  const score = normalizedScoreForPlacement(participant, raceCount);
  const matchingRule = [...placementRules]
    .sort((a, b) => a.minScore - b.minScore)
    .find((rule) => score >= rule.minScore && (rule.maxScore == null || score <= rule.maxScore));

  if (matchingRule) return matchingRule.rankName;

  if (score <= 29) return "iron";
  if (category === "RT" && score <= 49) return "copper";
  if (score <= 79) return "bronze";
  if (score <= 99) return "silver";
  return "gold";
}

export function placementMmrForScore({
  category,
  fallbackMmr,
  participant,
  raceCount,
  rankTiers,
  placementRules,
}: {
  category: SeasonCategory;
  fallbackMmr: number;
  participant: PlacementParticipant;
  raceCount: number;
  rankTiers: RankTier[];
  placementRules?: PlacementRule[];
}): number {
  const score = normalizedScoreForPlacement(participant, raceCount);
  const matchingRule = [...(placementRules ?? defaultPlacementRulesForCategory(category))]
    .sort((a, b) => a.minScore - b.minScore)
    .find((rule) => score >= rule.minScore && (rule.maxScore == null || score <= rule.maxScore));
  if (matchingRule?.placementMmr != null) return matchingRule.placementMmr;

  const rankName =
    matchingRule?.rankName ?? placementRankNameForScore(category, participant, raceCount, placementRules);
  return suggestedPlacementMmrForRank(rankName, rankTiers) ?? fallbackMmr;
}
