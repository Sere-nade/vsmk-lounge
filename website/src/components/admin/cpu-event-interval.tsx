"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setCpuEventIntervalAction } from "@/actions/cpu-event-actions";

function label(minutes: number): string {
  const every =
    minutes < 60 ? `${minutes} minutes` : minutes === 60 ? "hour" : `${minutes / 60} hours`;
  return `Every ${every} (${(24 * 60) / minutes} a day)`;
}

/** How often CPU events are published. Saves as soon as another time is chosen. */
export function CpuEventInterval({ minutes, choices }: { minutes: number; choices: number[] }) {
  const [shown, setShown] = useOptimistic(minutes);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(next: number) {
    setMessage(null);
    startTransition(async () => {
      setShown(next);
      const { error } = await setCpuEventIntervalAction(next);
      setMessage(error ? { text: error, isError: true } : { text: "Saved.", isError: false });
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-2">
        How often
        <select
          value={shown}
          disabled={pending}
          onChange={(e) => choose(Number(e.target.value))}
          className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        >
          {choices.map((choice) => (
            <option key={choice} value={choice}>
              {label(choice)}
            </option>
          ))}
        </select>
      </label>
      {message && (
        <p
          role={message.isError ? "alert" : "status"}
          className={message.isError ? "text-rose-600 dark:text-rose-400" : "text-zinc-500"}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
