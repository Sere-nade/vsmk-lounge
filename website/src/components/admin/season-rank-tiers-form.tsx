"use client";

import { useActionState, useMemo, useState } from "react";
import {
  updateSeasonRankTiersAction,
  type RankTierFormState,
} from "@/actions/rank-tier-actions";
import { MIN_MMR } from "@/lib/mmr-limits";
import { RANK_ICON_OPTIONS } from "@/lib/ranks";

type EditableRankTier = {
  clientId: string;
  name: string;
  minMmr: number;
  color: string;
  icon: string | null;
};

type SeasonRankTiersFormProps = {
  seasonId: string;
  initialTiers: {
    id?: string;
    name: string;
    minMmr: number;
    color: string;
    icon?: string | null;
  }[];
};

function makeClientId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}

export function SeasonRankTiersForm({ seasonId, initialTiers }: SeasonRankTiersFormProps) {
  const [state, formAction, pending] = useActionState<RankTierFormState, FormData>(
    updateSeasonRankTiersAction,
    undefined
  );
  const [tiers, setTiers] = useState<EditableRankTier[]>(
    initialTiers.map((tier) => ({
      clientId: tier.id ?? makeClientId(),
      name: tier.name,
      minMmr: tier.minMmr,
      color: tier.color,
      icon: tier.icon ?? null,
    }))
  );

  const tiersJson = useMemo(
    () =>
      JSON.stringify(
        tiers.map((tier) => ({
          name: tier.name,
          minMmr: tier.minMmr,
          color: tier.color,
          icon: tier.icon,
        }))
      ),
    [tiers]
  );

  const inputClass =
    "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  function updateTier(clientId: string, patch: Partial<Omit<EditableRankTier, "clientId">>) {
    setTiers((current) =>
      current.map((tier) => (tier.clientId === clientId ? { ...tier, ...patch } : tier))
    );
  }

  function addTier() {
    const lastTier = tiers[tiers.length - 1];
    setTiers((current) => [
      ...current,
      {
        clientId: makeClientId(),
        name: "New Rank",
        minMmr: (lastTier?.minMmr ?? 0) + 600,
        color: lastTier?.color ?? "#817876",
        icon: null,
      },
    ]);
  }

  function removeTier(clientId: string) {
    setTiers((current) => current.filter((tier) => tier.clientId !== clientId));
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="seasonId" value={seasonId} />
      <input type="hidden" name="tiersJson" value={tiersJson} />

      <div className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        {tiers.map((tier, index) => (
          <div
            key={tier.clientId}
            className="grid gap-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-800 md:grid-cols-[44px_minmax(180px,1fr)_180px_minmax(180px,220px)_44px]"
          >
            <label
              className="flex h-full min-h-10 items-center justify-center rounded-md border border-zinc-300 bg-zinc-100 p-1 dark:border-zinc-700 dark:bg-zinc-900"
              title="Rank color"
            >
              <span className="sr-only">Rank color</span>
              <input
                type="color"
                value={tier.color}
                onChange={(event) => updateTier(tier.clientId, { color: event.target.value })}
                className="h-8 w-8 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>

            <label className="block">
              <span className="text-xs text-zinc-500">Name</span>
              <input
                value={tier.name}
                onChange={(event) => updateTier(tier.clientId, { name: event.target.value })}
                className={inputClass}
                maxLength={40}
                required
              />
            </label>

            <label className="block">
              <span className="text-xs text-zinc-500">Minimum MMR needed</span>
              <input
                value={tier.minMmr}
                onChange={(event) =>
                  updateTier(tier.clientId, { minMmr: Number(event.target.value) })
                }
                className={inputClass}
                min={MIN_MMR}
                max={100000}
                step={1}
                type="number"
                required
              />
            </label>

            <label className="block">
              <span className="text-xs text-zinc-500">Icon</span>
              <div className="mt-1 flex items-center gap-2">
                {tier.icon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={tier.icon}
                    alt=""
                    className="h-8 w-8 shrink-0 object-contain"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="h-8 w-8 shrink-0 rounded border border-zinc-700 bg-zinc-900" />
                )}
                <select
                  value={tier.icon ?? ""}
                  onChange={(event) =>
                    updateTier(tier.clientId, { icon: event.target.value || null })
                  }
                  className={inputClass}
                >
                  <option value="">No icon</option>
                  {RANK_ICON_OPTIONS.map((icon) => (
                    <option key={icon.path} value={icon.path}>
                      {icon.label}
                    </option>
                  ))}
                </select>
              </div>
            </label>

            <button
              type="button"
              onClick={() => removeTier(tier.clientId)}
              disabled={tiers.length === 1}
              className="self-end rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-500 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-900"
              aria-label={`Remove ${tier.name || `rank ${index + 1}`}`}
              title="Remove rank"
            >
              🗑
            </button>
          </div>
        ))}
      </div>

      {state?.error && <p className="text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      {state?.success && (
        <p className="text-sm text-emerald-600 dark:text-emerald-400">{state.success}</p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={addTier}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Add rank
        </button>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
        >
          {pending ? "Saving..." : "Save ranks"}
        </button>
      </div>
    </form>
  );
}
