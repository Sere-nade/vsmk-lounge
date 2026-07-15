import "dotenv/config";

import { prisma } from "../src/lib/prisma";
import {
  getSeasonBaseMmrByPlayerId,
  recalculateSeasonMmr,
} from "../src/lib/recalculate-season-mmr";

async function main() {
  const seasons = await prisma.season.findMany({
    orderBy: [{ category: "asc" }, { startDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    select: { category: true, id: true, name: true },
  });

  for (const season of seasons) {
    await prisma.$transaction(
      async (tx) => {
        const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, season.id);
        await recalculateSeasonMmr(tx, season.id, baseMmrByPlayerId);
      },
      { timeout: 600000 }
    );
    console.log(`Recalculated ${season.category} - ${season.name}`);
  }

  console.log(`Done. Recalculated ${seasons.length} season${seasons.length === 1 ? "" : "s"}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
