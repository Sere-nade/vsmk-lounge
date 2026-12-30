"use client";

import { useState, useTransition } from "react";
import { setCpuEventsAction } from "@/actions/cpu-event-actions";

export function CpuEventSwitch({ enabled }: { enabled: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      const result = await setCpuEventsAction(!enabled);
      setError(result.error ?? null);
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-semibold">CPU events are {enabled ? "on" : "off"}</p>
        <button
          type="button"
          disabled={pending}
          onClick={toggle}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
        >
          {pending ? "Please wait..." : enabled ? "Turn off" : "Turn on"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
