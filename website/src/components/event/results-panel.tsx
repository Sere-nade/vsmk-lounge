"use client";

import { useState } from "react";
import type { EventState } from "@/components/event/event-state";
import { buttonClass, CopyButton, Panel } from "@/components/event/ui";
import {
  hlorenziTable,
  isComplete,
  loungeTable,
  randomGpText,
  rankTeams,
  type GpPoints,
  type PointSystem,
} from "@/lib/event-table";
import { LineupError, type Lineup } from "@/lib/lineup";
import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import type { RankTier } from "@/lib/ranks";

export function ResultsPanel({
  event,
  update,
  lineup,
  gps,
  rankTiers,
}: {
  event: EventState;
  update: (changes: Partial<EventState>) => void;
  lineup: Lineup;
  gps: GpPoints[];
  rankTiers: RankTier[];
}) {
  const [message, setMessage] = useState<string | null>(null);
  const entries = lineup.teams.flat();
  const label = MOGI_FORMAT_LABELS[lineup.format];
  const done = gps.every(isComplete);
  const points = gps.map((gp) => gp.points);

  function setText(gp: number, text: string) {
    update({ gpTexts: event.gpTexts.map((old, i) => (i === gp ? text : old)) });
  }

  function invent(gp: number) {
    try {
      setText(gp, randomGpText(entries, rankTiers, event.pointSystem));
      setMessage(null);
    } catch (error) {
      if (!(error instanceof LineupError)) throw error;
      setMessage(error.message);
    }
  }

  return (
    <Panel title="Points and table">
      <p className="text-sm text-zinc-400">
        After each GP, paste the bot&apos;s message from #points-bot (one name|points line per
        player). Random points are only for events played without the game.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        {gps.map((gp, i) => (
          <div key={i} className="min-w-0 space-y-2">
            <label className="block text-sm">
              <span className="text-zinc-300">GP {i + 1} points</span>
              <textarea
                rows={12}
                value={event.gpTexts[i]}
                onChange={(e) => setText(i, e.target.value)}
                className="lounge-input mt-1 font-mono text-sm"
              />
            </label>
            <GpStatus gp={gp} empty={!event.gpTexts[i].trim()} />
            {gp.error === null &&
              gp.unmatched.map((skin) => (
                <label key={skin} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{skin} is</span>
                  <select
                    className="lounge-input !w-40"
                    value=""
                    onChange={(e) =>
                      update({ aliases: { ...event.aliases, [skin.toLowerCase()]: e.target.value } })
                    }
                  >
                    <option value="">Choose...</option>
                    {gp.missing.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
              ))}
            <button type="button" className={buttonClass} onClick={() => invent(i)}>
              Random points
            </button>
          </div>
        ))}
      </div>
      {Object.keys(event.aliases).length > 0 && (
        <button type="button" className={buttonClass} onClick={() => update({ aliases: {} })}>
          Forget name links
        </button>
      )}
      {message && (
        <p role="alert" className="text-sm text-amber-400">
          {message}
        </p>
      )}

      {done && (
        <ol className="text-sm">
          {rankTeams(lineup, points).map((team) => (
            <li
              key={team.players[0].name}
              className="flex gap-3 border-b border-[#454d55] py-1.5"
            >
              <span className="w-6 text-right text-zinc-400">{team.rank}</span>
              <span className="min-w-0 flex-1">{team.players.map((p) => p.name).join(", ")}</span>
              <span className="font-semibold">{team.total}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-zinc-300">Table style</span>
          <select
            className="lounge-input !w-32"
            value={event.pointSystem}
            onChange={(e) => update({ pointSystem: e.target.value as PointSystem })}
          >
            <option value="MK8DX">MK8DX</option>
            <option value="MKWII">MKWii</option>
          </select>
        </label>
        <CopyButton
          label="Copy empty table"
          text={() => hlorenziTable(lineup, label, [], event.pointSystem)}
        />
        <CopyButton
          label="Copy table for hlorenzi"
          disabled={!done}
          text={() => hlorenziTable(lineup, label, points, event.pointSystem)}
        />
        <CopyButton
          label="Copy for the Lounge admin form"
          disabled={!done}
          text={() => loungeTable(lineup, points)}
        />
      </div>
    </Panel>
  );
}

function GpStatus({ gp, empty }: { gp: GpPoints; empty: boolean }) {
  if (empty) return <p className="text-sm text-zinc-500">No points yet</p>;
  if (isComplete(gp)) return <p className="text-sm text-[#b0f442]">All players found</p>;
  return (
    <p className="text-sm text-amber-400">
      {gp.error ??
        (gp.unmatched.length > 0
          ? "Some names differ from the lineup. Link them below:"
          : `Missing: ${gp.missing.join(", ")}`)}
    </p>
  );
}
