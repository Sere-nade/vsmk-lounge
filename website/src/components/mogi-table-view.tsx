import Link from "next/link";
import { ordinal, rankIcon } from "@/lib/ranking";
import type { MogiTeamRow } from "@/lib/mogi-view-types";
import { playerProfileHref } from "@/lib/player-urls";

const TEAM_PALETTES = [
  { from: "#e83d19", to: "#ff8a1f", ink: "#190600" },
  { from: "#f08c16", to: "#ffd43b", ink: "#1a1000" },
  { from: "#d4b61f", to: "#8cc63f", ink: "#101500" },
  { from: "#51ad45", to: "#19a99b", ink: "#001713" },
  { from: "#168fbf", to: "#326bd1", ink: "#00101c" },
  { from: "#7352c7", to: "#b649b5", ink: "#130519" },
  { from: "#c43f75", to: "#ed5e62", ink: "#1b0309" },
  { from: "#65727d", to: "#929ca3", ink: "#090b0c" },
];

function subLabel(player: MogiTeamRow["players"][number]): string | null {
  const labels: string[] = [];
  if (player.isSubstitute && player.subInRace != null) labels.push(`sub in R${player.subInRace}`);
  if (player.subOutRace != null) labels.push(`sub out R${player.subOutRace}`);
  if (player.subPenalty) labels.push(`-${player.subPenalty}`);
  return labels.length > 0 ? labels.join(", ") : null;
}

export function MogiTableView({
  teams,
  dateLabel,
  categoryParam,
  seasonParam,
}: {
  teams: MogiTeamRow[];
  dateLabel: string;
  categoryParam?: string;
  seasonParam?: string;
}) {
  const raceCount = teams[0]?.players[0]?.raceScores.length ?? 0;
  const playerColumns = `minmax(9rem, 1fr) repeat(${raceCount}, 4rem) 4.75rem`;
  const boardColumns = `5.75rem minmax(25rem, 1fr) 6rem`;

  return (
    <div className="mx-auto max-w-5xl overflow-x-auto rounded-md border border-white/15 bg-[#1d1d1d] shadow-2xl shadow-black/50">
      <div className="min-w-[680px]">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#242424] px-4 py-2 text-sm text-zinc-300">
          <span className="font-semibold tracking-wide">RETRO REWIND</span>
          <span>{dateLabel}</span>
        </div>

        <div
          className="grid items-center bg-[#151515] text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500"
          style={{ gridTemplateColumns: boardColumns }}
        >
          <div className="px-3 py-2 text-center">Team</div>
          <div className="grid" style={{ gridTemplateColumns: playerColumns }}>
            <div className="px-3 py-2">Player</div>
            {Array.from({ length: raceCount }, (_, index) => (
              <div key={index} className="px-2 py-2 text-center">
                GP {index + 1}
              </div>
            ))}
            <div className="px-2 py-2 text-center">Total</div>
          </div>
          <div className="px-3 py-2 text-center">Team</div>
        </div>

        <div className="divide-y-2 divide-[#161616]">
          {teams.map((team, index) => {
            const palette = TEAM_PALETTES[index % TEAM_PALETTES.length];

            return (
              <section
                key={team.id}
                className="grid min-h-20 items-stretch"
                style={{
                  gridTemplateColumns: boardColumns,
                  color: palette.ink,
                  background: `linear-gradient(105deg, ${palette.from}, ${palette.to})`,
                }}
              >
                <div className="flex flex-col items-center justify-center border-r border-black/15 px-2 py-3 text-center">
                  <span className="text-xl leading-none" aria-label={`${ordinal(team.rank)} place`}>
                    {rankIcon(team.rank) ?? ordinal(team.rank)}
                  </span>
                  <span className="mt-1 max-w-full truncate text-lg font-black leading-none">
                    {team.tag || `#${team.rank}`}
                  </span>
                </div>

                <div>
                  {team.players.map((player) => (
                    <div
                      key={player.id}
                      className="grid min-h-10 items-center border-b border-black/15 last:border-b-0"
                      style={{ gridTemplateColumns: playerColumns }}
                    >
                      <Link
                        href={playerProfileHref(
                          { id: player.playerId, name: player.name },
                          seasonParam,
                          categoryParam
                        )}
                        className="truncate px-3 py-2 font-bold hover:underline"
                        style={{ color: "inherit" }}
                      >
                        {player.name}
                        {subLabel(player) && (
                          <span className="ml-2 text-[10px] font-semibold uppercase opacity-70">
                            {subLabel(player)}
                          </span>
                        )}
                      </Link>
                      {player.raceScores.map((score, raceIndex) => (
                        <span
                          key={raceIndex}
                          className="border-l border-black/10 px-2 py-2 text-center font-mono text-sm"
                        >
                          {score}
                        </span>
                      ))}
                      <span className="border-l border-black/15 px-2 py-2 text-center font-mono text-base font-black">
                        {player.score}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-center border-l border-black/15 px-3 text-3xl font-black">
                  {team.score}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
