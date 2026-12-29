import { NextResponse } from "next/server";
import { generateHlorenziTableImage } from "@/lib/hlorenzi";
import { prisma } from "@/lib/prisma";
import { DEFAULT_RACE_COUNT, MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import { categoryLabel, normalizeSeasonCategory } from "@/lib/season-categories";
import { parseSubmittedMogiText } from "@/lib/trusted-mogi-create";
import { verifyDiscordBotSecret } from "@/lib/discord-bot-api";
import { mogiTableTitle, normalizeMogiTier, tierFromTableText } from "@/lib/mogi-tier";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SubmissionRequestBody = {
  category?: unknown;
  ladder?: unknown;
  notes?: unknown;
  raceCount?: unknown;
  roomNumber?: unknown;
  sourceText?: unknown;
  submittedByDiscordId?: unknown;
  submittedFromChannelId?: unknown;
  tier?: unknown;
};

function optionalString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export async function POST(request: Request) {
  const unauthorized = verifyDiscordBotSecret(request);
  if (unauthorized) return unauthorized;

  const body = (await request.json().catch(() => null)) as SubmissionRequestBody | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const sourceText = optionalString(body.sourceText, 50000);
  const submittedByDiscordId = optionalString(body.submittedByDiscordId, 100);
  if (!sourceText) return NextResponse.json({ error: "Paste text is required." }, { status: 400 });
  if (!submittedByDiscordId) {
    return NextResponse.json({ error: "Submitter Discord ID is required." }, { status: 400 });
  }

  const raceCount = Number(body.raceCount ?? DEFAULT_RACE_COUNT);
  if (!Number.isInteger(raceCount) || raceCount < 1 || raceCount > 99) {
    return NextResponse.json({ error: "Race count must be between 1 and 99." }, { status: 400 });
  }
  const roomNumberRaw = body.roomNumber == null || body.roomNumber === "" ? null : Number(body.roomNumber);
  const roomNumber = Number.isInteger(roomNumberRaw) ? roomNumberRaw : null;

  const parsed = parseSubmittedMogiText(sourceText);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const seasonCategory = normalizeSeasonCategory(body.category ?? body.ladder);
  const activeSeason = await prisma.season.findFirst({
    where: { category: seasonCategory, isActive: true },
    select: { id: true },
  });
  if (!activeSeason) {
    return NextResponse.json(
      { error: `No active ${categoryLabel(seasonCategory)} season found.` },
      { status: 400 }
    );
  }

  const tier = normalizeMogiTier(optionalString(body.tier, 50) ?? tierFromTableText(sourceText));
  let tableImage: Uint8Array<ArrayBuffer>;
  try {
    tableImage = await generateHlorenziTableImage(
      sourceText,
      new Date(),
      raceCount,
      mogiTableTitle(tier, MOGI_FORMAT_LABELS[parsed.format])
    );
  } catch (error) {
    console.error("Discord submission preview generation failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Couldn't generate the Hlorenzi table: ${error.message}`
            : "Couldn't generate the Hlorenzi table.",
      },
      { status: 400 }
    );
  }

  const eventNumber = (await prisma.mogi.count({ where: { seasonId: activeSeason.id } })) + 1;

  const submission = await prisma.discordMogiSubmission.create({
    data: {
      status: "PENDING",
      seasonCategory,
      submittedByDiscordId,
      submittedFromChannelId: optionalString(body.submittedFromChannelId, 100),
      tableText: sourceText,
      tableImage,
      tier,
      raceCount,
      roomNumber,
      notes: optionalString(body.notes, 500),
    },
  });

  return NextResponse.json({
    eventNumber,
    format: parsed.format,
    raceCount,
    roomNumber: submission.roomNumber,
    seasonCategory,
    submissionId: submission.id,
    tableImageBase64: Buffer.from(tableImage).toString("base64"),
    tier: submission.tier,
  });
}
