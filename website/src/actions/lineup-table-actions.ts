"use server";

import { createMogiAction } from "@/actions/mogi-actions";
import { ensurePlayersExistAction } from "@/actions/player-actions";
import { hasCurrentAdminAccount } from "@/lib/current-admin";
import { inferRaceCountFromScoreColumnCount } from "@/lib/mogi-format";
import { parseSubmittedMogiText } from "@/lib/trusted-mogi-create";
import { tierFromTableText } from "@/lib/mogi-tier";
import { prisma } from "@/lib/prisma";

export type SubmitLineupTableResult =
  | { status: "submitted"; mogiId: string }
  /** The same results are already on the site */
  | { status: "duplicate"; mogiId: string }
  /** These names aren't on the site. Submit again with `allowNewPlayers` to add them. */
  | { status: "new-players"; names: string[] }
  | { status: "error"; error: string };

/**
 * Saves a finished table of the Lineup page, like pasting it in the admin form and submitting it.
 * `previousMogiId` is the event this table was already saved as, if any.
 */
export async function submitLineupTableAction(input: {
  tableText: string;
  previousMogiId?: string | null;
  allowNewPlayers?: boolean;
}): Promise<SubmitLineupTableResult> {
  if (!(await hasCurrentAdminAccount())) {
    return { status: "error", error: "Log in as an admin, then try again." };
  }
  if (typeof input?.tableText !== "string" || input.tableText.length > 50000) {
    return { status: "error", error: "The table couldn't be read." };
  }

  const parsed = parseSubmittedMogiText(input.tableText);
  if ("error" in parsed) return { status: "error", error: parsed.error };
  const parsedPlayers = parsed.teams.flatMap((team) => team.players);

  const season = await prisma.season.findFirst({
    where: { category: "RT", isActive: true },
    select: { id: true },
  });
  if (!season) return { status: "error", error: "There's no active RR season." };

  // An event deleted by an admin can be submitted again
  if (typeof input.previousMogiId === "string") {
    const previous = await prisma.mogi.findUnique({
      where: { id: input.previousMogiId },
      select: { id: true },
    });
    if (previous) return { status: "duplicate", mogiId: previous.id };
  }

  const known = new Map(
    (await prisma.player.findMany({ select: { id: true, name: true } })).map((player) => [
      player.name.toLowerCase(),
      player.id,
    ])
  );
  const newNames = parsedPlayers
    .map((player) => player.name)
    .filter((name) => !known.has(name.toLowerCase()));
  if (newNames.length > 0) {
    if (input.allowNewPlayers !== true) return { status: "new-players", names: newNames };
  } else {
    // Also finds a table that was submitted from the admin form or another browser
    const same = await prisma.mogi.findFirst({
      where: {
        seasonId: season.id,
        AND: parsedPlayers.map((player) => ({
          teams: {
            some: {
              players: {
                some: {
                  playerId: known.get(player.name.toLowerCase()),
                  raceScores: player.scores.join("|"),
                },
              },
            },
          },
        })),
      },
      select: { id: true },
    });
    if (same) return { status: "duplicate", mogiId: same.id };
  }

  const players = await ensurePlayersExistAction(
    parsedPlayers.map((player) => player.name),
    season.id
  );
  const idByName = new Map(players.map((player) => [player.name.toLowerCase(), player.id]));
  const result = await createMogiAction({
    seasonId: season.id,
    format: parsed.format,
    playedAt: new Date().toISOString(),
    raceCount: inferRaceCountFromScoreColumnCount(parsedPlayers[0].scores.length),
    tier: tierFromTableText(input.tableText) ?? undefined,
    sourceText: input.tableText,
    teams: parsed.teams.map((team) => ({
      tag: team.tag || undefined,
      players: team.players.map((player) => ({
        playerId: idByName.get(player.name.toLowerCase())!,
        raceScores: player.scores,
      })),
    })),
  });
  return "error" in result
    ? { status: "error", error: result.error }
    : { status: "submitted", mogiId: result.mogiId };
}
