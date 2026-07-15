"use client";

import { useActionState } from "react";
import {
  updateSeasonNameAction,
  type SeasonNameFormState,
} from "@/actions/season-actions";

export function SeasonNameForm({
  seasonId,
  initialName,
}: {
  seasonId: string;
  initialName: string;
}) {
  const [state, formAction, pending] = useActionState<SeasonNameFormState, FormData>(
    updateSeasonNameAction,
    undefined
  );

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="seasonId" value={seasonId} />
      <label className="min-w-[220px] flex-1 text-xs font-semibold text-zinc-500">
        Season name
        <input
          name="name"
          defaultValue={initialName}
          maxLength={80}
          required
          className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-white dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-zinc-300 px-3 py-2 text-xs font-semibold hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
      >
        {pending ? "Saving..." : "Rename"}
      </button>
      {state?.error && <span className="text-xs text-rose-500">{state.error}</span>}
      {state?.success && <span className="text-xs text-emerald-500">{state.success}</span>}
    </form>
  );
}
