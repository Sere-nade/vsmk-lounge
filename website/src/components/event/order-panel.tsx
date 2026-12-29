"use client";

import { useState } from "react";
import type { EventState } from "@/components/event/event-state";
import { MkpcPanel } from "@/components/event/mkpc-panel";
import { activeButtonClass, buttonClass, CopyButton, Panel } from "@/components/event/ui";
import { bottomPlaces, rollCpuOrder } from "@/lib/cpu-order";
import { GP_COUNT, isComplete, type GpPoints } from "@/lib/event-table";
import { gpTracks } from "@/lib/event-tracks";
import { LINEUP_TIERS, type LineupEntry, type LineupPlayer } from "@/lib/lineup";
import { getRankForMmr, type RankTier } from "@/lib/ranks";

export function OrderPanel({
  event,
  update,
  entries,
  gps,
  players,
  rankTiers,
}: {
  event: EventState;
  update: (changes: Partial<EventState>) => void;
  entries: LineupEntry[];
  gps: GpPoints[];
  players: LineupPlayer[];
  rankTiers: RankTier[];
}) {
  const [gp, setGp] = useState(0);
  const cpus = entries.filter((entry) => !entry.human);
  // Alone, the last CPU picked in MKPC is the fastest. Online it's the first one.
  const online = entries.length - cpus.length > 1;
  const order = event.orders[gp];
  const picks = order && !online ? [...order].reverse() : order;

  const previous = gp > 0 ? gps[gp - 1] : null;
  const previousPoints = previous && isComplete(previous) ? previous.points : {};
  const limited = cpus.filter((cpu) => bottomPlaces(previousPoints[cpu.name]) !== null);

  function roll() {
    const orders = [...event.orders];
    orders[gp] = rollCpuOrder(cpus, rankTiers, previousPoints);
    update({ orders });
  }

  return (
    <Panel title="CPU order">
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: GP_COUNT }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={gp === i}
            className={gp === i ? activeButtonClass : buttonClass}
            onClick={() => setGp(i)}
          >
            GP {i + 1}
          </button>
        ))}
        <button type="button" className={buttonClass} disabled={cpus.length === 0} onClick={roll}>
          {order ? "Reroll" : "Roll"} GP {gp + 1} order
        </button>
        <CopyButton label="Copy order" disabled={!picks} text={() => (picks ?? []).join("\n")} />
      </div>

      {gp > 0 && !isComplete(gps[gp - 1]) && (
        <p className="text-sm text-amber-400">
          Add the GP {gp} points below first, so CPUs that scored 45 or more start near the bottom.
        </p>
      )}
      {limited.length > 0 && (
        <p className="text-sm text-zinc-300">
          {limited
            .map(
              (cpu) =>
                `${cpu.name} scored ${previousPoints[cpu.name]}: bottom ${bottomPlaces(previousPoints[cpu.name])}`
            )
            .join(" · ")}
        </p>
      )}

      {picks ? (
        <>
          <p className="text-sm text-zinc-400">
            Pick them in MKPC in this order. The {online ? "first" : "last"} one will be the
            strongest. Click a name to copy it.
          </p>
          <ol className="grid gap-x-4 text-sm sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-6">
            {picks.map((name, i) => {
              const mmr = cpus.find((cpu) => cpu.name === name)?.mmr ?? 0;
              const rank = getRankForMmr(mmr, rankTiers);
              const strongest = i === (online ? 0 : picks.length - 1);
              return (
                <li key={name} className="flex items-center gap-2 border-b border-[#454d55] py-1">
                  <span className="w-5 shrink-0 text-right text-zinc-500">{i + 1}</span>
                  <CopyButton
                    label={name}
                    text={() => name}
                    className="min-w-0 truncate text-left font-semibold hover:text-[#58a6ff]"
                  />
                  <span className="ml-auto shrink-0" style={{ color: rank.color }}>
                    {strongest ? "strongest" : rank.name}
                  </span>
                </li>
              );
            })}
          </ol>
          <MkpcPanel
            label={`Tier ${event.lineup?.tier ?? ""} GP ${gp + 1}`}
            played={{
              event: event.id,
              gp,
              humans: entries.filter((entry) => entry.human).map((entry) => entry.name),
            }}
            picks={picks.map((name) => ({
              name,
              skinId: players.find((player) => player.name === name)?.skinId ?? null,
            }))}
            tracks={{ list: event.trackList, names: gpTracks(event.tracks, gp) }}
            settings={LINEUP_TIERS.find((tier) => tier.name === event.lineup?.tier)}
          />
        </>
      ) : (
        <p className="text-sm text-zinc-400">
          {cpus.length === 0
            ? "Draw a lineup first."
            : `Roll the order of the ${cpus.length} CPUs for GP ${gp + 1}.`}
        </p>
      )}
    </Panel>
  );
}
