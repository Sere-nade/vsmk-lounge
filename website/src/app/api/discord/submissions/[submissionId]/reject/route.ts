import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyDiscordBotSecret } from "@/lib/discord-bot-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RejectRequestBody = {
  reason?: unknown;
  rejectedByDiscordId?: unknown;
};

function optionalString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ submissionId: string }> }
) {
  const unauthorized = verifyDiscordBotSecret(request);
  if (unauthorized) return unauthorized;

  const { submissionId } = await params;
  const body = (await request.json().catch(() => null)) as RejectRequestBody | null;
  const rejectedByDiscordId = optionalString(body?.rejectedByDiscordId, 100);
  if (!rejectedByDiscordId) {
    return NextResponse.json({ error: "Rejecter Discord ID is required." }, { status: 400 });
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

  const reason = optionalString(body?.reason, 500);
  await prisma.discordMogiSubmission.update({
    where: { id: submission.id },
    data: {
      status: "REJECTED",
      rejectedAt: new Date(),
      rejectedByDiscordId,
      error: reason,
    },
  });

  return NextResponse.json({ success: true });
}
