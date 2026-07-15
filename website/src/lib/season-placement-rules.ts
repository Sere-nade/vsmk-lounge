import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  defaultPlacementRulesForCategory,
  normalizePlacementRankName,
  type PlacementRule,
} from "@/lib/placement-mmr";
import type { SeasonCategory } from "@/lib/season-categories";

type PlacementRuleClient = PrismaClient | Prisma.TransactionClient;
type RawExecutor = Pick<Prisma.TransactionClient, "$executeRaw">;

type PlacementRuleRow = {
  id: string;
  rankName: string;
  minScore: number;
  maxScore: number | null;
  placementMmr: number | null;
  position: number;
};

export async function getSeasonPlacementRules(
  client: PlacementRuleClient,
  seasonId: string,
  category: SeasonCategory
): Promise<PlacementRule[]> {
  const rows = await client.$queryRaw<PlacementRuleRow[]>`
    SELECT "id", "rankName", "minScore", "maxScore", "placementMmr", "position"
    FROM "SeasonPlacementRule"
    WHERE "seasonId" = ${seasonId}
    ORDER BY "position" ASC
  `;

  if (rows.length === 0) return defaultPlacementRulesForCategory(category);

  return rows
    .map((row) => {
      const rankName = normalizePlacementRankName(row.rankName);
      if (!rankName) return null;
      return {
        rankName,
        minScore: Number(row.minScore),
        maxScore: row.maxScore == null ? null : Number(row.maxScore),
        placementMmr: row.placementMmr == null ? null : Number(row.placementMmr),
      };
    })
    .filter((rule): rule is PlacementRule => Boolean(rule));
}

export async function replaceSeasonPlacementRules(
  tx: RawExecutor,
  seasonId: string,
  rules: PlacementRule[]
): Promise<void> {
  await tx.$executeRaw`
    DELETE FROM "SeasonPlacementRule"
    WHERE "seasonId" = ${seasonId}
  `;

  for (let position = 0; position < rules.length; position += 1) {
    const rule = rules[position];
    await tx.$executeRaw`
      INSERT INTO "SeasonPlacementRule" (
        "id",
        "seasonId",
        "rankName",
        "minScore",
        "maxScore",
        "placementMmr",
        "position",
        "createdAt",
        "updatedAt"
      )
      VALUES (
        ${`placement_rule_${seasonId}_${position}_${Date.now()}`},
        ${seasonId},
        ${rule.rankName},
        ${rule.minScore},
        ${rule.maxScore},
        ${rule.placementMmr},
        ${position},
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
    `;
  }
}
