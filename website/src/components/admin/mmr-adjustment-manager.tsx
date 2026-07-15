"use client";

import { useActionState } from "react";
import type { MmrAdjustmentManageFormState } from "@/actions/player-actions";

type Adjustment = {
  id: string;
  adjustedAt: string;
  amount: number;
  mmrBefore: number;
  mmrAfter: number;
  reason: string | null;
};

type AdjustmentAction = (
  state: MmrAdjustmentManageFormState,
  formData: FormData
) => Promise<MmrAdjustmentManageFormState>;

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function signed(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

function AdjustmentRow({
  adjustment,
  deleteAction,
  updateAction,
}: {
  adjustment: Adjustment;
  deleteAction: AdjustmentAction;
  updateAction: AdjustmentAction;
}) {
  const [updateState, updateFormAction, updatePending] = useActionState(updateAction, undefined);
  const [deleteState, deleteFormAction, deletePending] = useActionState(deleteAction, undefined);
  const inputClass =
    "w-full rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <div className="rounded-md border border-zinc-800 p-3">
      <form action={updateFormAction} className="grid gap-3 md:grid-cols-[9rem_8rem_1fr_8rem_8rem] md:items-end">
        <input type="hidden" name="adjustmentId" value={adjustment.id} />
        <div>
          <div className="text-xs text-zinc-500">Date</div>
          <div className="text-sm">{formatDate(new Date(adjustment.adjustedAt))}</div>
        </div>
        <div>
          <label className="block text-xs text-zinc-500" htmlFor={`amount-${adjustment.id}`}>
            Amount
          </label>
          <input
            id={`amount-${adjustment.id}`}
            name="amount"
            type="number"
            required
            defaultValue={adjustment.amount}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs text-zinc-500" htmlFor={`reason-${adjustment.id}`}>
            Reason
          </label>
          <input
            id={`reason-${adjustment.id}`}
            name="reason"
            maxLength={500}
            defaultValue={adjustment.reason ?? ""}
            placeholder="Optional note"
            className={inputClass}
          />
        </div>
        <div>
          <div className="text-xs text-zinc-500">MMR</div>
          <div className="text-sm">
            {adjustment.mmrBefore} → {adjustment.mmrAfter}
          </div>
        </div>
        <button
          type="submit"
          disabled={updatePending}
          className="rounded-md border border-zinc-700 px-3 py-2 text-sm text-sky-400 hover:border-sky-500 disabled:opacity-50"
        >
          {updatePending ? "Saving..." : "Save"}
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          <span className={adjustment.amount >= 0 ? "text-emerald-400" : "text-rose-400"}>
            {signed(adjustment.amount)}
          </span>
          {updateState?.error && <span className="ml-3 text-rose-400">{updateState.error}</span>}
          {updateState?.success && (
            <span className="ml-3 text-emerald-400">{updateState.success}</span>
          )}
          {deleteState?.error && <span className="ml-3 text-rose-400">{deleteState.error}</span>}
          {deleteState?.success && (
            <span className="ml-3 text-emerald-400">{deleteState.success}</span>
          )}
        </div>
        <form action={deleteFormAction}>
          <input type="hidden" name="adjustmentId" value={adjustment.id} />
          <button
            type="submit"
            disabled={deletePending}
            className="rounded-md border border-rose-900 px-3 py-1.5 text-sm text-rose-400 hover:border-rose-500 disabled:opacity-50"
          >
            {deletePending ? "Deleting..." : "Delete"}
          </button>
        </form>
      </div>
    </div>
  );
}

export function MmrAdjustmentManager({
  adjustments,
  deleteAction,
  updateAction,
}: {
  adjustments: Adjustment[];
  deleteAction: AdjustmentAction;
  updateAction: AdjustmentAction;
}) {
  return (
    <section className="mt-6 max-w-4xl rounded-md border border-zinc-800 p-4">
      <h2 className="text-lg font-semibold">Existing MMR adjustments</h2>
      <p className="mt-1 text-xs text-zinc-500">
        Editing or deleting one recalculates this season&apos;s MMR history.
      </p>

      {adjustments.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-500">No manual adjustments for this player here.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {adjustments.map((adjustment) => (
            <AdjustmentRow
              key={adjustment.id}
              adjustment={adjustment}
              deleteAction={deleteAction}
              updateAction={updateAction}
            />
          ))}
        </div>
      )}
    </section>
  );
}
