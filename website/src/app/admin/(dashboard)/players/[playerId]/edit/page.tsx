import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { MmrAdjustmentForm } from "@/components/admin/mmr-adjustment-form";
import { MmrAdjustmentManager } from "@/components/admin/mmr-adjustment-manager";
import { PlayerForm } from "@/components/admin/player-form";
import { SeasonCategoryTabs } from "@/components/season-category-tabs";
import {
  addPlayerMmrAdjustmentAction,
  deletePlayerMmrAdjustmentAction,
  updatePlayerAction,
  updatePlayerMmrAdjustmentAction,
} from "@/actions/player-actions";
import {
  categoryLabel,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
} from "@/lib/season-categories";

export default async function EditPlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ playerId: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  const { playerId } = await params;
  const { category: categoryParam } = await searchParams;
  const category = normalizeSeasonCategory(categoryParam);
  const categoryQuery = seasonCategoryQueryValue(category);
  const player = await prisma.player.findUnique({ where: { id: playerId } });
  if (!player) notFound();

  const activeSeason = await prisma.season.findFirst({
    where: { category, isActive: true },
  });
  const activeSeasonPlacement = activeSeason
    ? await prisma.playerSeasonPlacement.findUnique({
        where: { seasonId_playerId: { seasonId: activeSeason.id, playerId } },
        select: { mmr: true },
      })
    : null;
  const firstActiveSeasonMogi = activeSeason
    ? await prisma.mogiPlayer.findFirst({
        where: { playerId, mogiTeam: { mogi: { seasonId: activeSeason.id } } },
        orderBy: [
          { mogiTeam: { mogi: { playedAt: "asc" } } },
          { mogiTeam: { mogi: { createdAt: "asc" } } },
        ],
        select: {
          mmrBefore: true,
          mogiTeam: {
            select: {
              mogi: { select: { playedAt: true } },
            },
          },
        },
      })
    : null;
  const firstActiveSeasonAdjustment = activeSeason
    ? await prisma.mmrAdjustment.findFirst({
        where: { playerId, seasonId: activeSeason.id },
        orderBy: [{ adjustedAt: "asc" }, { createdAt: "asc" }],
      })
    : null;
  const adjustments = activeSeason
    ? await prisma.mmrAdjustment.findMany({
        where: { playerId, seasonId: activeSeason.id },
        orderBy: [{ adjustedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          adjustedAt: true,
          amount: true,
          mmrBefore: true,
          mmrAfter: true,
          reason: true,
        },
      })
    : [];
  const mogiFirstAt = firstActiveSeasonMogi?.mogiTeam?.mogi.playedAt.getTime();
  const adjustmentFirstAt = firstActiveSeasonAdjustment?.adjustedAt.getTime();
  const firstRecordedMmr =
    firstActiveSeasonMogi &&
    firstActiveSeasonAdjustment &&
    mogiFirstAt != null &&
    adjustmentFirstAt != null
      ? mogiFirstAt <= adjustmentFirstAt
        ? firstActiveSeasonMogi.mmrBefore
        : firstActiveSeasonAdjustment.mmrBefore
      : (firstActiveSeasonMogi?.mmrBefore ?? firstActiveSeasonAdjustment?.mmrBefore);
  const placementMmr =
    activeSeasonPlacement?.mmr ?? firstRecordedMmr ?? activeSeason?.startingMmr ?? player.mmr;
  const boundAction = updatePlayerAction.bind(null, playerId);
  const boundAdjustmentAction = addPlayerMmrAdjustmentAction.bind(null, playerId);

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Edit {player.name}</h1>
      <SeasonCategoryTabs
        basePath={`/admin/players/${playerId}/edit`}
        currentCategory={category}
      />
      <p className="mb-6 text-sm text-zinc-500">
        Editing placement and adjustments for {categoryLabel(category)}.
      </p>
      <PlayerForm
        action={boundAction}
        category={categoryQuery}
        initial={{
          name: player.name,
          discordId: player.discordId,
          countryCode: player.countryCode,
          mmr: placementMmr,
        }}
        hasPlayed={firstActiveSeasonMogi != null || firstActiveSeasonAdjustment != null}
      />
      {activeSeason ? (
        <>
          <MmrAdjustmentForm
            action={boundAdjustmentAction}
            activeSeasonName={activeSeason.name}
            category={categoryQuery}
          />
          <MmrAdjustmentManager
            adjustments={adjustments.map((adjustment) => ({
              ...adjustment,
              adjustedAt: adjustment.adjustedAt.toISOString(),
            }))}
            deleteAction={deletePlayerMmrAdjustmentAction}
            updateAction={updatePlayerMmrAdjustmentAction}
          />
        </>
      ) : (
        <p className="mt-8 text-sm text-zinc-500">
          Activate a {categoryLabel(category)} season before adding MMR adjustments.
        </p>
      )}
    </div>
  );
}
