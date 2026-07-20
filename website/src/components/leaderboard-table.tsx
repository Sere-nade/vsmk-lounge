"use client";

import { useState } from "react";
import Link from "next/link";
import { getRankForMmr, type RankTier } from "@/lib/ranks";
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
    [...players]
      .sort((a, b) => b.mmr - a.mmr || a.name.localeCompare(b.name))
      .map((player, index) => [player.id, index + 1])
  );

  const sorted = [...filteredPlayers].sort((a, b) => {
    if (sortKey === "mmr") return compareNumbers(a.mmr, b.mmr);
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

    const nameDiff = a.name.localeCompare(b.name);
    return sortDir === "asc" ? nameDiff : -nameDiff;
  });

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

  const headerClass = "cursor-pointer select-none hover:bg-[#1b6ec2]";
  const pageButtonClass =
    "rounded border border-[#6c757d] px-2.5 py-1 text-sm text-white disabled:cursor-not-allowed disabled:opacity-40";

  function renderPaginationControls() {
    if (totalPages <= 1) return null;

    return (
      <div className="flex flex-wrap items-center justify-center gap-1">
        <button
          type="button"
          onClick={() => goToPage(page - 1)}
          disabled={page === 1}
          className={pageButtonClass}
        >
          Prev
        </button>
        {pageNumbers.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            onClick={() => goToPage(pageNumber)}
            className={`${pageButtonClass} ${
              pageNumber === page ? "bg-[#1b6ec2]" : "bg-[#343a40] hover:bg-[#1b6ec2]"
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
          className={pageButtonClass}
        >
          Next
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="lounge-panel grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm">
          <span className="text-zinc-300">Name</span>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrentPage(1);
            }}
            placeholder="Player name"
            className="lounge-input mt-1"
          />
        </label>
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
        <label className="block text-sm sm:col-span-2 lg:col-span-2">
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

      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-zinc-500">
            Showing {showingStart}-{showingEnd} / {sorted.length} players
            {sorted.length !== players.length && ` (${players.length} total)`}
          </p>
        </div>
        {renderPaginationControls()}
      </div>

      <div className="overflow-x-auto rounded border border-[#454d55]">
        <table className="lounge-table min-w-[960px] text-center text-sm">
        <thead>
          <tr>
            <th>Rank</th>
            <th className="w-10" aria-label="Country"></th>
            <th className={`text-left ${headerClass}`} onClick={() => toggleSort("name")}>
              Player
            </th>
            <th className={headerClass} onClick={() => toggleSort("mmr")}>
              MMR
            </th>
            <th className={headerClass} onClick={() => toggleSort("peakMmr")}>
              Peak MMR
            </th>
            <th className={headerClass} onClick={() => toggleSort("winPct")}>
              Win %
            </th>
            <th className={headerClass} onClick={() => toggleSort("last10")}>
              W - L
              <br />
              <span className="text-xs">Last 10</span>
            </th>
            <th className={headerClass} onClick={() => toggleSort("avgScore")}>
              Avg Score
              <br />
              <span className="text-xs">Overall</span>
            </th>
            <th className={headerClass} onClick={() => toggleSort("avgScoreLast10")}>
              Avg Score
              <br />
              <span className="text-xs">Last 10</span>
            </th>
            <th>Partner Avg</th>
            <th className={headerClass} onClick={() => toggleSort("mogis")}>
              Mogis
            </th>
          </tr>
        </thead>
        <tbody>
          {pageRows.map((p, i) => {
            const rowNumber = pageStart + i + 1;
            const playerRank = realRankByPlayerId.get(p.id) ?? rowNumber;
            return (
              <tr
                key={p.id}
              >
                <td className="text-zinc-300">{playerRank}</td>
                <td>
                  <CountryFlag countryCode={p.countryCode} />
                </td>
                <td className="text-left">
                  <Link href={playerProfileHref(p, seasonParam, categoryParam)}>
                    {p.name}
                  </Link>
                </td>
                <td style={{ color: getRankForMmr(p.mmr, rankTiers).color }}>
                  {p.mmr}
                </td>
                <td
                  style={{ color: getRankForMmr(p.peakMmr, rankTiers).color }}
                >
                  {p.peakMmr}
                </td>
                <td className="text-[#b0f442]">{fmt(p.winPercentage)}</td>
                <td>
                  {p.last10Wins}-{p.last10Losses}
                </td>
                <td>{fmt(p.averageScore)}</td>
                <td>{fmt(p.averageScoreLast10)}</td>
                <td>{fmt(p.partnerAverageScore)}</td>
                <td className="text-zinc-300">{p.mogiCount}</td>
              </tr>
            );
          })}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={11} className="py-6 text-center text-zinc-500">
                {normalizedSearch ? "No players match that search." : "No players yet."}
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
