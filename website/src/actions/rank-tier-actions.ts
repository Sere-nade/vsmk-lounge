"use server";

import { revalidatePath } from "next/cache";
import { hasCurrentAdminAccount } from "@/lib/current-admin";
import { MIN_MMR } from "@/lib/mmr-limits";
import { prisma } from "@/lib/prisma";
import { RANK_ICON_OPTIONS, type RankTier } from "@/lib/ranks";
import { replaceSeasonRankTiers } from "@/lib/season-rank-tiers";

export type RankTierFormState = { error?: string; success?: string } | undefined;

type PostedRankTier = {
  name?: unknown;
  minMmr?: unknown;
  color?: unknown;
  icon?: unknown;
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ALLOWED_ICON_PATHS = new Set<string>(RANK_ICON_OPTIONS.map((icon) => icon.path));

function parseRankTiers(value: FormDataEntryValue | null):
  | { tiers: RankTier[] }
  | { error: string } {
  if (typeof value !== "string") return { error: "Missing rank settings." };

  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return { error: "Rank settings could not be read." };
  }

  if (!Array.isArray(raw)) return { error: "Rank settings must be a list." };
  if (raw.length < 1) return { error: "Add at least one rank." };
  if (raw.length > 30) return { error: "Please keep seasons to 30 ranks or fewer." };

  const tiers = raw.map((item: unknown, index) => {
    const tier = item && typeof item === "object" ? (item as PostedRankTier) : {};
    const name = String(tier.name ?? "").trim();
    const minMmr = Number(tier.minMmr ?? 0);
    const color = String(tier.color ?? "").trim();
    const iconValue = typeof tier.icon === "string" ? tier.icon.trim() : "";
    const icon = iconValue || null;
    return { name, minMmr, color, icon, index };
  });

  for (const tier of tiers) {
    if (tier.name.length < 1 || tier.name.length > 40) {
      return { error: "Rank names must be 1-40 characters." };
    }
    if (!Number.isInteger(tier.minMmr) || tier.minMmr < MIN_MMR || tier.minMmr > 100000) {
      return { error: `${tier.name} needs a valid minimum MMR (${MIN_MMR} or higher).` };
    }
    if (!HEX_COLOR_RE.test(tier.color)) {
      return { error: `${tier.name} needs a valid color.` };
    }
    if (tier.icon !== null && !ALLOWED_ICON_PATHS.has(tier.icon)) {
      return { error: `${tier.name} needs a valid rank icon.` };
    }
  }

  const normalizedNames = new Set<string>();
  for (const tier of tiers) {
    const key = tier.name.toLowerCase();
    if (normalizedNames.has(key)) {
      return { error: `Duplicate rank name: ${tier.name}.` };
    }
    normalizedNames.add(key);
  }

  for (let i = 1; i < tiers.length; i++) {
    if (tiers[i].minMmr <= tiers[i - 1].minMmr) {
      return { error: "Minimum MMR values must increase from top to bottom." };
    }
  }

  return {
    tiers: tiers.map(({ name, minMmr, color, icon }) => ({ name, minMmr, color, icon })),
  };
}

export async function updateSeasonRankTiersAction(
  _prevState: RankTierFormState,
  formData: FormData
): Promise<RankTierFormState> {
  if (!(await hasCurrentAdminAccount())) {
    return { error: "Unauthorized." };
  }

  const seasonId = String(formData.get("seasonId") ?? "");
  if (!seasonId) return { error: "Season is required." };

  const parsed = parseRankTiers(formData.get("tiersJson"));
  if ("error" in parsed) return { error: parsed.error };

  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true },
  });
  if (!season) return { error: "Season not found." };

  await prisma.$transaction(async (tx) => {
    await replaceSeasonRankTiers(tx, seasonId, parsed.tiers);
  });

  revalidatePath("/admin/seasons");
  revalidatePath(`/admin/seasons/${seasonId}/ranks`);
  revalidatePath("/leaderboard");
  revalidatePath("/seasons");
  revalidatePath(`/seasons/${seasonId}`);

  return { success: "Season ranks saved." };
}
