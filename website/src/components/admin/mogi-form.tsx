"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createMogiAction } from "@/actions/mogi-actions";
import { ensurePlayersExistAction } from "@/actions/player-actions";
import { parseMogiPasteText } from "@/lib/mogi-paste-parser";
import { tierFromTableText } from "@/lib/mogi-tier";
import {
  MOGI_FORMATS,
  MOGI_FORMAT_LABELS,
  MOGI_FORMAT_SHAPE,
  DEFAULT_RACE_COUNT,
  RACES_PER_MOGI,
  formatRaceMultiplier,
  getFormatForShape,
  inferRaceCountFromScoreColumnCount,
} from "@/lib/mogi-format";
import type { MogiFormat } from "@/generated/prisma/enums";

type SubstitutionSlot = {
  enabled: boolean;
  playerId: string;
  subInRace: string;
  penalty: string;
  raceScores: string[];
};
type PlayerSlot = {
  playerId: string;
  penalty: string;
  raceScores: string[];
  isNew?: boolean;
  substitution?: SubstitutionSlot;
};
type TeamState = { tag: string; players: PlayerSlot[] };
type PlayerOption = { id: string; name: string; mmr: number };

function emptyScores(count = RACES_PER_MOGI): string[] {
  return Array.from({ length: count }, () => "");
}

function makePlayerSlot(scoreColumnCount = RACES_PER_MOGI): PlayerSlot {
  return {
    playerId: "",
    penalty: "",
    raceScores: emptyScores(scoreColumnCount),
  };
}

function makeSubstitution(scoreColumnCount: number): SubstitutionSlot {
  return {
    enabled: true,
    playerId: "",
    subInRace: "3",
    penalty: "",
    raceScores: emptyScores(scoreColumnCount),
  };
}

function makeTeams(format: MogiFormat): TeamState[] {
  const shape = MOGI_FORMAT_SHAPE[format];
  return Array.from({ length: shape.teamCount }, () => ({
    tag: "",
    players: Array.from({ length: shape.teamSize }, () => makePlayerSlot()),
  }));
}

function currentLocalDateTime(): string {
  const now = new Date();
  const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return localTime.toISOString().slice(0, 16);
}

const inputClass =
  "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

