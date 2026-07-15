"use client";

import { useActionState } from "react";
import {
  removeMogiUpdaterAccountAction,
  resetMogiUpdaterPasswordAction,
  type AdminAccountFormState,
} from "@/actions/admin-account-actions";

type ManagedUpdaterAccount = {
  id: string;
  label: string;
  createdAt: string;
  updatedAt: string;
};

export function AdminAccountManager({ accounts }: { accounts: ManagedUpdaterAccount[] }) {
  if (accounts.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-300 p-4 text-sm text-zinc-500 dark:border-zinc-700">
        No updater accounts yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {accounts.map((account) => (
        <UpdaterAccountRow key={account.id} account={account} />
      ))}
    </div>
  );
}

function UpdaterAccountRow({ account }: { account: ManagedUpdaterAccount }) {
  const [passwordState, passwordAction, passwordPending] = useActionState<
    AdminAccountFormState,
    FormData
  >(resetMogiUpdaterPasswordAction, undefined);
  const [removeState, removeAction, removePending] = useActionState<
    AdminAccountFormState,
    FormData
  >(removeMogiUpdaterAccountAction, undefined);

  const inputClass =
    "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="font-semibold">{account.label}</p>
          <p className="mt-1 text-xs text-zinc-500">
            Created {account.createdAt} · Updated {account.updatedAt}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(220px,1fr)_auto] lg:min-w-[520px]">
          <form action={passwordAction} className="space-y-2">
            <input type="hidden" name="accountId" value={account.id} />
            <label className="block text-xs font-medium text-zinc-500" htmlFor={`password-${account.id}`}>
              New password
            </label>
            <div className="flex gap-2">
              <input
                id={`password-${account.id}`}
                name="password"
                type="password"
                minLength={8}
                required
                className={inputClass}
                placeholder="8+ characters"
              />
              <button
                type="submit"
                disabled={passwordPending}
                className="shrink-0 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
              >
                {passwordPending ? "Saving..." : "Change"}
              </button>
            </div>
            {passwordState?.error && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{passwordState.error}</p>
            )}
            {passwordState?.success && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                {passwordState.success}
              </p>
            )}
          </form>

          <form
            action={removeAction}
            className="flex items-end"
            onSubmit={(event) => {
              if (!confirm(`Remove updater account "${account.label}"?`)) {
                event.preventDefault();
              }
            }}
          >
            <input type="hidden" name="accountId" value={account.id} />
            <button
              type="submit"
              disabled={removePending}
              className="rounded-md border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950"
            >
              {removePending ? "Removing..." : "Remove"}
            </button>
            {removeState?.error && (
              <p className="ml-3 self-center text-xs text-rose-600 dark:text-rose-400">
                {removeState.error}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
