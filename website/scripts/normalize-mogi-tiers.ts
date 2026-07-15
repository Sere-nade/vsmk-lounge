import "dotenv/config";

import { prisma } from "../src/lib/prisma";
import { normalizeMogiTier } from "../src/lib/mogi-tier";

const dryRun = process.argv.includes("--dry-run");
const UPDATE_BATCH_SIZE = 400;

type TierRow = { id: string; tier: string | null };
type TierChange = { id: string; before: string | null; after: string };

function changesFor(rows: TierRow[]): TierChange[] {
  return rows.flatMap((row) => {
    const after = normalizeMogiTier(row.tier);
    return row.tier === after ? [] : [{ id: row.id, before: row.tier, after }];
  });
}

function printSummary(label: string, changes: TierChange[]): void {
  const counts = new Map<string, number>();
  for (const change of changes) {
    const key = `${change.before?.trim() || "(blank)"} -> ${change.after}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  console.log(`${label}: ${changes.length} row${changes.length === 1 ? "" : "s"} to update.`);
  for (const [change, count] of [...counts.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`  ${change}: ${count}`);
  }
}

function groupedIds(changes: TierChange[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const change of changes) {
    const ids = groups.get(change.after) ?? [];
    ids.push(change.id);
    groups.set(change.after, ids);
  }
  return groups;
}

function batches<T>(values: T[]): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += UPDATE_BATCH_SIZE) {
    result.push(values.slice(index, index + UPDATE_BATCH_SIZE));
  }
  return result;
}

async function main() {
  const [mogis, submissions] = await Promise.all([
    prisma.mogi.findMany({ select: { id: true, tier: true } }),
    prisma.discordMogiSubmission.findMany({ select: { id: true, tier: true } }),
  ]);
  const mogiChanges = changesFor(mogis);
  const submissionChanges = changesFor(submissions);

  printSummary("Mogis", mogiChanges);
  printSummary("Discord submissions", submissionChanges);

  if (dryRun) {
    console.log("Dry run complete. No database rows were changed.");
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      for (const [tier, ids] of groupedIds(mogiChanges)) {
        for (const idBatch of batches(ids)) {
          await tx.mogi.updateMany({ where: { id: { in: idBatch } }, data: { tier } });
        }
      }
      for (const [tier, ids] of groupedIds(submissionChanges)) {
        for (const idBatch of batches(ids)) {
          await tx.discordMogiSubmission.updateMany({
            where: { id: { in: idBatch } },
            data: { tier },
          });
        }
      }
    },
    { timeout: 600000 }
  );

  console.log("Tier cleanup complete.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
