"use client";

import { useActionState } from "react";
import type { MmrAdjustmentFormState } from "@/actions/player-actions";

export function MmrAdjustmentForm({
  action,
  activeSeasonName,
  category,
}: {
  action: (state: MmrAdjustmentFormState, formData: FormData) => Promise<MmrAdjustmentFormState>;
  activeSeasonName: string;
  category?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const inputClass =
    "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <form action={formAction} className="mt-8 max-w-sm space-y-4 rounded-md border border-zinc-800 p-4">
      {category && <input type="hidden" name="category" value={category} />}
      <div>
        <h2 className="text-lg font-semibold">Add MMR adjustment</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Applies to {activeSeasonName}. This changes MMR only; it does not count as a mogi, win,
          loss, or average score.
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium" htmlFor="amount">
          Adjustment
        </label>
        <input
          id="amount"
          name="amount"
          type="number"
          placeholder="+100 or -100"
          required
          className={inputClass}
        />
      </div>

      <div>
        <label className="block text-sm font-medium" htmlFor="reason">
          Reason (optional)
        </label>
        <textarea
          id="reason"
          name="reason"
          maxLength={500}
          rows={3}
          placeholder="Optional note for admins"
          className={inputClass}
        />
      </div>

      {state?.error && <p className="text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      {state?.success && (
        <p className="text-sm text-emerald-600 dark:text-emerald-400">{state.success}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
      >
        {pending ? "Adding..." : "Add adjustment"}
      </button>
    </form>
  );
}
