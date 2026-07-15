"use client";

import { useActionState } from "react";
import {
  updateSeasonMinimumMmrAction,
  type SeasonMinimumMmrFormState,
} from "@/actions/season-actions";
import { MAX_MMR, MIN_MMR } from "@/lib/mmr-limits";

export function SeasonMinimumMmrForm({
  seasonId,
  initialMinimumMmr,
}: {
  seasonId: string;
  initialMinimumMmr: number;
}) {
  const [state, formAction, pending] = useActionState<SeasonMinimumMmrFormState, FormData>(
    updateSeasonMinimumMmrAction,
    undefined
  );

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="seasonId" value={seasonId} />
      <label className="text-xs font-semibold text-zinc-500" htmlFor={`minimumMmr-${seasonId}`}>
        MMR floor
      </label>
      <input
        id={`minimumMmr-${seasonId}`}
        name="minimumMmr"
        type="number"
        min={MIN_MMR}
        max={MAX_MMR}
        defaultValue={initialMinimumMmr}
        className="w-28 rounded-md border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-zinc-300 px-2 py-1 text-xs font-semibold hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
      >
        {pending ? "Saving..." : "Save"}
      </button>
      {state?.error && <span className="text-xs text-rose-500">{state.error}</span>}
      {state?.success && <span className="text-xs text-emerald-500">{state.success}</span>}
    </form>
  );
}
