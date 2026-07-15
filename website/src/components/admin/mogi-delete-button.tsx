"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteMogiAction } from "@/actions/mogi-actions";

export function MogiDeleteButton({ mogiId }: { mogiId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleDelete() {
    if (
      !confirm(
        "Delete this mogi? This cannot be undone. The season MMR history will be recalculated as if this event never happened."
      )
    ) {
      return;
    }
    setError(null);
    setPending(true);
    const result = await deleteMogiAction(mogiId);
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
        onClick={handleDelete}
        disabled={pending}
        className="text-sm text-rose-600 hover:underline disabled:opacity-50 dark:text-rose-400"
      >
        {pending ? "Deleting..." : "Delete"}
      </button>
      {error && (
        <p className="max-w-xs text-right text-xs text-rose-600 dark:text-rose-400">{error}</p>
      )}
    </div>
  );
}
