"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import {
  deleteNeverPlayedPlayersAction,
  deletePlayerFromSeasonAction,
  renamePlayerAction,
  setPlayerActiveAction,
  type NeverPlayedPlayersDeleteFormState,
  type PlayerRenameFormState,
  type PlayerSeasonDeleteFormState,
} from "@/actions/player-actions";

type AdminPlayer = {
  id: string;
  name: string;
  mmr: number;
  isActive: boolean;
  seasonMogiCount: number;
  totalMogiCount: number;
};

function NeverPlayedPlayersCleanupForm({ count }: { count: number }) {
  const [state, formAction, pending] = useActionState<
    NeverPlayedPlayersDeleteFormState,
    FormData
  >(deleteNeverPlayedPlayersAction, undefined);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (count === 0) return;
        const confirmed = window.confirm(
          `Remove ${count} player${count === 1 ? "" : "s"} who never played a mogi?\n\nThis deletes unused player accounts and their empty placements/adjustments. Players with any mogi history in RR, CT, or TT are kept.`
        );
        if (!confirmed) event.preventDefault();
      }}
      className="flex flex-col items-start gap-1 sm:items-end"
    >
      <button
        type="submit"
        disabled={pending || count === 0}
        className="rounded-md border border-rose-500 px-3 py-2 text-sm font-semibold text-rose-500 hover:bg-rose-950/20 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Removing..." : `Remove never-played players (${count})`}
      </button>
      {state?.error && <span className="text-xs text-rose-500">{state.error}</span>}
      {state?.success && <span className="text-xs text-emerald-500">{state.success}</span>}
    </form>
  );
}

function PlayerRenameForm({ player, players }: { player: AdminPlayer; players: AdminPlayer[] }) {
  const action = renamePlayerAction.bind(null, player.id);
  const [state, formAction, pending] = useActionState<PlayerRenameFormState, FormData>(
    action,
    undefined
  );

  return (
    <form
      action={formAction}
      className="flex min-w-[260px] flex-wrap items-center gap-2"
      onSubmit={(event) => {
        const form = event.currentTarget;
        const nameInput = form.elements.namedItem("name");
        const mergeInput = form.elements.namedItem("mergeConfirmed");
        if (!(nameInput instanceof HTMLInputElement)) return;
        if (!(mergeInput instanceof HTMLInputElement)) return;

        mergeInput.value = "";
        const requestedName = nameInput.value.trim().toLowerCase();
        if (!requestedName || requestedName === player.name.trim().toLowerCase()) return;

        const mergeTarget = players.find(
          (candidate) =>
            candidate.id !== player.id &&
            candidate.name.trim().toLowerCase() === requestedName
        );
        if (!mergeTarget) return;

        const confirmed = window.confirm(
          `${mergeTarget.name} already exists.\n\nDo you want to merge ${player.name} into ${mergeTarget.name}?\n\n${player.name}: ${player.totalMogiCount} event${player.totalMogiCount === 1 ? "" : "s"}\n${mergeTarget.name}: ${mergeTarget.totalMogiCount} event${mergeTarget.totalMogiCount === 1 ? "" : "s"}\n\nAfter merging, ${mergeTarget.name} will keep the combined history and the affected seasons will be recalculated.`
        );
        if (!confirmed) {
          event.preventDefault();
          return;
        }

        mergeInput.value = "1";
      }}
    >
      <input type="hidden" name="mergeConfirmed" value="" />
      <input
        name="name"
        defaultValue={player.name}
        maxLength={50}
        required
        className="w-40 rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        aria-label={`Rename ${player.name}`}
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-zinc-300 px-2 py-1 text-xs font-semibold hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
      >
        {pending ? "Renaming..." : "Rename"}
      </button>
      {state?.error && <span className="basis-full text-xs text-rose-500">{state.error}</span>}
      {state?.success && (
        <span className="basis-full text-xs text-emerald-500">{state.success}</span>
      )}
    </form>
  );
}

