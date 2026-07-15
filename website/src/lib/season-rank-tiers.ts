import "server-only";

import { prisma } from "@/lib/prisma";
import { DEFAULT_RANK_TIERS, normalizeRankTiers, type RankTier } from "@/lib/ranks";
import type { Prisma } from "@/generated/prisma/client";

type RankTierRow = {
  id: string;
  name: string;
  minMmr: number;
  color: string;
  icon: string | null;
  position: number;
};

type RawExecutor = Pick<Prisma.TransactionClient, "$executeRaw">;

export async function getSeasonRankTiers(seasonId: string): Promise<RankTier[]> {
  const rows = await prisma.$queryRaw<RankTierRow[]>`
    SELECT "id", "name", "minMmr", "color", "icon", "position"
    FROM "SeasonRankTier"
    WHERE "seasonId" = ${seasonId}
    ORDER BY "position" ASC
  `;

  return normalizeRankTiers(rows.length > 0 ? rows : DEFAULT_RANK_TIERS);
}

export async function replaceSeasonRankTiers(
  tx: RawExecutor,
  seasonId: string,
  tiers: RankTier[]
): Promise<void> {
  await tx.$executeRaw`
    DELETE FROM "SeasonRankTier"
    WHERE "seasonId" = ${seasonId}
  `;

  for (let position = 0; position < tiers.length; position++) {
    const tier = tiers[position];
    await tx.$executeRaw`
      INSERT INTO "SeasonRankTier" (
        "id",
        "seasonId",
        "name",
        "minMmr",
        "color",
        "icon",
        "position",
        "createdAt",
        "updatedAt"
      )
      VALUES (
        ${`rank_${seasonId}_${position}_${Date.now()}`},
        ${seasonId},
        ${tier.name},
        ${tier.minMmr},
        ${tier.color},
        ${tier.icon ?? null},
        ${position},
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
    `;
  }
}
