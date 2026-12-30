import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { siteUrlFromRequest, verifyDiscordBotSecret } from "@/lib/discord-bot-api";
import { generateMmrResultsImage } from "@/lib/mmr-results-image";
import { getMogiResultsData } from "@/lib/mogi-results-data";
import { categoryLabel, normalizeSeasonCategory } from "@/lib/season-categories";
import { createTrustedMogiFromPaste } from "@/lib/trusted-mogi-create";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ApproveRequestBody = {
  approvedByDiscordId?: unknown;
  penalties?: unknown;
};

type ApprovePenalty = {
  name: string;
  penalty: number;
};

function optionalString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function parsePenalties(value: unknown): { penalties: ApprovePenalty[] } | { error: string } {
  if (value == null) return { penalties: [] };
  if (!Array.isArray(value)) return { error: "Penalties must be a list." };
  if (value.length > 24) return { error: "Too many penalties on one mogi." };

  const penalties: ApprovePenalty[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") {
      return { error: "Each penalty must include a player name and amount." };
    }

    const name = optionalString((entry as { name?: unknown }).name, 100);
    const amount = Number((entry as { penalty?: unknown }).penalty);
    if (!name) return { error: "Each penalty needs a player name." };
    if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 100000) {
      return { error: `Penalty for "${name}" must be between -100000 and 100000, and cannot be 0.` };
    }

    penalties.push({ name, penalty: Math.abs(amount) });
  }

  return { penalties };
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ submissionId: string }> }
) {
  const unauthorized = verifyDiscordBotSecret(request);
  if (unauthorized) return unauthorized;

  const { submissionId } = await params;
  const body = (await request.json().catch(() => null)) as ApproveRequestBody | null;
  const approvedByDiscordId = optionalString(body?.approvedByDiscordId, 100);
  if (!approvedByDiscordId) {
    return NextResponse.json({ error: "Approver Discord ID is required." }, { status: 400 });
  }
  const parsedPenalties = parsePenalties(body?.penalties);
  if ("error" in parsedPenalties) {
    return NextResponse.json({ error: parsedPenalties.error }, { status: 400 });
  }

  const submission = await prisma.discordMogiSubmission.findUnique({
    where: { id: submissionId },
  });
  if (!submission) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  if (submission.status !== "PENDING") {
    return NextResponse.json(
      { error: `Submission is already ${submission.status.toLowerCase()}.` },
      { status: 400 }
    );
  }

  const activeSeason = await prisma.season.findFirst({
    where: { category: submission.seasonCategory, isActive: true },
    select: { id: true },
  });
  if (!activeSeason) {
    return NextResponse.json(
      {
        error: `No active ${categoryLabel(
          normalizeSeasonCategory(submission.seasonCategory)
        )} season found.`,
      },
      { status: 400 }
    );
  }

  const result = await createTrustedMogiFromPaste({
    seasonId: activeSeason.id,
    sourceText: submission.tableText,
    submittedByDiscordId: submission.submittedByDiscordId,
    raceCount: submission.raceCount,
    roomNumber: submission.roomNumber,
    tableImage: submission.tableImage,
    tier: submission.tier,
    notes: submission.notes,
    penalties: parsedPenalties.penalties,
  });

  if ("error" in result) {
    await prisma.discordMogiSubmission.update({
      where: { id: submission.id },
      data: { error: result.error },
    });
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  await prisma.discordMogiSubmission.update({
    where: { id: submission.id },
    data: {
      status: "APPROVED",
      approvedAt: new Date(),
      approvedByDiscordId,
      error: null,
      mogiId: result.mogiId,
    },
  });

  revalidatePath("/leaderboard");
  revalidatePath("/admin/mogis");
  revalidatePath("/admin/players");
  revalidatePath("/records");
  revalidatePath("/seasons");
  revalidatePath(`/seasons/${activeSeason.id}`);
  revalidatePath(`/mogis/${result.mogiId}`);

  const resultsData = await getMogiResultsData(result.mogiId);
  if (!resultsData) {
    return NextResponse.json({ error: "Created mogi, but could not load MMR results." }, { status: 500 });
  }

  let mmrImage: Uint8Array<ArrayBuffer>;
  try {
    mmrImage = await generateMmrResultsImage(resultsData);
  } catch (error) {
    console.error("Discord MMR table image generation failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Created mogi, but couldn't generate the MMR table: ${error.message}`
            : "Created mogi, but couldn't generate the MMR table.",
      },
      { status: 500 }
    );
  }

  const siteUrl = siteUrlFromRequest(request);
  const rankChanges = resultsData.teams
    .flatMap((team) => team.players)
    .filter((player) => player.tierChange)
    .map((player) => ({
      direction: player.tierChange,
      discordId: player.discordId,
      playerName: player.name,
      previousRankName: player.tierBeforeName,
      rankName: player.tierAfterName,
    }));

  return NextResponse.json({
    eventNumber: resultsData.eventNumber,
    format: result.format,
    mmrImageBase64: Buffer.from(mmrImage).toString("base64"),
    mogiId: result.mogiId,
    mogiUrl: `${siteUrl}/mogis/${result.mogiId}`,
    rankChanges,
    raceCount: resultsData.raceCount,
    roomNumber: submission.roomNumber,
    seasonCategory: submission.seasonCategory,
    tableImageBase64: Buffer.from(result.tableImage ?? []).toString("base64"),
    tier: resultsData.tierLabel,
  });
}
