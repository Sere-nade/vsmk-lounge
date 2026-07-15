"use client";

import { useActionState } from "react";
import {
  deleteSeasonAction,
  type SeasonDeleteFormState,
} from "@/actions/season-actions";

export function SeasonDeleteForm({
  mogiCount,
  seasonId,
  seasonName,
}: {
  mogiCount: number;
  seasonId: string;
  seasonName: string;
}) {
  const [state, formAction, pending] = useActionState<SeasonDeleteFormState, FormData>(
    deleteSeasonAction,
    undefined
  );

  return (
    <form
      action={formAction}
      className="mt-2 flex max-w-sm flex-col gap-2 rounded-md border border-rose-900/70 bg-rose-950/20 p-3"
    >
      <input type="hidden" name="seasonId" value={seasonId} />
      <div>
        <p className="text-xs font-semibold text-rose-300">Delete season</p>
        <p className="text-xs text-zinc-500">
          Deletes {seasonName}, its {mogiCount} mogi{mogiCount === 1 ? "" : "s"}, tables,
          MMR history, rank settings, formula, and manual adjustments.
        </p>
      </div>
      <label className="text-xs font-semibold text-zinc-400">
        Type CONFIRM
        <input
          name="confirmation"
          pattern="CONFIRM"
          required
          placeholder="CONFIRM"
          className="mt-1 w-full rounded-md border border-rose-900/80 bg-black px-2 py-1.5 text-sm text-white"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md border border-rose-700 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-950 disabled:opacity-50"
      >
        {pending ? "Deleting..." : "Delete season forever"}
      </button>
      {state?.error && <span className="text-xs text-rose-400">{state.error}</span>}
      {state?.success && <span className="text-xs text-emerald-400">{state.success}</span>}
    </form>
  );
}
