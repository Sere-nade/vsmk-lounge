"use client";

import Link from "next/link";
import { useState } from "react";
import { submitLineupTableAction } from "@/actions/lineup-table-actions";

/** Saves a finished table as an event of the active season. Only shown to admins. */
export function SubmitTableButton({
  tableText,
  disabled,
  mogiId,
  onSubmitted,
}: {
  tableText: () => string;
  disabled?: boolean;
  /** Event this table was already saved as */
  mogiId: string | null;
  onSubmitted: (mogiId: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    setPending(true);
    setMessage(null);
    try {
      const table = { tableText: tableText(), previousMogiId: mogiId };
      let result = await submitLineupTableAction(table);
      if (result.status === "new-players") {
        const names = result.names.join(", ");
        if (!window.confirm(`Not on the site yet: ${names}. Add as new and submit the table?`)) {
          setMessage("Not submitted. Check the names in the lineup.");
          return;
        }
        result = await submitLineupTableAction({ ...table, allowNewPlayers: true });
      }
      if (result.status === "submitted") {
        onSubmitted(result.mogiId);
      } else if (result.status === "duplicate") {
        onSubmitted(result.mogiId);
        setMessage("This table was already submitted, so nothing was added.");
      } else if (result.status === "error") {
        setMessage(result.error);
      }
    } catch {
      setMessage("Couldn't reach the site. Try again: a table is never added twice.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <button
        type="button"
        className="min-h-11 rounded bg-[#1b6ec2] px-4 font-semibold text-white hover:bg-[#2b80d6] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#1b6ec2]"
        disabled={disabled || pending}
        onClick={submit}
      >
        {pending ? "Submitting..." : "Submit table"}
      </button>
      {mogiId && !pending && (
        <p role="status" className="text-sm text-[#b0f442]">
          Submitted.{" "}
          <Link href={`/mogis/${mogiId}`} className="underline">
            View event
          </Link>{" "}
          or{" "}
          <Link href={`/admin/mogis/${mogiId}/edit`} className="underline">
            correct it
          </Link>
        </p>
      )}
      {message && (
        <p role="alert" className="text-sm text-amber-400">
          {message}
        </p>
      )}
    </div>
  );
}
