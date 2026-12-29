"use client";

import { useState, useTransition } from "react";
import { searchSkinsAction, setSkinAction } from "@/actions/skin-actions";
import { skinIconUrl, type MkpcSkin, type PlayerSkin } from "@/lib/mkpc-skins";

type Player = { id: string; name: string; skin: PlayerSkin | null };

const FILTERS = {
  missing: { label: "Without a skin", test: (player: Player) => !player.skin },
  guessed: {
    label: "Several skins had this name",
    test: (player: Player) => Boolean(player.skin?.guessed),
  },
  all: { label: "Everyone", test: () => true },
};
type Filter = keyof typeof FILTERS;

const buttonClass =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
const inputClass =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";

function SkinIcon({ skin }: { skin: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={skinIconUrl(skin)} alt="" loading="lazy" className="h-8 w-8 object-contain" />
  );
}

export function SkinList({ players }: { players: Player[] }) {
  const [filter, setFilter] = useState("");
  const [show, setShow] = useState<Filter>("missing");
  const [openId, setOpenId] = useState<string | null>(null);

  const shown = players.filter(
    (player) =>
      player.id === openId ||
      (FILTERS[show].test(player) &&
        player.name.toLowerCase().includes(filter.trim().toLowerCase()))
  );

  return (
    <div className="max-w-3xl">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Find a player"
          placeholder="Find a player"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className={inputClass}
        />
        <select
          aria-label="Players to show"
          value={show}
          onChange={(e) => setShow(e.target.value as Filter)}
          className={inputClass}
        >
          {(Object.keys(FILTERS) as Filter[]).map((key) => (
            <option key={key} value={key}>
              {FILTERS[key].label} ({players.filter(FILTERS[key].test).length})
            </option>
          ))}
        </select>
      </div>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {shown.map((player) => (
          <li key={player.id} className="py-2">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center text-zinc-500">
                {player.skin ? <SkinIcon skin={player.skin.key} /> : "-"}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{player.name}</span>
              <button
                type="button"
                className={buttonClass}
                aria-expanded={openId === player.id}
                onClick={() => setOpenId(openId === player.id ? null : player.id)}
              >
                {openId === player.id ? "Close" : player.skin ? "Change" : "Choose"}
              </button>
            </div>
            {openId === player.id && (
              <SkinSearch player={player} onSaved={() => setOpenId(null)} />
            )}
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="py-4 text-sm text-zinc-500">No players here.</p>}
    </div>
  );
}

function SkinSearch({ player, onSaved }: { player: Player; onSaved: () => void }) {
  const [query, setQuery] = useState(player.name);
  const [skins, setSkins] = useState<MkpcSkin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function search() {
    startTransition(async () => {
      const result = await searchSkinsAction(query);
      setError("error" in result ? result.error : null);
      setSkins("skins" in result ? result.skins : null);
    });
  }

  function choose(skin: string) {
    startTransition(async () => {
      const result = await setSkinAction(player.id, skin);
      if (result.error) setError(result.error);
      else onSaved();
    });
  }

  return (
    <div className="mt-2 space-y-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <input
          type="search"
          aria-label="Character name on Mario Kart PC"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`${inputClass} min-w-0 flex-1`}
        />
        <button type="submit" className={buttonClass} disabled={pending}>
          {pending ? "Please wait..." : "Search MKPC"}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
      {skins && skins.length === 0 && (
        <p className="text-sm text-zinc-500">No character with this name. Try a shorter one.</p>
      )}
      {skins && skins.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {skins.map((skin) => (
            <li key={skin.key}>
              <button
                type="button"
                disabled={pending}
                aria-pressed={skin.key === player.skin?.key}
                onClick={() => choose(skin.key)}
                className={`flex w-full items-center gap-3 rounded-md border p-2 text-left text-sm hover:border-[#58a6ff] ${
                  skin.key === player.skin?.key
                    ? "border-[#58a6ff]"
                    : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <SkinIcon skin={skin.key} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{skin.name || "No name"}</span>
                  <span className="block truncate text-zinc-500">by {skin.author || "unknown"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
