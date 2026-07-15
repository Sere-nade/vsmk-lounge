"use client";

import { useActionState } from "react";
import {
  setActiveSeasonAction,
  type SetActiveSeasonFormState,
} from "@/actions/season-actions";

export function SetActiveSeasonForm({
  seasonId,
  seasonName,
}: {
  seasonId: string;
  seasonName: string;
}) {
  const [state, formAction, pending] = useActionState<SetActiveSeasonFormState, FormData>(
    setActiveSeasonAction,
    undefined
  );

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="seasonId" value={seasonId} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-950/30 disabled:opacity-50"
      >
        {pending ? "Activating..." : "Set active"}
      </button>
      {state?.error && <span className="max-w-xs text-right text-xs text-rose-500">{state.error}</span>}
      {state?.success && (
        <span className="max-w-xs text-right text-xs text-emerald-500">
          {state.success || `${seasonName} is now active.`}
        </span>
      )}
    </form>
  );
}
