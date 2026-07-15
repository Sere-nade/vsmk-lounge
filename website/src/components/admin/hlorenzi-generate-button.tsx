"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { regenerateHlorenziTableAction } from "@/actions/mogi-actions";

export function HlorenziGenerateButton({ mogiId }: { mogiId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate() {
    setPending(true);
    setError(null);
    const result = await regenerateHlorenziTableAction(mogiId);
    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleGenerate}
        disabled={pending}
        className="text-sm text-sky-600 hover:underline disabled:opacity-50 dark:text-sky-400"
      >
        {pending ? "Generating..." : "Generate Hlorenzi image"}
      </button>
      {error && (
        <p className="max-w-sm text-right text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
