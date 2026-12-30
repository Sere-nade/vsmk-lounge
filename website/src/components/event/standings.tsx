import type { RankedTeam } from "@/lib/event-table";

/** Final standings, with each player's points per GP. */
export function Standings({
  teams,
  gps,
}: {
  teams: RankedTeam[];
  gps: Record<string, number>[];
}) {
  return (
    <ol className="text-sm">
      {teams.map((team) => (
        <li key={team.players[0].name} className="flex gap-3 border-b border-[#454d55] py-1.5">
          <span className="w-6 shrink-0 text-right text-zinc-400">{team.rank}</span>
          {team.tag && <span className="w-10 shrink-0 font-semibold">{team.tag}</span>}
          <ul className="min-w-0 flex-1">
            {team.players.map((player) => (
              <li key={player.name} className="flex gap-3">
                <span className="min-w-0 flex-1 truncate">{player.name}</span>
                <span className="shrink-0 text-zinc-400">
                  {gps.map((gp) => gp[player.name]).join(" + ")}
                </span>
              </li>
            ))}
          </ul>
          <span className="w-10 shrink-0 text-right font-semibold">{team.total}</span>
        </li>
      ))}
    </ol>
  );
}
