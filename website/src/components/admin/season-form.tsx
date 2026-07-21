"use client";

import { useActionState, useMemo, useState } from "react";
import { createSeasonAction } from "@/actions/season-actions";
import { DEFAULT_MINIMUM_MMR, MAX_MMR, MIN_MMR } from "@/lib/mmr-limits";
import {
  SEASON_CATEGORIES,
  SEASON_CATEGORY_CODES,
  SEASON_CATEGORY_LABELS,
  normalizeSeasonCategory,
  seasonCategoryQueryValue,
  type SeasonCategory,
} from "@/lib/season-categories";

export function SeasonForm({
  currentSeasonByCategory,
  seasons,
}: {
  currentSeasonByCategory?: Partial<Record<SeasonCategory, string>>;
  seasons?: {
    category: SeasonCategory;
    id: string;
    isActive: boolean;
    name: string;
  }[];
}) {
  const [state, formAction, pending] = useActionState(createSeasonAction, undefined);
  const [category, setCategory] = useState<SeasonCategory>("RT");
  const [playerBaseMode, setPlayerBaseMode] = useState<"fresh" | "carryover">("fresh");
  const inputClass =
    "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";
  const sourceSeasons = useMemo(
    () => (seasons ?? []).filter((season) => season.category === category),
    [category, seasons]
  );
  const defaultSourceSeasonId =
    sourceSeasons.find((season) => season.isActive)?.id ?? sourceSeasons[0]?.id ?? "";

  return (
    <form action={formAction} className="max-w-xl space-y-4">
      <div>
        <label className="block text-sm font-medium" htmlFor="name">
          New season name
        </label>
        <input id="name" name="name" required className={inputClass} />
      </div>
      <div>
        <label className="block text-sm font-medium" htmlFor="category">
          Category
        </label>
        <select
          id="category"
          name="category"
          required
          value={category}
          onChange={(event) => setCategory(normalizeSeasonCategory(event.target.value))}
          className={inputClass}
        >
          {SEASON_CATEGORIES.map((category) => (
            <option key={category} value={seasonCategoryQueryValue(category)}>
              {SEASON_CATEGORY_CODES[category]} - {SEASON_CATEGORY_LABELS[category]}
              {currentSeasonByCategory?.[category]
                ? ` (replaces ${currentSeasonByCategory[category]})`
                : ""}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-zinc-500">
          Only the current active season in this category is ended.
        </p>
      </div>
      <div>
        <label className="block text-sm font-medium" htmlFor="startingMmr">
          Starting MMR
        </label>
        <input
          id="startingMmr"
          name="startingMmr"
          type="number"
          min={MIN_MMR}
          max={MAX_MMR}
          defaultValue={1000}
          required
          className={inputClass}
        />
      </div>
      <div>
        <label className="block text-sm font-medium" htmlFor="minimumMmr">
          Minimum MMR cap
        </label>
        <input
          id="minimumMmr"
          name="minimumMmr"
          type="number"
          min={MIN_MMR}
          max={MAX_MMR}
          defaultValue={DEFAULT_MINIMUM_MMR}
          required
          className={inputClass}
        />
        <p className="mt-1 text-xs text-zinc-500">
          Players cannot drop below this value during this season.
        </p>
      </div>
      <fieldset className="rounded-md border border-zinc-300 p-4 dark:border-zinc-800">
        <legend className="px-1 text-sm font-medium">Player base</legend>
        <div className="space-y-3">
          <label className="flex gap-2 text-sm">
            <input
              type="radio"
              name="playerBaseMode"
              value="fresh"
              checked={playerBaseMode === "fresh"}
              onChange={() => setPlayerBaseMode("fresh")}
            />
            <span>
              Start fresh
              <span className="block text-xs text-zinc-500">
                The new season begins with 0 carried players. Players appear after they play or get
                placed.
              </span>
            </span>
          </label>
          <label className="flex gap-2 text-sm">
            <input
              type="radio"
              name="playerBaseMode"
              value="carryover"
              checked={playerBaseMode === "carryover"}
              onChange={() => setPlayerBaseMode("carryover")}
              disabled={sourceSeasons.length === 0}
            />
            <span>
              Copy players from an old season
              <span className="block text-xs text-zinc-500">
                Copies that season&apos;s player base into the new season with a soft MMR reset.
              </span>
            </span>
          </label>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium" htmlFor="carryoverSourceSeasonId">
              Copy from
            </label>
            <select
              key={category}
              id="carryoverSourceSeasonId"
              name="carryoverSourceSeasonId"
              defaultValue={defaultSourceSeasonId}
              disabled={playerBaseMode !== "carryover" || sourceSeasons.length === 0}
              className={inputClass}
            >
              {sourceSeasons.map((season) => (
                <option key={season.id} value={season.id}>
                  {season.name}
                  {season.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor="carryoverPercent">
              Carryover %
            </label>
            <input
              id="carryoverPercent"
              name="carryoverPercent"
              type="number"
              min={0}
              max={1000}
              step={0.1}
              defaultValue={70}
              disabled={playerBaseMode !== "carryover"}
              className={inputClass}
            />
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium" htmlFor="carryoverMinimumMmr">
              Starting MMR floor
            </label>
            <input
              id="carryoverMinimumMmr"
              name="carryoverMinimumMmr"
              type="number"
              min={MIN_MMR}
              max={MAX_MMR}
              step={1}
              placeholder="Season minimum"
              disabled={playerBaseMode !== "carryover"}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor="carryoverMaximumMmr">
              Starting MMR ceiling
            </label>
            <input
              id="carryoverMaximumMmr"
              name="carryoverMaximumMmr"
              type="number"
              min={MIN_MMR}
              max={MAX_MMR}
              step={1}
              placeholder="No extra ceiling"
              disabled={playerBaseMode !== "carryover"}
              className={inputClass}
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          70% means players keep 70% of their distance from the old season median. 0% puts everyone
          at the median and 100% copies MMR unchanged. Above 100%, every player&apos;s MMR is scaled
          proportionally so a larger rank scale raises both the top and lower parts of the ladder.
          The optional floor and ceiling are applied after that calculation.
        </p>
      </fieldset>
      {state?.error && <p className="text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      <button
        id="season-form-submit-button"
        type="submit"
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
      >
        {pending ? "Starting..." : "Start new season"}
      </button>
    </form>
  );
}
