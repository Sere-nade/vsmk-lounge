"use client";

import { useActionState } from "react";
import {
  reapplySeasonCarryoverAction,
  type SeasonCarryoverFormState,
} from "@/actions/season-actions";

export function SeasonCarryoverForm({
  targetSeasonId,
  sourceSeasons,
}: {
  targetSeasonId: string;
  sourceSeasons: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState<SeasonCarryoverFormState, FormData>(
    reapplySeasonCarryoverAction,
    undefined
  );
  const inputClass =
    "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <form action={formAction} className="max-w-2xl space-y-5">
      <input type="hidden" name="targetSeasonId" value={targetSeasonId} />
      <div>
        <label className="block text-sm font-medium" htmlFor="sourceSeasonId">
          Copy player MMR from
        </label>
        <select id="sourceSeasonId" name="sourceSeasonId" required className={inputClass}>
          {sourceSeasons.map((season) => (
            <option key={season.id} value={season.id}>
              {season.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium" htmlFor="carryoverPercent">
          Carryover percentage
        </label>
        <input
          id="carryoverPercent"
          name="carryoverPercent"
          type="number"
          min={0}
          max={1000}
          step={0.1}
          defaultValue={100}
          required
          className={inputClass}
        />
        <p className="mt-2 text-sm text-zinc-500">
          Below 100% is a soft reset toward the old median. 100% keeps MMR unchanged. Above 100%
          scales every MMR proportionally, so 2000 at 133% becomes 2660 instead of falling toward
          zero.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium" htmlFor="carryoverMinimumMmr">
            Starting MMR floor
          </label>
          <input
            id="carryoverMinimumMmr"
            name="carryoverMinimumMmr"
            type="number"
            min={-100000}
            max={20000}
            step={1}
            placeholder="Season minimum"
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
            min={-100000}
            max={20000}
            step={1}
            placeholder="No extra ceiling"
            className={inputClass}
          />
        </div>
        <p className="sm:col-span-2 text-sm text-zinc-500">
          These limits apply after scaling. For example, a floor of 500 and ceiling of 15500 keeps
          every carried starting MMR inside that range.
        </p>
      </div>

      <label className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <input type="checkbox" name="confirm" value="yes" required className="mt-0.5" />
        <span>
          Replace this season&apos;s carried starting MMR values and recalculate all later events.
          Manual and automatic placements are preserved.
        </span>
      </label>

      {state?.error && <p className="text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      {state?.success && (
        <p className="text-sm text-emerald-600 dark:text-emerald-400">{state.success}</p>
      )}
      <button
        type="submit"
        disabled={pending || sourceSeasons.length === 0}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
      >
        {pending ? "Rebalancing..." : "Rebalance carried players"}
      </button>
    </form>
  );
}
