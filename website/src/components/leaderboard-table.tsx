"use client";

import { useState } from "react";
import Link from "next/link";
import { compareByMmr } from "@/lib/ranking";
import { getRankForMmr, rankTextColor, type RankTier } from "@/lib/ranks";
import { CountryFlag } from "@/components/country-flag";
import { playerProfileHref } from "@/lib/player-urls";

export type LeaderboardPlayer = {
  id: string;
  name: string;
  countryCode: string | null;
  mmr: number;
  peakMmr: number;
  mogiCount: number;
  winPercentage: number;
  last10Wins: number;
  last10Losses: number;
  averageScore: number | null;
  averageScoreLast10: number | null;
  partnerAverageScore: number | null;
};

type SortKey = "mmr" | "peakMmr" | "name" | "mogis" | "winPct" | "last10" | "avgScore" | "avgScoreLast10";

const PAGE_SIZE = 50;

const COLUMNS: { key: SortKey | null; label: string; detail?: string; left?: boolean }[] = [
  { key: null, label: "Rank" },
  { key: "name", label: "Player", left: true },
  { key: "mmr", label: "MMR" },
  { key: "peakMmr", label: "Peak MMR" },
  { key: "winPct", label: "Win %" },
  { key: "last10", label: "W - L", detail: "last 10" },
  { key: "avgScore", label: "Avg score" },
  { key: "avgScoreLast10", label: "Avg score", detail: "last 10" },
  { key: null, label: "Partner avg" },
  { key: "mogis", label: "Events" },
];

const PODIUM_COLORS = ["#ffd700", "#d5dbe1", "#e0975a"];
const GOOD = "text-[#a6e05a]";
const BAD = "text-[#f0896b]";

function balanceColor(balance: number): string {
  if (balance === 0) return "";
  return balance > 0 ? GOOD : BAD;
}

function fmt(n: number | null, digits = 1): string {
  return n === null ? "-" : n.toFixed(digits);
}

function parseFilterNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function LeaderboardTable({
  players,
  rankTiers,
  categoryParam,
  seasonParam,
}: {
  players: LeaderboardPlayer[];
  rankTiers: RankTier[];
  categoryParam?: string;
  seasonParam: string;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("mmr");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [search, setSearch] = useState("");
  const [country, setCountry] = useState("");
  const [minMmr, setMinMmr] = useState("");
  const [maxMmr, setMaxMmr] = useState("");
  const [minEvents, setMinEvents] = useState("");
  const [maxEvents, setMaxEvents] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const normalizedSearch = search.trim().toLowerCase();
  const minimumMmr = parseFilterNumber(minMmr);
  const maximumMmr = parseFilterNumber(maxMmr);
  const minimumEvents = parseFilterNumber(minEvents);
  const maximumEvents = parseFilterNumber(maxEvents);
  const countries = [...new Set(players.map((player) => player.countryCode).filter(Boolean))]
    .sort((a, b) => String(a).localeCompare(String(b))) as string[];

  function toggleSort(key: SortKey) {
    setCurrentPage(1);
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  function compareNumbers(a: number, b: number): number {
    const diff = a - b;
    return sortDir === "asc" ? diff : -diff;
  }

  function compareNullableNumbers(a: number | null, b: number | null): number {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return compareNumbers(a, b);
  }

  const filteredPlayers = players.filter((player) => {
    if (normalizedSearch && !player.name.toLowerCase().includes(normalizedSearch)) return false;
    if (country && player.countryCode !== country) return false;
    if (minimumMmr !== null && player.mmr < minimumMmr) return false;
    if (maximumMmr !== null && player.mmr > maximumMmr) return false;
    if (minimumEvents !== null && player.mogiCount < minimumEvents) return false;
    if (maximumEvents !== null && player.mogiCount > maximumEvents) return false;
    return true;
  });

  const realRankByPlayerId = new Map(
    [...players].sort(compareByMmr).map((player, index) => [player.id, index + 1])
  );

  const realRank = (player: LeaderboardPlayer) => realRankByPlayerId.get(player.id) ?? 0;

  function compareBySortKey(a: LeaderboardPlayer, b: LeaderboardPlayer): number {
    // The best rank is the lowest number
    if (sortKey === "mmr") return compareNumbers(-realRank(a), -realRank(b));
    if (sortKey === "peakMmr") return compareNumbers(a.peakMmr, b.peakMmr);
    if (sortKey === "mogis") return compareNumbers(a.mogiCount, b.mogiCount);
    if (sortKey === "winPct") return compareNumbers(a.winPercentage, b.winPercentage);
    if (sortKey === "last10") {
      const netDiff = compareNumbers(
        a.last10Wins - a.last10Losses,
        b.last10Wins - b.last10Losses
      );
      return netDiff || compareNumbers(a.last10Wins, b.last10Wins);
    }
    if (sortKey === "avgScore") {
      return compareNullableNumbers(a.averageScore, b.averageScore);
    }
    if (sortKey === "avgScoreLast10") {
      return compareNullableNumbers(a.averageScoreLast10, b.averageScoreLast10);
    }

    const nameDiff = a.name.localeCompare(b.name, "en");
    return sortDir === "asc" ? nameDiff : -nameDiff;
  }

  const sorted = [...filteredPlayers].sort(
    (a, b) => compareBySortKey(a, b) || realRank(a) - realRank(b)
  );

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);
  const pageStart = (page - 1) * PAGE_SIZE;
  const pageRows = sorted.slice(pageStart, pageStart + PAGE_SIZE);
  const showingStart = sorted.length === 0 ? 0 : pageStart + 1;
  const showingEnd = Math.min(pageStart + pageRows.length, sorted.length);
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1);

  function goToPage(nextPage: number) {
    setCurrentPage(Math.min(Math.max(nextPage, 1), totalPages));
  }

  const pageButtonClass =
    "lounge-display min-h-9 min-w-9 rounded-md px-2.5 text-white disabled:cursor-not-allowed disabled:opacity-40";
  const activeFilters = [country, minMmr, maxMmr, minEvents, maxEvents].filter(Boolean).length;

  function clearFilters() {
    setCountry("");
    setMinMmr("");
    setMaxMmr("");
    setMinEvents("");
    setMaxEvents("");
    setCurrentPage(1);
  }

  function renderPaginationControls() {
    if (totalPages <= 1) return null;

    return (
      <div className="flex flex-wrap items-center justify-center gap-1">
        <button
          type="button"
          onClick={() => goToPage(page - 1)}
          disabled={page === 1}
          className={`${pageButtonClass} bg-[#25282d] enabled:hover:bg-[#363b42]`}
        >
          Prev
        </button>
        {pageNumbers.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            onClick={() => goToPage(pageNumber)}
            className={`${pageButtonClass} ${
              pageNumber === page ? "bg-[#1b6ec2]" : "bg-[#25282d] hover:bg-[#363b42]"
            }`}
            aria-current={pageNumber === page ? "page" : undefined}
          >
            {pageNumber}
          </button>
        ))}
        <button
          type="button"
          onClick={() => goToPage(page + 1)}
          disabled={page === totalPages}
          className={`${pageButtonClass} bg-[#25282d] enabled:hover:bg-[#363b42]`}
        >
          Next
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Find a player"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setCurrentPage(1);
          }}
          placeholder="Find a player"
          className="lounge-input min-w-0 flex-1 sm:max-w-sm"
        />
        <button
          type="button"
          aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}
          className="lounge-display min-h-11 rounded-md bg-[#25282d] px-4 hover:bg-[#363b42]"
        >
          Filters{activeFilters > 0 && ` (${activeFilters})`}
        </button>
        {activeFilters > 0 && (
          <button
            type="button"
            onClick={clearFilters}
            className="lounge-display min-h-11 text-[#58a6ff] hover:underline"
          >
            Clear
          </button>
        )}
        <p className="w-full text-sm text-[#a1a7b0] sm:ml-auto sm:w-auto">
          {sorted.length === 0 ? "0" : `${showingStart}-${showingEnd} of ${sorted.length}`} players
        </p>
      </div>

      {showFilters && (
        <div className="lounge-panel grid grid-cols-2 gap-3 p-4 lg:grid-cols-6">
          <label className="block text-sm">
            <span className="text-zinc-300">Country</span>
            <select
              value={country}
              onChange={(event) => {
                setCountry(event.target.value);
                setCurrentPage(1);
              }}
              className="lounge-input mt-1"
            >
              <option value="">All countries</option>
              {countries.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-zinc-300">Min MMR</span>
            <input
              type="number"
              value={minMmr}
              onChange={(event) => {
                setMinMmr(event.target.value);
                setCurrentPage(1);
              }}
              placeholder="No minimum"
              className="lounge-input mt-1"
            />
          </label>
          <label className="block text-sm">
            <span className="text-zinc-300">Max MMR</span>
            <input
              type="number"
              value={maxMmr}
              onChange={(event) => {
                setMaxMmr(event.target.value);
                setCurrentPage(1);
              }}
              placeholder="No maximum"
              className="lounge-input mt-1"
            />
          </label>
          <label className="block text-sm">
            <span className="text-zinc-300">Min Events</span>
            <input
              type="number"
              min="0"
              value={minEvents}
              onChange={(event) => {
                setMinEvents(event.target.value);
                setCurrentPage(1);
              }}
              placeholder="No minimum"
              className="lounge-input mt-1"
            />
          </label>
          <label className="block text-sm">
            <span className="text-zinc-300">Max Events</span>
            <input
              type="number"
              min="0"
              value={maxEvents}
              onChange={(event) => {
                setMaxEvents(event.target.value);
                setCurrentPage(1);
              }}
              placeholder="No maximum"
              className="lounge-input mt-1"
            />
          </label>
          <label className="block text-sm">
            <span className="text-zinc-300">Sort By</span>
            <select
              value={sortKey}
              onChange={(event) => {
                const nextSort = event.target.value as SortKey;
                setSortKey(nextSort);
                setSortDir(nextSort === "name" ? "asc" : "desc");
                setCurrentPage(1);
              }}
              className="lounge-input mt-1"
            >
              <option value="mmr">MMR</option>
              <option value="peakMmr">Peak MMR</option>
              <option value="name">Name</option>
              <option value="mogis">Events Played</option>
              <option value="avgScore">Average Score</option>
              <option value="winPct">Win Rate</option>
              <option value="last10">W-L Last 10</option>
              <option value="avgScoreLast10">Average Score Last 10</option>
            </select>
          </label>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg">
        <table className="lounge-table min-w-[960px]">
          <thead>
            <tr>
              {COLUMNS.map(({ key, label, detail, left }) => (
                <th
                  key={`${label}${detail ?? ""}`}
                  scope="col"
                  className={left ? "text-left" : undefined}
                  aria-sort={
                    key !== null && key === sortKey
                      ? sortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  {key === null ? (
                    label
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleSort(key)}
                      className={`cursor-pointer hover:text-white ${key === sortKey ? "text-white" : ""}`}
                    >
                      {label}
                      {detail && <span className="ml-1 text-sm opacity-75">{detail}</span>}
                      {key === sortKey && (
                        <span aria-hidden="true" className="ml-1 text-xs">
                          {sortDir === "asc" ? "▲" : "▼"}
                        </span>
                      )}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((p) => {
              const playerRank = realRank(p);
              const tier = getRankForMmr(p.mmr, rankTiers);
              const hasPlayed = p.mogiCount > 0;
              return (
                <tr key={p.id}>
                  <td style={{ color: PODIUM_COLORS[playerRank - 1] }}>{playerRank}</td>
                  <td className="text-left">
                    <span className="flex items-center gap-2">
                      <CountryFlag countryCode={p.countryCode} />
                      <Link href={playerProfileHref(p, seasonParam, categoryParam)}>{p.name}</Link>
                    </span>
                  </td>
                  <td style={{ color: rankTextColor(tier.color) }}>
                    <span className="inline-flex items-center gap-2 align-middle">
                      {tier.icon && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={tier.icon}
                          alt={tier.name}
                          title={tier.name}
                          width={22}
                          height={22}
                          className="h-[22px] w-[22px] object-contain"
                        />
                      )}
                      {p.mmr}
                    </span>
                  </td>
                  <td
                    style={{ color: rankTextColor(getRankForMmr(p.peakMmr, rankTiers).color) }}
                  >
                    {p.peakMmr}
                  </td>
                  <td className={hasPlayed ? balanceColor(p.winPercentage - 50) : ""}>
                    {hasPlayed ? fmt(p.winPercentage) : "-"}
                  </td>
                  <td className={balanceColor(p.last10Wins - p.last10Losses)}>
                    {hasPlayed ? `${p.last10Wins}-${p.last10Losses}` : "-"}
                  </td>
                  <td>{fmt(p.averageScore)}</td>
                  <td>{fmt(p.averageScoreLast10)}</td>
                  <td>{fmt(p.partnerAverageScore)}</td>
                  <td>{p.mogiCount}</td>
                </tr>
              );
            })}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="py-6 text-center text-zinc-400">
                  {players.length > 0 ? "No players match your search." : "No players yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {renderPaginationControls()}
    </div>
  );
}
