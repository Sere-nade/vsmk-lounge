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
  const [currentPage, setCurrentPage] = useState(1);
  const normalizedSearch = search.trim().toLowerCase();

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

  const filteredPlayers = normalizedSearch
    ? players.filter((player) => player.name.toLowerCase().includes(normalizedSearch))
    : players;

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

  const headerClass = "cursor-pointer select-none px-3 py-2 font-normal hover:bg-[#09c]";
  const pageButtonClass =
    "rounded border border-[#444] px-2.5 py-1 text-sm text-white disabled:cursor-not-allowed disabled:opacity-40";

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
              pageNumber === page ? "bg-[#53a5ed]" : "bg-[#111] hover:bg-[#09c]"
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
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <label className="block w-full max-w-md text-sm">
          <span className="text-zinc-400">Search player</span>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrentPage(1);
            }}
            placeholder="Type a player name..."
            className="mt-1 w-full rounded-md border border-[#444] bg-[#111] px-3 py-2 text-white outline-none transition-colors placeholder:text-zinc-600 focus:border-[#09c]"
          />
        </label>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <p className="text-sm text-zinc-500">
            Showing {showingStart}-{showingEnd} / {sorted.length} players
            {normalizedSearch && ` (${players.length} total)`}
          </p>
          {renderPaginationControls()}
        </div>
      </div>

      <div className="overflow-x-auto border border-[#444]">
        <table className="w-full border-collapse bg-[rgba(33,33,33,0.7)] text-center text-[15px] font-normal text-white">
        <thead>
          <tr style={{ backgroundColor: "#222" }}>
            <td className="px-3 py-2">Rank</td>
            <td className="w-8"></td>
            <td className={`text-left ${headerClass}`} onClick={() => toggleSort("name")}>
              Player
            </td>
            <td className={headerClass} onClick={() => toggleSort("mmr")}>
              MMR
            </td>
            <td className={headerClass} onClick={() => toggleSort("peakMmr")}>
              Peak MMR
            </td>
            <td className={headerClass} onClick={() => toggleSort("winPct")}>
              Win %
            </td>
            <td className={headerClass} onClick={() => toggleSort("last10")}>
              W - L
              <br />
              <span className="text-xs">Last 10</span>
            </td>
            <td className={headerClass} onClick={() => toggleSort("avgScore")}>
              Avg Score
              <br />
              <span className="text-xs">Overall</span>
            </td>
            <td className={headerClass} onClick={() => toggleSort("avgScoreLast10")}>
              Avg Score
              <br />
              <span className="text-xs">Last 10</span>
            </td>
            <td className="px-3 py-2">Partner Avg</td>
            <td className={headerClass} onClick={() => toggleSort("mogis")}>
              Mogis
            </td>
          </tr>
        </thead>
        <tbody>
          {pageRows.map((p, i) => {
            const rowNumber = pageStart + i + 1;
            const playerRank = realRankByPlayerId.get(p.id) ?? rowNumber;
            return (
              <tr
                key={p.id}
                className="border-b border-[#555]"
                style={rowNumber % 2 === 0 ? { backgroundColor: "rgba(55,55,55,0.7)" } : undefined}
              >
                <td className="px-3 py-2 text-zinc-300">{playerRank}</td>
                <td>
                  <CountryFlag countryCode={p.countryCode} />
                </td>
                <td className="text-left">
                  <Link href={playerProfileHref(p, seasonParam, categoryParam)} className="!text-white">
                    {p.name}
                  </Link>
                </td>
                <td className="px-3 py-2" style={{ color: getRankForMmr(p.mmr, rankTiers).color }}>
                  {p.mmr}
                </td>
                <td
                  className="px-3 py-2"
                  style={{ color: getRankForMmr(p.peakMmr, rankTiers).color }}
                >
                  {p.peakMmr}
                </td>
                <td className="px-3 py-2 text-[#b0f442]">{fmt(p.winPercentage)}</td>
                <td className="px-3 py-2">
                  {p.last10Wins}-{p.last10Losses}
                </td>
                <td className="px-3 py-2">{fmt(p.averageScore)}</td>
                <td className="px-3 py-2">{fmt(p.averageScoreLast10)}</td>
                <td className="px-3 py-2">{fmt(p.partnerAverageScore)}</td>
                <td className="px-3 py-2 text-zinc-300">{p.mogiCount}</td>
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
