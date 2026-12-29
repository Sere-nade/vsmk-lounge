"use server";

import { revalidatePath } from "next/cache";
import { hasCurrentAdminAccount } from "@/lib/current-admin";
import { isSkinKey, MKPC_URL, type MkpcSkin } from "@/lib/mkpc-skins";
import { prisma } from "@/lib/prisma";

const MAX_RESULTS = 60;

/** Searches the characters shared on Mario Kart PC, most played first. */
export async function searchSkinsAction(
  name: string
): Promise<{ skins: MkpcSkin[] } | { error: string }> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };
  const query = name.trim().slice(0, 50);
  if (!query) return { skins: [] };

  try {
    const response = await fetch(`${MKPC_URL}/api/getPersosList.php`, {
      method: "POST",
      body: new URLSearchParams({ page: "0", sort: "playcount", name: query }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`MKPC answered ${response.status}`);
    const { list } = (await response.json()) as { list: [unknown[], unknown][] };
    const skins = list.map(([character]) => ({
      key: String(character[1]),
      name: String(character[2] ?? "").trim(),
      author: String(character[3] ?? "").trim(),
    }));
    const exact = (skin: MkpcSkin) => skin.name.toLowerCase() === query.toLowerCase();
    return {
      skins: [...skins.filter(exact), ...skins.filter((skin) => !exact(skin))].slice(0, MAX_RESULTS),
    };
  } catch (error) {
    console.error("MKPC character search failed", error);
    return { error: "Mario Kart PC didn't answer. Try again in a moment." };
  }
}

export async function setSkinAction(
  playerId: string,
  skin: string | null
): Promise<{ error?: string }> {
  if (!(await hasCurrentAdminAccount())) return { error: "Unauthorized." };
  if (skin !== null && !isSkinKey(skin)) return { error: "That skin isn't valid." };
  const { count } = await prisma.player.updateMany({
    where: { id: playerId },
    data: { mkpcSkin: skin },
  });
  if (count === 0) return { error: "Player not found." };
  revalidatePath("/admin/skins");
  revalidatePath("/lineup");
  return {};
}
