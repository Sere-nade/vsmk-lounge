"use client";

import { useActionState, useMemo, useState } from "react";
import {
  updateSeasonPlacementRulesAction,
  type SeasonPlacementRulesFormState,
} from "@/actions/season-actions";
import { MAX_MMR, MIN_MMR } from "@/lib/mmr-limits";
import type { PlacementRule } from "@/lib/placement-mmr";

type EditablePlacementRule = PlacementRule & {
  clientId: string;
};

type RankOption = {
  name: string;
  suggestedMmr: number | null;
};

function makeClientId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}

function compact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function rankOptionFor(rankName: string, rankOptions: RankOption[]): string {
  const normalized = compact(rankName);
  return (
    rankOptions.find((option) => compact(option.name) === normalized)?.name ??
    rankOptions.find((option) => compact(option.name).includes(normalized))?.name ??
    rankOptions.find((option) => normalized.includes(compact(option.name)))?.name ??
    rankOptions[0]?.name ??
    rankName
  );
}

function suggestedMmrForRank(rankName: string, rankOptions: RankOption[]): number | null {
  return rankOptions.find((option) => option.name === rankName)?.suggestedMmr ?? null;
}

export function SeasonPlacementRulesForm({
  seasonId,
  initialRules,
  rankOptions,
}: {
  seasonId: string;
  initialRules: PlacementRule[];
  rankOptions: RankOption[];
}) {
  const [state, formAction, pending] = useActionState<SeasonPlacementRulesFormState, FormData>(
    updateSeasonPlacementRulesAction,
    undefined
  );
  const [rules, setRules] = useState<EditablePlacementRule[]>(
    initialRules.map((rule) => ({
      ...rule,
      rankName: rankOptionFor(rule.rankName, rankOptions),
      placementMmr:
        rule.placementMmr ??
        suggestedMmrForRank(rankOptionFor(rule.rankName, rankOptions), rankOptions) ??
        1000,
      clientId: makeClientId(),
    }))
  );

  const rulesJson = useMemo(
    () =>
      JSON.stringify(
        rules.map((rule) => ({
          rankName: rule.rankName,
          minScore: rule.minScore,
          maxScore: rule.maxScore,
          placementMmr: rule.placementMmr,
        }))
      ),
    [rules]
  );

  const inputClass =
    "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  function updateRule(clientId: string, patch: Partial<Omit<EditablePlacementRule, "clientId">>) {
    setRules((current) =>
      current.map((rule) => (rule.clientId === clientId ? { ...rule, ...patch } : rule))
    );
  }

  function addRule() {
    const lastRule = rules[rules.length - 1];
    const defaultRank =
      rankOptions.find((rank) => compact(rank.name).includes("bronze"))?.name ??
      rankOptions[0]?.name ??
      "Bronze";
    setRules((current) => [
      ...current,
      {
        clientId: makeClientId(),
        rankName: defaultRank,
        minScore: (lastRule?.maxScore ?? lastRule?.minScore ?? 0) + 1,
        maxScore: null,
        placementMmr: suggestedMmrForRank(defaultRank, rankOptions) ?? 1000,
      },
    ]);
  }

  function removeRule(clientId: string) {
    setRules((current) => current.filter((rule) => rule.clientId !== clientId));
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="seasonId" value={seasonId} />
      <input type="hidden" name="rulesJson" value={rulesJson} />

      <div className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        {rules.map((rule) => (
          <div
            key={rule.clientId}
            className="grid gap-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-800 md:grid-cols-[minmax(160px,1fr)_150px_150px_150px_44px]"
          >
            <label className="block">
              <span className="text-xs text-zinc-500">Placement rank</span>
              <select
                value={rule.rankName}
                onChange={(event) => {
                  const rankName = event.target.value;
                  updateRule(rule.clientId, {
                    rankName,
                    placementMmr: suggestedMmrForRank(rankName, rankOptions) ?? rule.placementMmr,
                  });
                }}
                className={inputClass}
              >
                {rankOptions.map((rank) => (
                  <option key={rank.name} value={rank.name}>
                    {rank.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs text-zinc-500">Placement MMR</span>
              <input
                value={rule.placementMmr ?? ""}
                onChange={(event) =>
                  updateRule(rule.clientId, {
                    placementMmr:
                      event.target.value === "" ? null : Number(event.target.value),
                  })
                }
                className={inputClass}
                min={MIN_MMR}
                max={MAX_MMR}
                step={1}
                type="number"
                required
              />
            </label>

            <label className="block">
              <span className="text-xs text-zinc-500">Minimum score</span>
              <input
                value={rule.minScore}
                onChange={(event) =>
                  updateRule(rule.clientId, { minScore: Number(event.target.value) })
                }
                className={inputClass}
                min={0}
                max={999}
                step={1}
                type="number"
                required
              />
            </label>

            <label className="block">
              <span className="text-xs text-zinc-500">Maximum score</span>
              <input
                value={rule.maxScore ?? ""}
                onChange={(event) =>
                  updateRule(rule.clientId, {
                    maxScore: event.target.value === "" ? null : Number(event.target.value),
                  })
                }
                className={inputClass}
                min={rule.minScore}
                max={999}
                step={1}
                type="number"
                placeholder="No cap"
              />
            </label>

            <button
              type="button"
              onClick={() => removeRule(rule.clientId)}
              disabled={rules.length === 1}
              className="self-end rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-500 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-900"
              aria-label="Remove placement rule"
              title="Remove placement rule"
            >
              -
            </button>
          </div>
        ))}
      </div>

      <p className="text-xs text-zinc-500">
        The placement MMR is exact. The rank dropdown is only used to label/suggest the rule.
        Example: Bronze 50-79 can place a player at 1800 MMR.
      </p>

      {state?.error && <p className="text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      {state?.success && (
        <p className="text-sm text-emerald-600 dark:text-emerald-400">{state.success}</p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={addRule}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Add placement rule
        </button>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
        >
          {pending ? "Saving..." : "Save placement rules"}
        </button>
      </div>
    </form>
  );
}
