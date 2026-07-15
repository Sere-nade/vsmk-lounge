import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function normalizeSearch(value: string | null): string {
  return String(value ?? "").trim().toLowerCase();
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const query = normalizeSearch(url.searchParams.get("q") ?? url.searchParams.get("player"));

  const players = await prisma.player.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  const matches = players
    .filter((player) => !query || player.name.toLowerCase().includes(query))
    .slice(0, 25);

  return Response.json({
    players: matches,
  });
}
