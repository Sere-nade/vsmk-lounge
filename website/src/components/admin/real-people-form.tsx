"use client";

import { useState, useTransition } from "react";
import { saveRealPeopleAction } from "@/actions/cpu-event-actions";

type Player = { id: string; name: string; isHuman: boolean; hasDiscord: boolean; isNew: boolean };

export function RealPeopleForm({
  players,
  checked,
  loadedAt,
}: {
  players: Player[];
  checked: boolean;
  loadedAt: number;
}) {
  const [people, setPeople] = useState(
    () => new Set(players.filter((player) => player.isHuman).map((player) => player.id))
  );
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const search = query.trim().toLowerCase();
  const shown = players.filter((player) => player.name.toLowerCase().includes(search));
  const names = players.filter((player) => people.has(player.id)).map((player) => player.name);
  const newPlayers = players.filter((player) => player.isNew).length;

  function toggle(id: string) {
    const next = new Set(people);
    if (!next.delete(id)) next.add(id);
    setPeople(next);
    setMessage(null);
  }

  function save() {
    startTransition(async () => {
      const { error } = await saveRealPeopleAction([...people], loadedAt);
      setMessage(error ? { text: error, isError: true } : { text: "Saved.", isError: false });
    });
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Real people</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Tick everyone who is a real person, then save. They&apos;re never picked for CPU events or
          drawn as a CPU on the Lineup page. Everyone else counts as a CPU.
        </p>
      </div>
      {checked && newPlayers > 0 && (
        <p className="text-sm text-amber-600 dark:text-amber-400">
          {newPlayers} {newPlayers === 1 ? "player was" : "players were"} added since you last saved.
          They won&apos;t join CPU events until you check them here and save again.
        </p>
      )}
      <p className="text-sm">
        <span className="font-semibold">Ticked ({names.length}):</span> {names.join(", ") || "nobody"}
      </p>
      <input
        type="search"
        aria-label="Find a player"
        placeholder="Find a player"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      <ul className="grid max-h-96 gap-x-4 overflow-y-auto rounded-md border border-zinc-200 p-3 sm:grid-cols-2 dark:border-zinc-800">
        {shown.map((player) => (
          <li key={player.id} className="min-w-0">
            <label className="flex items-center gap-2 py-1 text-sm">
              <input
                type="checkbox"
                checked={people.has(player.id)}
                onChange={() => toggle(player.id)}
              />
              <span className="truncate">{player.name}</span>
              {player.hasDiscord && <span className="shrink-0 text-zinc-500">has Discord</span>}
              {player.isNew && <span className="shrink-0 text-amber-600 dark:text-amber-400">new</span>}
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="text-sm text-zinc-500">No players with this name.</li>}
      </ul>
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={save}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
        >
          {pending ? "Saving..." : "Save real people"}
        </button>
        {message && (
          <p
            role={message.isError ? "alert" : "status"}
            className={`text-sm ${message.isError ? "text-rose-600 dark:text-rose-400" : "text-zinc-500"}`}
          >
            {message.text}
          </p>
        )}
      </div>
    </section>
  );
}