function PlayerSeasonDeleteForm({
  player,
  seasonId,
}: {
  player: AdminPlayer;
  seasonId: string | null;
}) {
  const action = deletePlayerFromSeasonAction.bind(null, player.id, seasonId ?? "");
  const [state, formAction, pending] = useActionState<PlayerSeasonDeleteFormState, FormData>(
    action,
    undefined
  );

  if (!seasonId) return null;
  if (player.seasonMogiCount > 0) {
    return (
      <span
        className="text-xs text-zinc-500"
        title="This player has mogis in the selected season, so they cannot be deleted safely."
      >
        Played mogis
      </span>
    );
  }

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        const confirmed = window.confirm(
          `Delete ${player.name} from this season?\n\nThis is only allowed because they have no mogis in the selected season. If they have history elsewhere, that history will be kept.`
        );
        if (!confirmed) event.preventDefault();
      }}
      className="flex flex-col items-end gap-1"
    >
      <button
        type="submit"
        disabled={pending}
        className="text-rose-500 hover:underline disabled:opacity-50"
      >
        {pending ? "Deleting..." : "Delete"}
      </button>
      {state?.error && (
        <span className="max-w-48 text-right text-xs text-rose-500">{state.error}</span>
      )}
      {state?.success && (
        <span className="max-w-48 text-right text-xs text-emerald-500">{state.success}</span>
      )}
    </form>
  );
}

export function AdminPlayerList({
  players,
  category,
  activeSeasonId,
}: {
  players: AdminPlayer[];
  category?: string;
  activeSeasonId?: string | null;
}) {
  const [search, setSearch] = useState("");
  const normalizedSearch = search.trim().toLowerCase();

  const filteredPlayers = useMemo(() => {
    return players
      .filter((player) =>
        normalizedSearch ? player.name.toLowerCase().includes(normalizedSearch) : true
      )
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [normalizedSearch, players]);
  const neverPlayedCount = useMemo(
    () => players.filter((player) => player.totalMogiCount === 0).length,
    [players]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <label className="block w-full max-w-md text-sm">
          <span className="text-zinc-500">Search player</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Type a player name..."
            className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none transition-colors focus:border-[#09c] dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
        <p className="text-sm text-zinc-500">
          Showing {filteredPlayers.length} / {players.length} players
        </p>
      </div>
      <div className="flex justify-end">
        <NeverPlayedPlayersCleanupForm count={neverPlayedCount} />
      </div>

      <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50 text-left text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              <th className="py-2 pl-4 pr-4">Name</th>
              <th className="py-2 pr-4">MMR</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 pr-4"></th>
            </tr>
          </thead>
          <tbody>
            {filteredPlayers.map((player) => {
              const toggleAction = setPlayerActiveAction.bind(null, player.id, !player.isActive);
              return (
                <tr
                  key={player.id}
                  className="border-b border-zinc-100 last:border-0 dark:border-zinc-900"
                >
                  <td className="py-2 pl-4 pr-4">
                    <PlayerRenameForm player={player} players={players} />
                  </td>
                  <td className="py-2 pr-4 font-mono">{player.mmr}</td>
                  <td className="py-2 pr-4">
                    {player.isActive ? (
                      <span className="text-zinc-500">Active</span>
                    ) : (
                      <span className="text-zinc-400">Inactive</span>
                    )}
                  </td>
                  <td className="py-2 pr-4">
                    <div className="flex justify-end gap-3">
                      <Link
                        href={`/admin/players/${player.id}/edit${
                          category ? `?category=${category}` : ""
                        }`}
                        className="text-zinc-500 hover:underline"
                      >
                        Edit
                      </Link>
                      <form action={toggleAction}>
                        <button type="submit" className="text-zinc-500 hover:underline">
                          {player.isActive ? "Deactivate" : "Activate"}
                        </button>
                      </form>
                      <PlayerSeasonDeleteForm
                        player={player}
                        seasonId={activeSeasonId ?? null}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredPlayers.length === 0 && (
              <tr>
                <td colSpan={4} className="py-6 text-center text-zinc-500">
                  {normalizedSearch ? "No players match that search." : "No players yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
