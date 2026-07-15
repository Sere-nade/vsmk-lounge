"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { updateMogiAction } from "@/actions/mogi-actions";
import { DEFAULT_RACE_COUNT, formatRaceMultiplier } from "@/lib/mogi-format";
import { parseMogiPasteText } from "@/lib/mogi-paste-parser";

type EditMogiFormProps = {
  mogi: {
    id: string;
    playedAt: string;
    raceCount: number;
    roomNumber: number | null;
    tier: string | null;
    notes: string | null;
    sourceText: string;
    penalties: { name: string; penalty: number }[];
  };
};

const inputClass =
  "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

function toLocalDateTimeInputValue(isoDate: string): string {
  const date = new Date(isoDate);
  const localTime = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localTime.toISOString().slice(0, 16);
}

export function EditMogiForm({ mogi }: EditMogiFormProps) {
  const router = useRouter();
  const [playedAt, setPlayedAt] = useState(() => toLocalDateTimeInputValue(mogi.playedAt));
  const [raceCount, setRaceCount] = useState(mogi.raceCount.toString());
  const [roomNumber, setRoomNumber] = useState(mogi.roomNumber?.toString() ?? "");
  const [tier, setTier] = useState(mogi.tier ?? "");
  const [notes, setNotes] = useState(mogi.notes ?? "");
  const [sourceText, setSourceText] = useState(mogi.sourceText);
  const [penalties, setPenalties] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      mogi.penalties
        .filter((penalty) => penalty.penalty > 0)
        .map((penalty) => [penalty.name.toLowerCase(), penalty.penalty.toString()])
    )
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsedPlayers = useMemo(() => {
    const parsed = parseMogiPasteText(sourceText);
    if (!parsed.ok) return [];
    const names = parsed.teams.flatMap((team) =>
      team.players.flatMap((player) => [
        player.name,
        ...(player.substitution ? [player.substitution.name] : []),
      ])
    );
    return Array.from(new Set(names));
  }, [sourceText]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const result = await updateMogiAction({
      mogiId: mogi.id,
      playedAt: new Date(playedAt).toISOString(),
      raceCount: Number(raceCount) || DEFAULT_RACE_COUNT,
      roomNumber: roomNumber ? Number(roomNumber) : undefined,
      tier: tier || undefined,
      notes: notes || undefined,
      sourceText,
      penalties: parsedPlayers.map((name) => ({
        name,
        penalty: Number(penalties[name.toLowerCase()] ?? 0) || 0,
      })),
    });

    setPending(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }

    router.push(`/mogis/${result.mogiId}`);
    router.refresh();
  }
  const raceCountNumber = Number(raceCount) || DEFAULT_RACE_COUNT;

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="block text-sm font-medium" htmlFor="playedAt">
            Date and time
          </label>
          <input
            id="playedAt"
            type="datetime-local"
            step="60"
            value={playedAt}
            onChange={(event) => setPlayedAt(event.target.value)}
            required
            className={inputClass}
          />
        </div>

        <div>
          <label className="block text-sm font-medium" htmlFor="raceCount">
            Races
          </label>
          <input
            id="raceCount"
            type="number"
            min={1}
            max={99}
            value={raceCount}
            onChange={(event) => setRaceCount(event.target.value)}
            required
            className={inputClass}
          />
          <p className="mt-1 text-xs text-zinc-500">
            MMR x{formatRaceMultiplier(raceCountNumber)}
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium" htmlFor="tier">
            Tier
          </label>
          <input
            id="tier"
            value={tier}
            onChange={(event) => setTier(event.target.value)}
            placeholder="optional"
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium" htmlFor="roomNumber">
            Room #
          </label>
          <input
            id="roomNumber"
            type="number"
            value={roomNumber}
            onChange={(event) => setRoomNumber(event.target.value)}
            placeholder="optional"
            className={inputClass}
          />
        </div>

        <div>
          <label className="block text-sm font-medium" htmlFor="notes">
            Notes
          </label>
          <input
            id="notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="optional"
            className={inputClass}
          />
        </div>
      </div>

      <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <label className="block text-sm font-medium" htmlFor="sourceText">
          Result text
        </label>
        <textarea
          id="sourceText"
          value={sourceText}
          onChange={(event) => setSourceText(event.target.value)}
          rows={12}
          required
          className={`${inputClass} font-mono text-xs`}
        />
        <p className="mt-2 text-xs text-zinc-500">
          Saving this will re-parse the result, regenerate the Hlorenzi image, and recalculate
          this season&apos;s MMR history from this point onward.
        </p>
      </div>

      {parsedPlayers.length > 0 && (
        <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Penalties</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Optional MMR penalty applied after the normal result.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {parsedPlayers.map((name) => (
              <label key={name} className="block text-sm">
                <span className="text-zinc-500">{name}</span>
                <input
                  type="number"
                  min={0}
                  value={penalties[name.toLowerCase()] ?? ""}
                  onChange={(event) =>
                    setPenalties((current) => ({
                      ...current,
                      [name.toLowerCase()]: event.target.value,
                    }))
                  }
                  placeholder="0"
                  className={inputClass}
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
      >
        {pending ? "Saving and recalculating..." : "Save mogi"}
      </button>
    </form>
  );
}
