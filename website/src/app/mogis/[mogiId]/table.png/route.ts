import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ mogiId: string }> }
) {
  const { mogiId } = await params;
  const mogi = await prisma.mogi.findUnique({
    where: { id: mogiId },
    select: { tableImage: true },
  });

  if (!mogi?.tableImage) {
    return new Response("Table image not found", { status: 404 });
  }

  return new Response(new Uint8Array(mogi.tableImage), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "Content-Disposition": `inline; filename="mogi-${mogiId}.png"`,
    },
  });
}
