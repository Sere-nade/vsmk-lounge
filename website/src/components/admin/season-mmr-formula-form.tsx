"use client";

import { useActionState, useMemo, useState } from "react";
import {
  updateSeasonMmrFormulaAction,
  type SeasonMmrFormulaFormState,
} from "@/actions/season-actions";
import {
  FORMULA_TEAM_SIZE_KEYS,
  FORMULA_TEAM_SIZE_LABELS,
  type FormulaTeamSize,
  type MmrFormulaSettings,
} from "@/lib/mmr-formula-settings";

type EditableFormula = {
  baselines: Record<FormulaTeamSize, number>;
  scalingFactors: Record<FormulaTeamSize, number>;
  useAverageTeamRating: boolean;
};

export function SeasonMmrFormulaForm({
  seasonId,
  initialFormula,
}: {
  seasonId: string;
  initialFormula: MmrFormulaSettings;
}) {
  const [state, formAction, pending] = useActionState<SeasonMmrFormulaFormState, FormData>(
    updateSeasonMmrFormulaAction,
    undefined
  );
  const [formula, setFormula] = useState<EditableFormula>({
    baselines: { ...initialFormula.baselines },
    scalingFactors: { ...initialFormula.scalingFactors },
    useAverageTeamRating: initialFormula.useAverageTeamRating,
  });

  const formulaJson = useMemo(() => JSON.stringify(formula), [formula]);

  function updateBaseline(teamSize: FormulaTeamSize, value: number) {
    setFormula((current) => ({
      ...current,
      baselines: { ...current.baselines, [teamSize]: value },
    }));
  }

  function updateScalingFactor(teamSize: FormulaTeamSize, value: number) {
    setFormula((current) => ({
      ...current,
      scalingFactors: { ...current.scalingFactors, [teamSize]: value },
    }));
  }

  return (
    <form action={formAction} className="space-y-6 rounded-lg border border-zinc-800 p-4">
      <input type="hidden" name="seasonId" value={seasonId} />
      <input type="hidden" name="formulaJson" value={formulaJson} />

      <div>
        <h2 className="text-lg font-semibold">MK8DX MMR formula</h2>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          These are the Hlorenzi-style values used by the formula. Baseline is <span className="font-semibold">b</span>;
          scaling factor is <span className="font-semibold">p</span>. Saving recalculates the whole season.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {FORMULA_TEAM_SIZE_KEYS.map((teamSize) => (
          <div key={teamSize} className="rounded-md border border-zinc-800 bg-zinc-950/40 p-3">
            <h3 className="mb-3 font-semibold">{FORMULA_TEAM_SIZE_LABELS[teamSize]}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-zinc-400">Baseline (b)</span>
                <input
                  type="number"
                  min="0"
                  max="100000"
                  step="0.001"
                  value={formula.baselines[teamSize]}
                  onChange={(event) => updateBaseline(teamSize, Number(event.target.value))}
                  className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                />
              </label>

              <label className="block text-sm">
                <span className="mb-1 block text-zinc-400">Scaling factor (p)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.001"
                  value={formula.scalingFactors[teamSize]}
                  onChange={(event) => updateScalingFactor(teamSize, Number(event.target.value))}
                  className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      <label className="flex items-start gap-3 rounded-md border border-zinc-800 bg-zinc-950/40 p-3 text-sm">
        <input
          type="checkbox"
          checked={formula.useAverageTeamRating}
          onChange={(event) =>
            setFormula((current) => ({
              ...current,
              useAverageTeamRating: event.target.checked,
            }))
          }
          className="mt-1"
        />
        <span>
          <span className="block font-semibold">Use average team rating</span>
          <span className="text-zinc-400">
            Usually enabled for team formats: every teammate gets the same team MMR change.
          </span>
        </span>
      </label>

      {state?.error && <p className="text-sm font-semibold text-red-400">{state.error}</p>}
      {state?.success && <p className="text-sm font-semibold text-emerald-400">{state.success}</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-sky-500 px-4 py-2 font-semibold text-white hover:bg-sky-400 disabled:opacity-60"
      >
        {pending ? "Saving and recalculating..." : "Save formula"}
      </button>
    </form>
  );
}
