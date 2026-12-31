"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { EMPTY_RESULTS, NEW_EVENT, useEventState } from "@/components/event/event-state";
import { OrderPanel } from "@/components/event/order-panel";
import { RandomTablePanel } from "@/components/event/random-table-panel";
import { ResultsPanel } from "@/components/event/results-panel";
import { TracksPanel } from "@/components/event/tracks-panel";
import { buttonClass, CopyButton } from "@/components/event/ui";
import type { MogiFormat } from "@/generated/prisma/enums";
import { GP_COUNT, readGpPoints } from "@/lib/event-table";
import {
  cleanTag,
  cpuPool,
  drawLineup,
  isMmrInTier,
  LINEUP_TIERS,
  LineupError,
  lineupText,
  LOBBY_SIZE,
  MODE_ODDS,
  parseHumans,
  randomFormat,
  randomTier,
  swapCpu,
  teamTag,
  type Lineup,
  type LineupEntry,
  type LineupPlayer,
} from "@/lib/lineup";
import { MOGI_FORMAT_LABELS, MOGI_FORMATS } from "@/lib/mogi-format";
import { decodePoints, LINEUP_WINDOW } from "@/lib/mkpc-points";
import { getRankForMmr, type RankTier } from "@/lib/ranks";

const RANDOM = "random";

/** Colors MKPC gives to its teams, in its order. */
const MKPC_TEAM_COLORS = ["#6699ff", "#ff5f5f", "#66d966", "#ffdd33", "#ff9933", "#ff77ff"];

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Runs something that can throw a LineupError and returns either the value or its message. */
function attempt<T>(action: () => T): { value: T; error: null } | { value: null; error: string } {
  try {
    return { value: action(), error: null };
  } catch (error) {
    if (error instanceof LineupError) return { value: null, error: error.message };
    throw error;
  }
}

