import { generateHlorenziTableImage } from "@/lib/hlorenzi";
import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import { mogiTableTitle } from "@/lib/mogi-tier";
import { prisma } from "@/lib/prisma";

const beingMade = new Map<string, Promise<Uint8Array<ArrayBuffer> | null>>();

/** Automatic events are too many to make every image, so theirs is made on the first visit. */
async function makeAutomaticImage(mogiId: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const mogi = await prisma.mogi.findUnique({
    where: { id: mogiId, isAutomatic: true },
    select: { sourceText: true, playedAt: true, raceCount: true, tier: true, format: true },
  });
  if (!mogi?.sourceText) return null;
  try {
    const tableImage = await generateHlorenziTableImage(
      mogi.sourceText,
      mogi.playedAt,
      mogi.raceCount,
      mogiTableTitle(mogi.tier, MOGI_FORMAT_LABELS[mogi.format])
    );
    // An admin may have edited the event in the meantime, which makes its own image
    await prisma.mogi.updateMany({ where: { id: mogiId, tableImage: null }, data: { tableImage } });
    return tableImage;
  } catch (error) {
    console.error("Automatic event image failed", error);
    return null;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ mogiId: string }> }
) {
  const { mogiId } = await params;
  const mogi = await prisma.mogi.findUnique({
    where: { id: mogiId },
    select: { tableImage: true, isAutomatic: true },
  });

  let tableImage: Uint8Array | null | undefined = mogi?.tableImage;
  if (!tableImage && mogi?.isAutomatic) {
    let making = beingMade.get(mogiId);
    if (!making) {
      making = makeAutomaticImage(mogiId).finally(() => beingMade.delete(mogiId));
      beingMade.set(mogiId, making);
    }
    tableImage = await making;
  }
  if (!tableImage) {
    return new Response("Table image not found", { status: 404 });
  }

  return new Response(new Uint8Array(tableImage), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "Content-Disposition": `inline; filename="mogi-${mogiId}.png"`,
    },
  });
}
