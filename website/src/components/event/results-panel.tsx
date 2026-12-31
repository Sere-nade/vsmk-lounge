"use client";

import type { EventState } from "@/components/event/event-state";
import { Standings } from "@/components/event/standings";
import { SubmitTableButton } from "@/components/event/submit-table-button";
import { buttonClass, CopyButton, Panel } from "@/components/event/ui";
import {
  hlorenziTable,
  isComplete,
  loungeTable,
  rankTeams,
  type GpPoints,
  type PointSystem,
} from "@/lib/event-table";
import type { Lineup } from "@/lib/lineup";
import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";

export function ResultsPanel({
  event,
  update,
  lineup,
  gps,
  isAdmin,
}: {
  event: EventState;
  update: (changes: Partial<EventState>) => void;
  lineup: Lineup;
  gps: GpPoints[];
  isAdmin: boolean;
}) {
  const label = MOGI_FORMAT_LABELS[lineup.format];
  const done = gps.every(isComplete);
  const points = gps.map((gp) => gp.points);

  function setText(gp: number, text: string) {
    update({ gpTexts: event.gpTexts.map((old, i) => (i === gp ? text : old)) });
  }

  return (
    <Panel title="Points and table">
      <p className="text-sm text-zinc-400">
        Click &quot;Send points&quot; in MKPC&apos;s VSMK box and the points of each GP arrive here.
        You can also type them: one name|points line per player.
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
          </div>
        ))}
      </div>
      {Object.keys(event.aliases).length > 0 && (
        <button type="button" className={buttonClass} onClick={() => update({ aliases: {} })}>
          Forget name links
        </button>
      )}
      {done && <Standings teams={rankTeams(lineup, points)} gps={points} />}
      {isAdmin && (
        <SubmitTableButton
          key={event.id}
          disabled={!done}
          mogiId={event.mogiId}
          tableText={() => loungeTable(lineup, label, points, event.pointSystem)}
          onSubmitted={(mogiId) => update({ mogiId })}
        />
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
          text={() => loungeTable(lineup, label, points, event.pointSystem)}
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
