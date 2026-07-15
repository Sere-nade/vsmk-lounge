"use client";

import { useActionState } from "react";
import {
  createMogiUpdaterAccountAction,
  type AdminAccountFormState,
} from "@/actions/admin-account-actions";

export function AdminAccountForm() {
  const [state, formAction, pending] = useActionState<AdminAccountFormState, FormData>(
    createMogiUpdaterAccountAction,
    undefined
  );
  const inputClass =
    "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <form action={formAction} className="max-w-sm space-y-4">
      <div>
        <label className="block text-sm font-medium" htmlFor="username">
          Username
        </label>
        <input
          id="username"
          name="username"
          minLength={3}
          maxLength={50}
          required
          className={inputClass}
        />
      </div>

      <div>
        <label className="block text-sm font-medium" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          minLength={8}
          required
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
        {pending ? "Creating..." : "Create updater account"}
      </button>
    </form>
  );
}