export function MogiForm({
  seasonId,
  category,
  players,
}: {
  seasonId: string;
  category?: string;
  players: PlayerOption[];
}) {
  const router = useRouter();
  const [localPlayers, setLocalPlayers] = useState<PlayerOption[]>(players);
  const [format, setFormat] = useState<MogiFormat>("FFA");
  const [teams, setTeams] = useState<TeamState[]>(() => makeTeams("FFA"));
  const [playedAt, setPlayedAt] = useState(currentLocalDateTime());
  const [raceCount, setRaceCount] = useState(String(DEFAULT_RACE_COUNT));
  const [roomNumber, setRoomNumber] = useState("");
  const [tier, setTier] = useState("");
  const [notes, setNotes] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function handleFormatChange(next: MogiFormat) {
    setFormat(next);
    setTeams(makeTeams(next));
  }

  async function handleParse() {
    const result = parseMogiPasteText(pasteText);
    if (!result.ok) {
      setParseError(result.error);
      return;
    }

    const teamCount = result.teams.length;
    const teamSize = result.teams[0].players.length;
    const detectedFormat = getFormatForShape(teamCount, teamSize);
    if (!detectedFormat) {
      setParseError(
        `Parsed ${teamCount} teams of ${teamSize} - no format matches that shape.`
      );
      return;
    }

    setParseError(null);
    setParsing(true);

    // Any parsed name not already in the DB gets created automatically at the active
    // season's starting MMR - the admin can fix up their real placement MMR afterward.
    const allNames = result.teams.flatMap((t) =>
      t.players.flatMap((p) => [
        p.name,
        ...(p.substitution ? [p.substitution.name] : []),
      ])
    );
    const resolved = await ensurePlayersExistAction(allNames, seasonId);
    const byLowerName = new Map(resolved.map((p) => [p.name.toLowerCase(), p]));

    setLocalPlayers((prev) => {
      const byId = new Map(prev.map((p) => [p.id, p]));
      for (const p of resolved) byId.set(p.id, { id: p.id, name: p.name, mmr: p.mmr });
      return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
    });

    setFormat(detectedFormat);
    const tableTier = tierFromTableText(pasteText);
    if (tableTier) setTier(tableTier);
    const scoreColumnCount = result.teams[0]?.players[0]?.scores.length ?? RACES_PER_MOGI;
    setRaceCount(String(inferRaceCountFromScoreColumnCount(scoreColumnCount)));
    setTeams(
      result.teams.map((t) => ({
        tag: t.tag,
        players: t.players.map((p) => {
          const match = byLowerName.get(p.name.toLowerCase())!;
          const substitution = p.substitution
            ? {
                parsed: p.substitution,
                player: byLowerName.get(p.substitution.name.toLowerCase())!,
              }
            : null;
          return {
            playerId: match.id,
            penalty: "",
            raceScores: p.scores.map((score) => (score === 0 ? "" : String(score))),
            isNew: match.wasCreated,
            substitution: substitution
              ? {
                  enabled: true,
                  playerId: substitution.player.id,
                  subInRace: String(substitution.parsed.subInRace),
                  penalty: "",
                  raceScores: substitution.parsed.scores.map((score) =>
                    score === 0 ? "" : String(score)
                  ),
                }
              : undefined,
          };
        }),
      }))
    );
    setParsing(false);
  }

  function updateTag(teamIndex: number, tag: string) {
    setTeams((prev) => prev.map((t, i) => (i === teamIndex ? { ...t, tag } : t)));
  }

  function updatePlayerId(teamIndex: number, slotIndex: number, playerId: string) {
    setTeams((prev) =>
      prev.map((t, i) =>
        i === teamIndex
          ? {
              ...t,
              players: t.players.map((p, j) =>
                j === slotIndex ? { ...p, playerId, isNew: false } : p
              ),
            }
          : t
      )
    );
  }

  function updateRaceScore(teamIndex: number, slotIndex: number, raceIndex: number, value: string) {
    setTeams((prev) =>
      prev.map((t, i) =>
        i === teamIndex
          ? {
              ...t,
              players: t.players.map((p, j) =>
                j === slotIndex
                  ? { ...p, raceScores: p.raceScores.map((s, k) => (k === raceIndex ? value : s)) }
                  : p
              ),
            }
          : t
      )
    );
  }

  function updatePlayerPenalty(teamIndex: number, slotIndex: number, value: string) {
    setTeams((prev) =>
      prev.map((t, i) =>
        i === teamIndex
          ? {
              ...t,
              players: t.players.map((p, j) => (j === slotIndex ? { ...p, penalty: value } : p)),
            }
          : t
      )
    );
  }

  function toggleSubstitution(teamIndex: number, slotIndex: number) {
    setTeams((prev) =>
      prev.map((t, i) =>
        i === teamIndex
          ? {
              ...t,
              players: t.players.map((p, j) =>
                j === slotIndex
                  ? {
                      ...p,
                      substitution: p.substitution?.enabled
                        ? undefined
                        : makeSubstitution(p.raceScores.length),
                    }
                  : p
              ),
            }
          : t
      )
    );
  }

  function updateSubstitution(
    teamIndex: number,
    slotIndex: number,
    value: Partial<Omit<SubstitutionSlot, "raceScores">>
  ) {
    setTeams((prev) =>
      prev.map((t, i) =>
        i === teamIndex
          ? {
              ...t,
              players: t.players.map((p, j) =>
                j === slotIndex
                  ? {
                      ...p,
                      substitution: {
                        ...(p.substitution ?? makeSubstitution(p.raceScores.length)),
                        ...value,
                        enabled: true,
                      },
                    }
                  : p
              ),
            }
          : t
      )
    );
  }

  function updateSubRaceScore(
    teamIndex: number,
    slotIndex: number,
    raceIndex: number,
    value: string
  ) {
    setTeams((prev) =>
      prev.map((t, i) =>
        i === teamIndex
          ? {
              ...t,
              players: t.players.map((p, j) =>
                j === slotIndex
                  ? {
                      ...p,
                      substitution: {
                        ...(p.substitution ?? makeSubstitution(p.raceScores.length)),
                        raceScores: (p.substitution?.raceScores ?? emptyScores(p.raceScores.length)).map(
                          (score, k) => (k === raceIndex ? value : score)
                        ),
                        enabled: true,
                      },
                    }
                  : p
              ),
            }
          : t
      )
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const allSlotsFilled = teams.every((t) => t.players.every((p) => p.playerId !== ""));
    if (!allSlotsFilled) {
      setError("Every player slot must have a player selected.");
      return;
    }
    const invalidSub = teams
      .flatMap((t) => t.players)
      .find(
        (p) =>
          p.substitution?.enabled &&
          (!p.substitution.playerId ||
            Number(p.substitution.subInRace) < 2 ||
            Number(p.substitution.subInRace) > raceCountNumber)
      );
    if (invalidSub) {
      setError("Every enabled sub needs a player and a valid sub-in race.");
      return;
    }
    const allSelectedPlayerIds = teams.flatMap((t) =>
      t.players.flatMap((p) => [
        p.playerId,
        ...(p.substitution?.enabled && p.substitution.playerId ? [p.substitution.playerId] : []),
      ])
    );
    if (new Set(allSelectedPlayerIds).size !== allSelectedPlayerIds.length) {
      setError("The same player can't appear more than once in a mogi, including subs.");
      return;
    }

    setPending(true);
    try {
      const result = await createMogiAction({
        seasonId,
        format,
        playedAt: new Date(playedAt).toISOString(),
        raceCount: Number(raceCount) || DEFAULT_RACE_COUNT,
        roomNumber: roomNumber ? Number(roomNumber) : undefined,
        tier: tier || undefined,
        notes: notes || undefined,
        sourceText: pasteText || undefined,
        teams: teams.map((t) => ({
          tag: t.tag || undefined,
          players: t.players.map((p) => ({
            playerId: p.playerId,
            penalty: Number(p.penalty) || 0,
            raceScores: p.raceScores.map((s) => Number(s) || 0),
            substitution:
              p.substitution?.enabled && p.substitution.playerId
                ? {
                    playerId: p.substitution.playerId,
                    subInRace: Number(p.substitution.subInRace),
                    penalty: Number(p.substitution.penalty) || 0,
                    raceScores: p.substitution.raceScores.map((s) => Number(s) || 0),
                  }
                : undefined,
          })),
        })),
      });

      if ("error" in result) {
        setError(result.error);
        return;
      }
      router.push(`/mogis/${result.mogiId}${category ? `?category=${category}` : ""}`);
    } catch (submitError) {
      console.error("Mogi submit failed", submitError);
      setError(
        submitError instanceof Error
          ? `Couldn't submit the mogi: ${submitError.message}`
          : "Couldn't submit the mogi. Please refresh the page and try again."
      );
    } finally {
      setPending(false);
    }
  }

  const hasNewPlayers = teams.some((t) => t.players.some((p) => p.isNew));
  const raceCountNumber = Number(raceCount) || DEFAULT_RACE_COUNT;

  return (
    <div className="max-w-2xl space-y-8">
      <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <label className="block text-sm font-medium" htmlFor="paste">
          Paste mogi table (from gb.hlorenzi.com/table or similar)
        </label>
        <textarea
          id="paste"
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={8}
          placeholder={"A\nYaYaMapping 30|34|27\nrafituki 22|21|25\n\nF\nNitro 15|40|27\n..."}
          className={`${inputClass} font-mono text-xs`}
        />
        {parseError && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{parseError}</p>}
        <button
          type="button"
          onClick={handleParse}
          disabled={parsing}
          className="mt-2 rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          {parsing ? "Parsing..." : "Parse"}
        </button>
      </div>

      {hasNewPlayers && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          New players were created automatically (marked below) at the season&apos;s starting
          MMR. Use the &quot;new - set MMR&quot; link to set their real placement MMR{" "}
          <strong>before</strong> logging this mogi - once a player has mogi history, their MMR
          is locked and can only change through future results.
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-sm font-medium" htmlFor="format">
              Format
            </label>
            <select
              id="format"
              value={format}
              onChange={(e) => handleFormatChange(e.target.value as MogiFormat)}
              className={inputClass}
            >
              {MOGI_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {MOGI_FORMAT_LABELS[f]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor="playedAt">
              Date and time
            </label>
            <input
              id="playedAt"
              type="datetime-local"
              step="60"
              value={playedAt}
              onChange={(e) => setPlayedAt(e.target.value)}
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
              onChange={(e) => setRaceCount(e.target.value)}
              required
              className={inputClass}
            />
            <p className="mt-1 text-xs text-zinc-500">
              MMR x{formatRaceMultiplier(raceCountNumber)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium" htmlFor="roomNumber">
              Room # (optional)
            </label>
            <input
              id="roomNumber"
              type="number"
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor="tier">
              Tier (optional)
            </label>
            <input
              id="tier"
              value={tier}
              onChange={(e) => setTier(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor="notes">
              Notes (optional)
            </label>
            <input
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div className="space-y-4">
          {teams.map((team, teamIndex) => (
            <div
              key={teamIndex}
              className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
            >
              <div className="mb-3 flex items-center gap-2">
                <span className="text-sm font-semibold text-zinc-500">
                  {team.players.length === 1 ? `Player ${teamIndex + 1}` : `Team ${teamIndex + 1}`}
                </span>
                <input
                  value={team.tag}
                  onChange={(e) => updateTag(teamIndex, e.target.value)}
                  placeholder="tag (optional)"
                  className="w-28 rounded-md border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
              <div className="space-y-2">
                {team.players.map((player, slotIndex) => (
                  <div
                    key={slotIndex}
                    className="space-y-2 rounded-md border border-zinc-200/70 p-2 dark:border-zinc-800"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={player.playerId}
                        onChange={(e) => updatePlayerId(teamIndex, slotIndex, e.target.value)}
                        required
                        className="min-w-[180px] flex-1 rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                      >
                        <option value="">Select player...</option>
                        {localPlayers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.mmr})
                          </option>
                        ))}
                      </select>
                      {player.isNew && (
                        <Link
                          href={`/admin/players/${player.playerId}/edit${
                            category ? `?category=${category}` : ""
                          }`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-amber-600 hover:underline dark:text-amber-400"
                        >
                          new - set MMR
                        </Link>
                      )}
                      <input
                        type="number"
                        min={0}
                        value={player.penalty}
                        onChange={(e) => updatePlayerPenalty(teamIndex, slotIndex, e.target.value)}
                        className="w-28 rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                        placeholder="Penalty"
                      />
                      {player.raceScores.map((score, raceIndex) => (
                        <input
                          key={raceIndex}
                          type="number"
                          value={score}
                          onChange={(e) =>
                            updateRaceScore(teamIndex, slotIndex, raceIndex, e.target.value)
                          }
                          placeholder={`S${raceIndex + 1}`}
                          required={!player.substitution?.enabled}
                          className="w-16 rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                        />
                      ))}
                      <button
                        type="button"
                        onClick={() => toggleSubstitution(teamIndex, slotIndex)}
                        className="rounded-md border border-zinc-300 px-2 py-1 text-xs font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                      >
                        {player.substitution?.enabled ? "Remove sub" : "Add sub"}
                      </button>
                    </div>

                    {player.substitution?.enabled && (
                      <div className="space-y-2 rounded-md bg-sky-50 p-2 text-sm dark:bg-sky-950/20">
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">
                          Starter scores are only before subbing out. Sub scores are only after
                          subbing in. The sub can only gain MMR, scaled by races played.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                            Sub in
                          </span>
                          <select
                            value={player.substitution.playerId}
                            onChange={(e) =>
                              updateSubstitution(teamIndex, slotIndex, {
                                playerId: e.target.value,
                              })
                            }
                            required
                            className="min-w-[180px] flex-1 rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          >
                            <option value="">Select sub...</option>
                            {localPlayers.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.mmr})
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={2}
                            max={raceCountNumber}
                            value={player.substitution.subInRace}
                            onChange={(e) =>
                              updateSubstitution(teamIndex, slotIndex, {
                                subInRace: e.target.value,
                              })
                            }
                            title="Race the sub starts on"
                            className="w-24 rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                            placeholder="Starts race"
                          />
                          <input
                            type="number"
                            min={0}
                            value={player.substitution.penalty}
                            onChange={(e) =>
                              updateSubstitution(teamIndex, slotIndex, {
                                penalty: e.target.value,
                              })
                            }
                            className="w-28 rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                            placeholder="Sub penalty"
                          />
                          {player.substitution.raceScores.map((score, raceIndex) => (
                            <input
                              key={raceIndex}
                              type="number"
                              value={score}
                              onChange={(e) =>
                                updateSubRaceScore(
                                  teamIndex,
                                  slotIndex,
                                  raceIndex,
                                  e.target.value
                                )
                              }
                              placeholder={`S${raceIndex + 1}`}
                              className="w-16 rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

        <button
          id="mogi-form-submit-button"
          type="submit"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
        >
          {pending ? "Generating Hlorenzi table..." : "Log mogi"}
        </button>
      </form>
    </div>
  );
}
