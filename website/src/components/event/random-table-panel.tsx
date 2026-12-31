"use client";

import { useState } from "react";
import { Standings } from "@/components/event/standings";
import { SubmitTableButton } from "@/components/event/submit-table-button";
import { CopyButton, Panel } from "@/components/event/ui";
import type { MogiFormat } from "@/generated/prisma/enums";
import {
  hlorenziTable,
  loungeTable,
  randomTable,
  rankTeams,
  type PointSystem,
  type RandomTable,
} from "@/lib/event-table";
import {
  LINEUP_TIERS,
  LineupError,
  randomFormat,
  randomTier,
  type LineupPlayer,
} from "@/lib/lineup";
import { MOGI_FORMAT_LABELS, MOGI_FORMATS } from "@/lib/mogi-format";
import type { RankTier } from "@/lib/ranks";

const RANDOM = "random";

/** Results of an event between CPUs only. Separate from the event in progress above. */
export function RandomTablePanel({
  players,
  rankTiers,
  isAdmin,
}: {
  players: LineupPlayer[];
  rankTiers: RankTier[];
  isAdmin: boolean;
}) {
  const [tier, setTier] = useState(RANDOM);
  const [mode, setMode] = useState<string>(RANDOM);
  const [system, setSystem] = useState<PointSystem>("MK8DX");
  const [table, setTable] = useState<RandomTable | null>(null);
  const [mogiId, setMogiId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function generate() {
    try {
      setTable(
        randomTable(
          tier === RANDOM ? randomTier() : tier,
          mode === RANDOM ? randomFormat() : (mode as MogiFormat),
          players,
          rankTiers,
          system
        )
      );
      setMogiId(null);
      setMessage(null);
    } catch (error) {
      if (!(error instanceof LineupError)) throw error;
      setMessage(error.message);
    }
  }

  const label = table ? MOGI_FORMAT_LABELS[table.lineup.format] : "";

  return (
    <Panel title="Random table">
      <p className="text-sm text-zinc-400">
        A finished event with 12 CPUs. Their points come from their rank and some luck.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="text-zinc-300">Tier</span>
          <select
            className="lounge-input mt-1"
            value={tier}
            onChange={(e) => setTier(e.target.value)}
          >
            <option value={RANDOM}>Random</option>
            {LINEUP_TIERS.map((t) => (
              <option key={t.name} value={t.name}>
                Tier {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="text-zinc-300">Mode</span>
          <select
            className="lounge-input mt-1"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value={RANDOM}>Random</option>
            {MOGI_FORMATS.map((format) => (
              <option key={format} value={format}>
                {MOGI_FORMAT_LABELS[format]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="text-zinc-300">Table style</span>
          <select
            className="lounge-input mt-1"
            value={system}
            onChange={(e) => setSystem(e.target.value as PointSystem)}
          >
            <option value="MK8DX">MK8DX</option>
            <option value="MKWII">MKWii</option>
          </select>
        </label>
        <button
          type="button"
          className="min-h-11 rounded bg-[#1b6ec2] px-4 font-semibold text-white hover:bg-[#2b80d6]"
          onClick={generate}
        >
          Generate table
        </button>
      </div>
      {message && (
        <p role="alert" className="text-sm text-amber-400">
          {message}
        </p>
      )}
      {table && (
        <>
          <h3 className="text-lg font-semibold">
            Tier {table.lineup.tier} {label}
          </h3>
          <Standings teams={rankTeams(table.lineup, table.gps)} gps={table.gps} />
          {isAdmin && (
            <SubmitTableButton
              key={JSON.stringify(table.gps)}
              mogiId={mogiId}
              tableText={() => loungeTable(table.lineup, label, table.gps, table.system)}
              onSubmitted={setMogiId}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <CopyButton
              label="Copy table for hlorenzi"
              text={() => hlorenziTable(table.lineup, label, table.gps, table.system)}
            />
            <CopyButton
              label="Copy for the Lounge admin form"
              text={() => loungeTable(table.lineup, label, table.gps, table.system)}
            />
          </div>
        </>
      )}
    </Panel>
  );
}
