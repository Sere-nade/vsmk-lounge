import Link from "next/link";
import { format as formatDate } from "date-fns";
import { formatRaceMultiplier, STANDARD_MOGI_RACES } from "@/lib/mogi-format";
import type { MogiTeamRow } from "@/lib/mogi-view-types";
import { playerProfileHref } from "@/lib/player-urls";

type MmrResultsTableProps = {
  teams: MogiTeamRow[];
  formatLabel: string;
  tierLabel: string;
  playedAt: Date;
  resultId: string;
  races: number;
  categoryParam?: string;
  seasonParam?: string;
};

function changeColorClass(change: number): string {
  const magnitude = Math.abs(change);

  if (change > 0) {
    if (magnitude >= 180) return "bg-[#357f1d]";
    if (magnitude >= 100) return "bg-[#79a96a]";
    return "bg-[#acc8a3]";
  }

  if (change < 0) {
    if (magnitude >= 180) return "bg-[#b00000]";
    if (magnitude >= 100) return "bg-[#b94141]";
    return "bg-[#c87678]";
  }

  return "bg-[#7f7f7f]";
}

function signed(value: number): string {
  return `${value >= 0 ? "+" : ""}${value}`;
}

function subLabel(player: MogiTeamRow["players"][number]): string | null {
  const labels: string[] = [];
  if (player.isSubstitute && player.subInRace != null) labels.push(`Sub in R${player.subInRace}`);
  if (player.subOutRace != null) {
    labels.push(`Sub out R${player.subOutRace}`);
  }
  if (player.subPenalty) labels.push(`-${player.subPenalty}`);
  return labels.length > 0 ? labels.join(", ") : null;
}

function promotionText(player: MogiTeamRow["players"][number]): string | null {
  if (!player.tierChange) return null;
  return player.tierAfterName;
}

function promotionArrowClass(player: MogiTeamRow["players"][number]): string {
  if (player.tierChange === "promoted") {
    return "border-l-[5px] border-r-[5px] border-b-[6px] border-l-transparent border-r-transparent border-b-[#00b050]";
  }

  return "border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-[#ff6b1a]";
}

/** MKCentral/Lounge result-card style table. */
export function MmrResultsTable({
  teams,
  formatLabel,
  tierLabel,
  playedAt,
  resultId,
  races,
  categoryParam,
  seasonParam,
}: MmrResultsTableProps) {
  return (
    <div className="mx-auto w-fit max-w-full overflow-x-auto">
      <table className="w-[715px] table-fixed border-collapse bg-black text-center font-[family:var(--font-roboto)] text-[18px] font-normal leading-[38px] text-white">
        <colgroup>
          <col className="w-[78px]" />
          <col className="w-[214px]" />
          <col className="w-[82px]" />
          <col className="w-[82px]" />
          <col className="w-[92px]" />
          <col className="w-[167px]" />
        </colgroup>
        <thead>
          <tr className="h-[38px] bg-[#333f4f] text-[21px] font-normal">
            <th colSpan={3} className="border-r-2 border-black">
              {formatLabel}
            </th>
            <th colSpan={3}>{tierLabel}</th>
          </tr>
          <tr className="h-[38px] bg-[#212121] text-[18px] font-normal">
            <th className="border border-black">Rank</th>
            <th className="border border-black">Player</th>
            <th className="border border-black">Score</th>
            <th className="border border-black">+/-</th>
            <th className="border border-black">New MMR</th>
            <th className="border border-black">Promotion</th>
          </tr>
        </thead>
        <tbody>
          {teams.map((team) =>
            [...team.players]
              .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
              .map((p, playerIndex) => (
              <tr
                key={p.id}
                className="h-[38px] border border-black bg-[#212121]"
              >
                {playerIndex === 0 && (
                  <td
                    rowSpan={team.players.length}
                    className="border border-black bg-[#494949] text-[20px] font-normal text-white"
                  >
                    {team.rank}
                  </td>
                )}
                <td className="border border-black bg-[#212121] px-2 text-[#00a5d8]">
                  <Link
                    href={playerProfileHref(
                      { id: p.playerId, name: p.name },
                      seasonParam,
                      categoryParam
                    )}
                    className="!text-[#00a5d8] font-normal no-underline hover:underline"
                  >
                    {p.name}
                  </Link>
                  {subLabel(p) && (
                    <span className="ml-1 text-[13px] text-zinc-300">({subLabel(p)})</span>
                  )}
                </td>
                <td className="border border-black bg-[#494949] text-[#fffa69]">
                  {p.score}
                </td>
                <td className={`border border-black text-black ${changeColorClass(p.mmrChange)}`}>
                  {signed(p.mmrChange)}
                </td>
                <td className="border border-black bg-[#333b5a] text-white">
                  {p.mmrAfter}
                </td>
                <td className="border border-black bg-[#1f2437] text-white">
                  {promotionText(p) ? (
                    <span className="inline-flex items-center justify-center gap-[4px]">
                      <span className={`h-0 w-0 ${promotionArrowClass(p)}`} />
                      {promotionText(p)}
                    </span>
                  ) : (
                    "-"
                  )}
                </td>
              </tr>
              ))
          )}
        </tbody>
        <tfoot>
          <tr className="h-[38px] bg-[#333f4f] text-[18px] font-normal">
            <td colSpan={3} className="border border-black">
              Date: {formatDate(playedAt, "MMM d, yyyy, h:mm a")}
            </td>
            <td colSpan={2} className="border border-black">
              ID: {resultId}
            </td>
            <td className="border border-black">
              Races: {races}
              {races !== STANDARD_MOGI_RACES && ` (x${formatRaceMultiplier(races)})`}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
