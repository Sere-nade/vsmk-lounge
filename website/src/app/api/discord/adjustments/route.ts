import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { siteUrlFromRequest, verifyDiscordBotSecret } from "@/lib/discord-bot-api";
import { playerProfilePath } from "@/lib/player-urls";
import {
  getSeasonBaseMmrByPlayerId,
  recalculateSeasonMmr,
} from "@/lib/recalculate-season-mmr";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
} from "@/lib/season-categories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AdjustmentRequestBody = {
  adjustedByDiscordId?: unknown;
  amount?: unknown;
  category?: unknown;
  ladder?: unknown;
  playerId?: unknown;
  playerName?: unknown;
  reason?: unknown;
};

function optionalString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function parseAdjustmentAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!/^[+-]?\d+$/.test(trimmed)) return null;

  const amount = Number(trimmed);
  return Number.isSafeInteger(amount) ? amount : null;
}

async function resolvePlayer(playerId: string | null, playerName: string | null) {
  if (playerId) {
    return prisma.player.findUnique({
      where: { id: playerId },
      select: { id: true, name: true },
    });
  }

  if (!playerName) return null;

  const players = await prisma.player.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const normalizedName = playerName.toLowerCase();
  const exact = players.find((player) => player.name.toLowerCase() === normalizedName);
  if (exact) return exact;

  const partialMatches = players.filter((player) =>
    player.name.toLowerCase().includes(normalizedName)
  );
  return partialMatches.length === 1 ? partialMatches[0] : null;
}

export async function POST(request: Request) {
  const unauthorized = verifyDiscordBotSecret(request);
  if (unauthorized) return unauthorized;

  const body = (await request.json().catch(() => null)) as AdjustmentRequestBody | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const adjustedByDiscordId = optionalString(body.adjustedByDiscordId, 100);
  if (!adjustedByDiscordId) {
    return NextResponse.json({ error: "Updater Discord ID is required." }, { status: 400 });
  }

  const amount = parseAdjustmentAmount(body.amount);
  if (amount == null || amount === 0 || Math.abs(amount) > 100000) {
    return NextResponse.json(
      { error: "Adjustment amount must be +1 to +100000 or -1 to -100000." },
      { status: 400 }
    );
  }

  const playerId = optionalString(body.playerId, 100);
  const playerName = optionalString(body.playerName, 100);
  const player = await resolvePlayer(playerId, playerName);
  if (!player) {
    return NextResponse.json(
      { error: "Player not found. Use the exact leaderboard name if multiple players match." },
      { status: 404 }
    );
  }

  const category = normalizeSeasonCategory(body.category ?? body.ladder);
  const activeSeason = await prisma.season.findFirst({
    where: { category, isActive: true },
    select: { id: true, name: true, startingMmr: true },
  });
  if (!activeSeason) {
    return NextResponse.json(
      { error: `No active ${categoryLabel(category)} season found.` },
      { status: 400 }
    );
  }

  const reason =
    optionalString(body.reason, 500) ??
    `${amount > 0 ? "Discord adjustment" : "Discord penalty"} by ${adjustedByDiscordId}`;

  let adjustmentId: string;
  try {
    await prisma.$transaction(
      async (tx) => {
        const baseMmrByPlayerId = await getSeasonBaseMmrByPlayerId(tx, activeSeason.id);
        if (!baseMmrByPlayerId.has(player.id)) {
          baseMmrByPlayerId.set(player.id, activeSeason.startingMmr);
        }

        const adjustment = await tx.mmrAdjustment.create({
          data: {
            seasonId: activeSeason.id,
            playerId: player.id,
            amount,
            mmrBefore: 0,
            mmrAfter: 0,
            reason,
          },
          select: { id: true },
        });
        adjustmentId = adjustment.id;

        await recalculateSeasonMmr(tx, activeSeason.id, baseMmrByPlayerId);
      },
      { timeout: 120000 }
    );
  } catch (error) {
    console.error("Discord MMR adjustment failed", error);
    return NextResponse.json({ error: "Could not add the MMR adjustment." }, { status: 500 });
  }

  const adjustment = await prisma.mmrAdjustment.findUnique({
    where: { id: adjustmentId! },
    select: { amount: true, mmrAfter: true, mmrBefore: true },
  });
  if (!adjustment) {
    return NextResponse.json(
      { error: "Adjustment was created, but could not be loaded." },
      { status: 500 }
    );
  }

  revalidatePath("/admin/players");
  revalidatePath(`/admin/players/${player.id}/edit`);
  revalidatePath("/leaderboard");
  revalidatePath("/stats");
  revalidatePath(`/players/${player.id}`);
  revalidatePath(playerProfilePath(player));
  revalidatePath(`/seasons/${activeSeason.id}`);

  const siteUrl = siteUrlFromRequest(request);
  return NextResponse.json({
    adjustmentId: adjustmentId!,
    amount: adjustment.amount,
    mmrAfter: adjustment.mmrAfter,
    mmrBefore: adjustment.mmrBefore,
    playerId: player.id,
    playerName: player.name,
    playerUrl: `${siteUrl}${playerProfilePath(player)}?category=${seasonCategoryQueryValue(category)}`,
    seasonCategory: category,
    seasonId: activeSeason.id,
    seasonName: activeSeason.name,
  });
}
