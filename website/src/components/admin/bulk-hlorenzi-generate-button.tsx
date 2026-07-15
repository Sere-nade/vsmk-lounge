"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { regenerateHlorenziTablesBatchAction } from "@/actions/mogi-actions";

type BulkHlorenziGenerateButtonProps = {
  missingTableImages: number;
  totalMogis: number;
};

const BATCH_SIZE = 5;

export function BulkHlorenziGenerateButton({
  missingTableImages,
  totalMogis,
}: BulkHlorenziGenerateButtonProps) {
  const router = useRouter();
  const stopRequested = useRef(false);
  const [overwrite, setOverwrite] = useState(true);
  const [running, setRunning] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [generated, setGenerated] = useState(0);
  const [failed, setFailed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastErrors, setLastErrors] = useState<{ id: string; message: string }[]>([]);

  const targetCount = overwrite ? totalMogis : missingTableImages;

  async function handleGenerateAll() {
    const confirmed = window.confirm(
      overwrite
        ? `Generate Hlorenzi images for all ${totalMogis} mogis? This can take a long time.`
        : `Generate Hlorenzi images for ${missingTableImages} mogis without images?`
    );
    if (!confirmed) return;

    stopRequested.current = false;
    setRunning(true);
    setProcessed(0);
    setGenerated(0);
    setFailed(0);
    setError(null);
    setLastErrors([]);

    let cursor: string | undefined;
    let totalProcessed = 0;
    let totalGenerated = 0;
    let totalFailed = 0;
    const errors: { id: string; message: string }[] = [];

    while (!stopRequested.current) {
      const result = await regenerateHlorenziTablesBatchAction({
        batchSize: BATCH_SIZE,
        cursor,
        overwrite,
      });

      if ("error" in result) {
        setError(result.error);
        break;
      }

      totalProcessed += result.processed;
      totalGenerated += result.generated;
      totalFailed += result.failed;
      errors.push(...result.errors);

      setProcessed(totalProcessed);
      setGenerated(totalGenerated);
      setFailed(totalFailed);
      setLastErrors(errors.slice(-5));

      if (result.done || result.processed === 0) break;
      cursor = result.nextCursor;
    }

    setRunning(false);
    router.refresh();
  }

  function handleStop() {
    stopRequested.current = true;
  }

  return (
    <div className="flex max-w-xl flex-col items-end gap-2 text-right">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <label className="flex items-center gap-2 text-xs text-zinc-500">
          <input
            type="checkbox"
            checked={overwrite}
            onChange={(event) => setOverwrite(event.target.checked)}
            disabled={running}
          />
          Regenerate existing images too
        </label>
        <button
          type="button"
          onClick={handleGenerateAll}
          disabled={running || targetCount === 0}
          className="rounded-md border border-sky-500 px-3 py-2 text-sm font-semibold text-sky-400 hover:bg-sky-950/30 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running ? "Generating tables..." : "Generate every table"}
        </button>
        {running && (
          <button
            type="button"
            onClick={handleStop}
            className="rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900"
          >
            Stop after this batch
          </button>
        )}
      </div>
      <p className="text-xs text-zinc-500">
        {overwrite
          ? `${totalMogis} mogis will be regenerated.`
          : `${missingTableImages} mogis are missing an image.`}
      </p>
      {(running || processed > 0) && (
        <p className="text-xs text-zinc-400">
          Processed {processed}
          {targetCount > 0 ? ` / ${targetCount}` : ""} · Generated {generated} · Failed {failed}
        </p>
      )}
      {error && <p className="text-xs text-rose-400">{error}</p>}
      {lastErrors.length > 0 && (
        <div className="space-y-1 text-xs text-rose-400">
          {lastErrors.map((item) => (
            <p key={`${item.id}:${item.message}`}>
              {item.id}: {item.message}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