export function LineupPicker({
  players,
  rankTiers,
  seasonName,
  isAdmin,
}: {
  players: LineupPlayer[];
  rankTiers: RankTier[];
  seasonName: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [event, update] = useEventState();
  const { tier, mode, humanText, lineup, gpTexts, aliases } = event;
  const [message, setMessage] = useState<string | null>(null);
  const [received, setReceived] = useState<string | null>(null);
  const receivedRef = useRef<HTMLParagraphElement>(null);
  const entries = useMemo(() => lineup?.teams.flat() ?? [], [lineup]);
  const gps = useMemo(
    () => gpTexts.map((text) => readGpPoints(text, entries, aliases)),
    [gpTexts, entries, aliases]
  );

  // A tab left open between events would draw from old MMR, so reload the players
  // whenever the visitor comes back to it.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  // "Send points" in MKPC puts the points in this page's address
  const receivePoints = useEffectEvent(() => {
    const sent = decodePoints(window.location.hash);
    if (!sent) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (!lineup || sent.event !== event.id) {
      setReceived("These points are from another event, so they weren't added.");
      return;
    }
    update({
      // An older GP may have been corrected by hand since it was sent
      gpTexts: gpTexts.map((text, gp) =>
        gp === sent.latest || !text.trim() ? (sent.texts.get(gp) ?? text) : text
      ),
      // Tracks played in another browser are unknown to the helper
      ...(sent.tracks.length > 0
        ? { tracks: sent.tracks.map((track, i) => track ?? event.tracks[i] ?? "-") }
        : {}),
    });
    const next = sent.latest + 2;
    const online = entries.filter((entry) => entry.human).length > 1;
    const nextStep = online ? `Next: roll the GP ${next} order.` : "Go on with the next race in MKPC.";
    setReceived(
      `GP ${sent.latest + 1} points received. ` +
        (next <= GP_COUNT ? nextStep : isAdmin ? "The table is ready to submit." : "The table is ready to copy.")
    );
  });
  useEffect(() => {
    window.name = LINEUP_WINDOW;
    const onAddress = () => receivePoints();
    const firstCheck = setTimeout(onAddress);
    window.addEventListener("hashchange", onAddress);
    return () => {
      clearTimeout(firstCheck);
      window.removeEventListener("hashchange", onAddress);
    };
  }, []);
  useEffect(() => {
    if (received) receivedRef.current?.scrollIntoView({ block: "start" });
  }, [received]);

  const humans = parseHumans(humanText);
  const cpuCount = LOBBY_SIZE - humans.length;
  const selectedTier = LINEUP_TIERS.find((t) => t.name === tier);
  const available = selectedTier
    ? attempt(() => cpuPool(tier, humans, players, rankTiers).length)
    : null;

  function draw() {
    if (
      gpTexts.some((text) => text.trim()) &&
      !window.confirm("Draw a new lineup? This clears the GP points and the CPU orders.")
    ) {
      return;
    }
    const result = attempt(() =>
      drawLineup(
        tier === RANDOM ? randomTier() : tier,
        mode === RANDOM ? randomFormat() : (mode as MogiFormat),
        humans,
        players,
        rankTiers
      )
    );
    setMessage(result.error);
    if (result.value) {
      update({
        id: crypto.randomUUID(),
        lineup: result.value,
        ...EMPTY_RESULTS,
        // Voted tracks belong to the event they were played in
        ...(event.trackMode === "vote" ? { tracks: [] } : {}),
      });
      setReceived(null);
    }
  }

  function swap(name: string) {
    if (!lineup) return;
    const result = attempt(() => swapCpu(lineup, name, players, rankTiers));
    // The orders were rolled for the old CPU's rank, so they need a new roll
    if (result.value) update({ lineup: result.value, orders: EMPTY_RESULTS.orders });
    setMessage(
      result.value ? null : (result.error ?? `No other CPU is available in tier ${lineup.tier}.`)
    );
  }

  function startOver() {
    if (!window.confirm("Start a new event? This clears the lineup, tracks, orders and points.")) {
      return;
    }
    update({ ...NEW_EVENT, tier, mode, humanText });
    setMessage(null);
    setReceived(null);
  }

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-[20rem_1fr]">
        <form
          className="lounge-panel space-y-4 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            draw();
          }}
        >
          <label className="block text-sm">
            <span className="text-zinc-300">Tier</span>
            <select
              value={tier}
              onChange={(e) => update({ tier: e.target.value })}
              className="lounge-input mt-1"
            >
              <option value={RANDOM}>Random</option>
              {LINEUP_TIERS.map((t) => (
                <option key={t.name} value={t.name}>
                  Tier {t.name}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-zinc-400">
              {selectedTier
                ? `${selectedTier.low} to ${selectedTier.high}`
                : `Any tier except ${LINEUP_TIERS.filter((t) => !t.inRandom).map((t) => t.name).join(", ")}`}
            </span>
            {available && (
              <span
                className={`block ${
                  available.value === null || available.value < cpuCount
                    ? "text-amber-400"
                    : "text-zinc-400"
                }`}
              >
                {available.error ?? `${plural(available.value ?? 0, "CPU")} available`}
              </span>
            )}
          </label>

          <label className="block text-sm">
            <span className="text-zinc-300">Mode</span>
            <select
              value={mode}
              onChange={(e) => update({ mode: e.target.value })}
              className="lounge-input mt-1"
            >
              <option value={RANDOM}>Random</option>
              {MOGI_FORMATS.map((format) => (
                <option key={format} value={format}>
                  {MOGI_FORMAT_LABELS[format]} ({MODE_ODDS[format]}%)
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="text-zinc-300">Human players, one name per line</span>
            <textarea
              value={humanText}
              onChange={(e) => update({ humanText: e.target.value })}
              rows={5}
              className="lounge-input mt-1"
            />
            <span className={cpuCount < 0 ? "text-amber-400" : "text-zinc-400"}>
              {cpuCount < 0
                ? `Too many players (max ${LOBBY_SIZE})`
                : `${plural(humans.length, "human")} + ${plural(cpuCount, "CPU")}`}
            </span>
          </label>

          <button
            type="submit"
            className="w-full rounded bg-[#1b6ec2] px-4 py-3 text-lg font-semibold text-white hover:bg-[#2b80d6]"
          >
            Draw lineup
          </button>
          <button type="button" className={`w-full ${buttonClass}`} onClick={startOver}>
            New event
          </button>
          {message && (
            <p role="alert" className="text-sm text-amber-400">
              {message}
            </p>
          )}
          <p className="text-xs text-zinc-500">
            {players.length} players from {seasonName}
          </p>
        </form>

        {lineup ? (
          <LineupResult
            lineup={lineup}
            rankTiers={rankTiers}
            onSwap={swap}
            onTag={(team, text) => {
              const tags = lineup.teams.map((_, i) => lineup.tags?.[i] ?? "");
              tags[team] = cleanTag(text);
              update({ lineup: { ...lineup, tags } });
            }}
          />
        ) : (
          <p className="lounge-panel p-6 text-center text-zinc-400">
            Choose a tier and a mode, add the humans, then draw.
          </p>
        )}
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <TracksPanel
          event={event}
          update={update}
          online={entries.filter((entry) => entry.human).length > 1}
        />
        <OrderPanel
          event={event}
          update={update}
          entries={entries}
          gps={gps}
          players={players}
          rankTiers={rankTiers}
        />
      </div>
      {received && (
        <p ref={receivedRef} role="status" className="lounge-panel p-3 font-semibold text-[#b0f442]">
          {received}
        </p>
      )}
      {lineup && (
        <ResultsPanel event={event} update={update} lineup={lineup} gps={gps} isAdmin={isAdmin} />
      )}
      <RandomTablePanel players={players} rankTiers={rankTiers} isAdmin={isAdmin} />
    </div>
  );
}

function LineupResult({
  lineup,
  rankTiers,
  onSwap,
  onTag,
}: {
  lineup: Lineup;
  rankTiers: RankTier[];
  onSwap: (name: string) => void;
  onTag: (team: number, text: string) => void;
}) {
  const humans = lineup.teams.flat().filter((entry) => entry.human);
  const unknown = humans.filter((entry) => entry.mmr === null);
  const outside = humans.filter(
    (entry) =>
      entry.mmr !== null &&
      attempt(() => isMmrInTier(entry.mmr ?? 0, lineup.tier, rankTiers)).value === false
  );
  const isFfa = lineup.format === "FFA";
  const tags = lineup.teams.map((_, i) => teamTag(lineup, i).toLowerCase());
  const sameTags = !isFfa && new Set(tags).size < tags.length;

  return (
    <section aria-label="Lineup" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold">
          Tier {lineup.tier} {MOGI_FORMAT_LABELS[lineup.format]}
        </h2>
        <CopyButton
          label="Copy lineup"
          text={() => lineupText(lineup, MOGI_FORMAT_LABELS[lineup.format])}
        />
      </div>
      {outside.length > 0 && (
        <p className="mb-2 text-sm text-amber-400">
          Outside this tier&apos;s rank range: {outside.map((entry) => entry.name).join(", ")}
        </p>
      )}
      {unknown.length > 0 && (
        <p className="mb-2 text-sm text-amber-400">
          Not on the leaderboard: {unknown.map((entry) => entry.name).join(", ")}
        </p>
      )}
      {sameTags && (
        <p className="mb-2 text-sm text-amber-400">
          Two teams have the same tag. Change one of them to tell the teams apart.
        </p>
      )}
      <div className={`grid gap-3 ${isFfa ? "" : "md:grid-cols-2"}`}>
        {lineup.teams.map((team, i) => (
          <div
            key={i}
            className="lounge-panel min-w-0 border-l-4 p-3"
            style={{ borderColor: isFfa ? "transparent" : MKPC_TEAM_COLORS[i] }}
          >
            {!isFfa && (
              <label className="mb-1 flex items-center gap-2 text-sm text-zinc-400">
                Team tag
                <input
                  value={lineup.tags?.[i] ?? ""}
                  placeholder={String(i + 1)}
                  onChange={(e) => onTag(i, e.target.value)}
                  className="lounge-input !min-h-9 !w-20 !py-1 text-center text-lg font-bold"
                  style={{ color: MKPC_TEAM_COLORS[i] }}
                />
              </label>
            )}
            <ul className="divide-y divide-[#454d55]">
              {team.map((entry) => (
                <PlayerRow
                  key={entry.name}
                  entry={entry}
                  rankTiers={rankTiers}
                  onSwap={onSwap}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function PlayerRow({
  entry,
  rankTiers,
  onSwap,
}: {
  entry: LineupEntry;
  rankTiers: RankTier[];
  onSwap: (name: string) => void;
}) {
  const rank = entry.mmr === null ? null : getRankForMmr(entry.mmr, rankTiers);
  return (
    <li className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <div className={`truncate font-semibold ${entry.human ? "text-[#b0f442]" : ""}`}>
          {entry.name}
        </div>
        {rank && (
          <div className="text-sm">
            <span style={{ color: rank.color }}>{rank.name}</span>{" "}
            <span className="text-zinc-400">{entry.mmr}</span>
          </div>
        )}
      </div>
      {entry.human ? (
        <span className="text-sm text-[#b0f442]">Human</span>
      ) : (
        <button
          type="button"
          className={buttonClass}
          aria-label={`Swap ${entry.name}`}
          onClick={() => onSwap(entry.name)}
        >
          Swap
        </button>
      )}
    </li>
  );
}
