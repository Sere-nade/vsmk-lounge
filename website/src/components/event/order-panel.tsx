"use client";

import { useState } from "react";
import type { EventState } from "@/components/event/event-state";
import { MkpcPanel } from "@/components/event/mkpc-panel";
import { activeButtonClass, buttonClass, CopyButton, Panel } from "@/components/event/ui";
import { bottomPlaces, rollCpuOrder } from "@/lib/cpu-order";
import { cpuSkills } from "@/lib/cpu-skill";
import { GP_COUNT, isComplete, type GpPoints } from "@/lib/event-table";
import { gpTracks, RACES_PER_GP, tracksFrom } from "@/lib/event-tracks";
import { LINEUP_TIERS, teamTag, type LineupEntry, type LineupPlayer } from "@/lib/lineup";
import type { MkpcTeams } from "@/lib/mkpc-picks";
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
  // Alone, the helper gives each CPU the skill of its rank. Online, MKPC decides it from the
  // picking order: the first one is the strongest.
  const online = entries.length - cpus.length > 1;
  const voting = !online && event.trackMode === "vote";
  const skills = online ? null : cpuSkills(cpus);
  const order = event.orders[gp];
  const byRank = () =>
    [...cpus].sort((a, b) => (a.mmr ?? 0) - (b.mmr ?? 0)).map((cpu) => cpu.name);
  const picks = online ? order : cpus.length > 0 ? byRank() : null;

  const previous = gp > 0 ? gps[gp - 1] : null;
  const previousPoints = previous && isComplete(previous) ? previous.points : {};
  const limited = cpus.filter((cpu) => online && bottomPlaces(previousPoints[cpu.name]) !== null);

  /** Alone, the helper sets up the teams in MKPC, with their tags. */
  function mkpcTeams(names: string[]): MkpcTeams | null {
    const { lineup } = event;
    if (online || !lineup || lineup.format === "FFA") return null;
    const teamOf = (name: string) =>
      lineup.teams.findIndex((team) => team.some((entry) => entry.name === name));
    return {
      tags: lineup.teams.map((_, i) => teamTag(lineup, i)),
      humans: entries.filter((entry) => entry.human).map((entry) => teamOf(entry.name)),
      picks: names.map(teamOf),
    };
  }

  function roll() {
    const orders = [...event.orders];
    orders[gp] = rollCpuOrder(cpus, rankTiers, previousPoints);
    update({ orders });
  }

  return (
    <Panel title={online ? "CPU order" : "CPUs"}>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: GP_COUNT }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={gp === i}
            className={gp === i ? activeButtonClass : buttonClass}
            onClick={() => setGp(i)}
          >
            {online ? `GP ${i + 1}` : i === 0 ? "All 12 races" : `From race ${i * RACES_PER_GP + 1}`}
          </button>
        ))}
        {online && (
          <button type="button" className={buttonClass} onClick={roll}>
            {order ? "Reroll" : "Roll"} GP {gp + 1} order
          </button>
        )}
        <CopyButton label="Copy order" disabled={!picks} text={() => (picks ?? []).join("\n")} />
      </div>

      {!online && gp > 0 && (
        <p className="text-sm text-zinc-300">
          Only if you had to leave MKPC in the middle of the event. The GPs already played keep
          their points.
        </p>
      )}
      {online && gp > 0 && !isComplete(gps[gp - 1]) && (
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
            {online
              ? "Pick them in MKPC in this order. The first one will be the strongest."
              : "Each CPU's speed comes from its MMR, compared to the other CPUs. With the bookmark, the picking order doesn't matter. There's also some luck in every race."}{" "}
            Click a name to copy it.
          </p>
          <ol className="grid grid-cols-1 gap-x-4 text-sm sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-6">
            {picks.map((name, i) => {
              const mmr = cpus.find((cpu) => cpu.name === name)?.mmr ?? 0;
              const rank = getRankForMmr(mmr, rankTiers);
              const skill = skills?.get(name) ?? 1;
              return (
                <li key={name} className="flex items-center gap-2 border-b border-[#454d55] py-1">
                  <span className="w-5 shrink-0 text-right text-zinc-500">{i + 1}</span>
                  <CopyButton
                    label={name}
                    text={() => name}
                    className="min-w-0 truncate text-left font-semibold hover:text-[#58a6ff]"
                  />
                  <span className="ml-auto shrink-0" style={{ color: rank.color }}>
                    {online && i === 0 ? "strongest" : rank.name}
                  </span>
                  {skills && (
                    <span className="w-14 shrink-0 text-right tabular-nums text-zinc-300">
                      {skill >= 1 ? "+" : "\u2212"}
                      {Math.abs((skill - 1) * 100).toFixed(1)}%
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <MkpcPanel
            label={
              `Tier ${event.lineup?.tier ?? ""}` +
              (online ? ` GP ${gp + 1}` : gp > 0 ? ` from race ${gp * RACES_PER_GP + 1}` : "")
            }
            played={{
              event: event.id,
              gp,
              humans: entries.filter((entry) => entry.human).map((entry) => entry.name),
              teams: mkpcTeams(picks),
            }}
            picks={picks.map((name) => ({
              name,
              skinId: players.find((player) => player.name === name)?.skinId ?? null,
              skill: skills?.get(name) ?? null,
            }))}
            tracks={{
              list: event.trackList,
              names: online
                ? gpTracks(event.tracks, gp)
                : tracksFrom(voting ? [] : event.tracks, gp),
              vote: voting,
            }}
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
