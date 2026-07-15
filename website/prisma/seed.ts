import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { calculateMogiMmrChanges } from "../src/lib/mmr";
import { clampMmr } from "../src/lib/mmr-limits";
import { MOGI_FORMAT_SHAPE, MOGI_FORMATS, RACES_PER_MOGI } from "../src/lib/mogi-format";
import { DEFAULT_RANK_TIERS } from "../src/lib/ranks";
import type { MogiFormat } from "../src/generated/prisma/enums";

const PLAYER_NAMES = [
  "Redshell Rick", "Bananaboy", "Turbo Toadette", "Shy Guy Shadow", "Koopa King",
  "Boost Bandit", "Star Power Steve", "Drift Diva", "Blue Shell Blues", "Mushroom Mike",
  "Lightning Larry", "Coin Collector", "Wario Whisperer", "Peachy Keen", "Rainbow Roader",
  "Item Box Izzy", "Podium Paula", "Skid Marc", "Slipstream Sal", "Baby Blue Bomber",
];

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandomDistinct<T>(pool: T[], count: number): T[] {
  const copy = [...pool];
  const picked: T[] = [];
  for (let i = 0; i < count; i++) {
    const idx = randomInt(0, copy.length - 1);
    picked.push(copy[idx]);
    copy.splice(idx, 1);
  }
  return picked;
}

/** Random per-race scores, mildly biased by skill rank (0 = highest mmr among the 12). */
function randomRaceScores(skillRank: number): number[] {
  const base = 40 - skillRank * 2;
  return Array.from({ length: RACES_PER_MOGI }, () =>
    Math.max(1, Math.round(base + (Math.random() * 16 - 8)))
  );
}

async function main() {
  console.log("Clearing existing data...");
  await prisma.mogiPlayer.deleteMany();
  await prisma.mogiTeam.deleteMany();
  await prisma.mogi.deleteMany();
  await prisma.player.deleteMany();
  await prisma.season.deleteMany();

  console.log("Creating season...");
  const season = await prisma.season.create({
    data: {
      name: "Season 1",
      startDate: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
      isActive: true,
      startingMmr: 1000,
    },
  });
  await prisma.seasonRankTier.createMany({
    data: DEFAULT_RANK_TIERS.map((tier, position) => ({
      seasonId: season.id,
      name: tier.name,
      minMmr: tier.minMmr,
      color: tier.color,
      position,
    })),
  });

  console.log("Creating players...");
  const players = [];
  for (const name of PLAYER_NAMES) {
    const startingMmr = randomInt(800, 4500);
    const player = await prisma.player.create({
      data: { name, mmr: startingMmr, peakMmr: startingMmr },
    });
    players.push(player);
  }

  // in-memory mmr tracker, mirrors what's committed to the DB as mogis are processed
  const mmrByPlayerId = new Map(players.map((p) => [p.id, p.mmr]));

  console.log("Simulating mogi history...");
  const mogiCount = 40;
  const now = Date.now();

  for (let i = 0; i < mogiCount; i++) {
    const format = MOGI_FORMATS[randomInt(0, MOGI_FORMATS.length - 1)] as MogiFormat;
    const shape = MOGI_FORMAT_SHAPE[format];
    const participants = pickRandomDistinct(players, 12);
    // Spread playedAt monotonically across the last ~55 days, in the same order mogis
    // are processed, so mmrBefore/mmrAfter progression matches chronological order.
    const dayOffset = (mogiCount - i) * (55 / mogiCount) + randomInt(0, 1);
    const playedAt = new Date(now - dayOffset * 24 * 60 * 60 * 1000);

    const sortedBySkill = [...participants].sort(
      (a, b) => mmrByPlayerId.get(b.id)! - mmrByPlayerId.get(a.id)!
    );

    const teams = Array.from({ length: shape.teamCount }, (_, teamIndex) => {
      const members = participants.slice(
        teamIndex * shape.teamSize,
        (teamIndex + 1) * shape.teamSize
      );
      const memberScores = members.map((p) => {
        const skillRank = sortedBySkill.findIndex((s) => s.id === p.id);
        const raceScores = randomRaceScores(skillRank);
        return { player: p, raceScores, score: raceScores.reduce((s, v) => s + v, 0) };
      });
      const score = memberScores.reduce((s, m) => s + m.score, 0);
      const avgMmr = members.reduce((s, p) => s + mmrByPlayerId.get(p.id)!, 0) / members.length;
      return { memberScores, score, avgMmr };
    });

    const changes = calculateMogiMmrChanges(teams.map((t) => ({ avgMmr: t.avgMmr, score: t.score })));

    const scoreOrder = teams
      .map((t, index) => ({ index, score: t.score }))
      .sort((a, b) => b.score - a.score);
    const rankByIndex = new Map<number, number>();
    const tiedByIndex = new Map<number, boolean>();
    for (const entry of scoreOrder) {
      const rank = scoreOrder.findIndex((e) => e.score === entry.score) + 1;
      const tiedCount = scoreOrder.filter((e) => e.score === entry.score).length;
      rankByIndex.set(entry.index, rank);
      tiedByIndex.set(entry.index, tiedCount > 1);
    }

    const mogi = await prisma.mogi.create({
      data: { seasonId: season.id, format, playedAt },
    });

    for (let teamIndex = 0; teamIndex < teams.length; teamIndex++) {
      const team = teams[teamIndex];
      const change = changes[teamIndex];
      const mogiTeam = await prisma.mogiTeam.create({
        data: {
          mogiId: mogi.id,
          score: team.score,
          rank: rankByIndex.get(teamIndex)!,
          isTied: tiedByIndex.get(teamIndex)!,
        },
      });
      for (const member of team.memberScores) {
        const mmrBefore = mmrByPlayerId.get(member.player.id)!;
        const mmrAfter = clampMmr(mmrBefore + change);
        const mmrChange = mmrAfter - mmrBefore;
        mmrByPlayerId.set(member.player.id, mmrAfter);

        await prisma.mogiPlayer.create({
          data: {
            mogiTeamId: mogiTeam.id,
            playerId: member.player.id,
            raceScores: member.raceScores.join("|"),
            score: member.score,
            mmrBefore,
            mmrAfter,
            mmrChange,
          },
        });
        const current = await prisma.player.findUniqueOrThrow({
          where: { id: member.player.id },
        });
        await prisma.player.update({
          where: { id: member.player.id },
          data: { mmr: mmrAfter, peakMmr: Math.max(mmrAfter, current.peakMmr) },
        });
      }
    }
  }

  console.log(`Seeded 1 season, ${players.length} players, ${mogiCount} mogis.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
