"use client";

import { useActionState } from "react";
import type { PlayerFormState } from "@/actions/player-actions";
import { MAX_MMR, MIN_MMR } from "@/lib/mmr-limits";

export function PlayerForm({
  action,
  category,
  initial,
  hasPlayed = false,
}: {
  action: (state: PlayerFormState, formData: FormData) => Promise<PlayerFormState>;
  category?: string;
  initial?: { name: string; discordId: string | null; countryCode: string | null; mmr: number };
  hasPlayed?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const inputClass =
    "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <form action={formAction} className="max-w-sm space-y-4">
      {category && <input type="hidden" name="category" value={category} />}
      <div>
        <label className="block text-sm font-medium" htmlFor="name">
          Name
        </label>
        <input id="name" name="name" defaultValue={initial?.name} required className={inputClass} />
      </div>
      <div>
        <label className="block text-sm font-medium" htmlFor="discordId">
          Discord ID (optional)
        </label>
        <input
          id="discordId"
          name="discordId"
          defaultValue={initial?.discordId ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label className="block text-sm font-medium" htmlFor="countryCode">
          Country code (optional, e.g. US)
        </label>
        <input
          id="countryCode"
          name="countryCode"
          maxLength={2}
          defaultValue={initial?.countryCode ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label className="block text-sm font-medium" htmlFor="mmr">
          Placement MMR
        </label>
        <input
          id="mmr"
          name="mmr"
          type="number"
          min={MIN_MMR}
          max={MAX_MMR}
          defaultValue={initial?.mmr ?? 1000}
          required
          className={inputClass}
        />
        <p className="mt-1 text-xs text-zinc-500">
          {hasPlayed
            ? "Changing this recalculates this player's active-season history from the new placement."
            : "Starting rating before this player's first mogi."}
        </p>
      </div>
      {state?.error && <p className="text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      <button
        id="player-form-submit-button"
        type="submit"
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
      >
        {pending ? "Saving..." : "Save"}
      </button>
    </form>
  );
}
