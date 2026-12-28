export type ParsedPlayer = {
  name: string;
  scores: number[];
  substitution?: {
    name: string;
    scores: number[];
    starterRaces: number;
    subRaces: number;
    subInRace: number;
  };
};
export type ParsedTeam = { tag: string; players: ParsedPlayer[] };
export type ParseResult = { ok: true; teams: ParsedTeam[] } | { ok: false; error: string };

// Trailing "|" is optional - gb.hlorenzi.com/table's export ends every score list with one
// (e.g. "misete 36|30|26|"), but a hand-typed paste might not include it.
// MK8DX tables separate the GPs with "+" instead.
const PLAYER_LINE = /^(.+?)\s+(\d+(?:[|+]\d+)*)\|?$/;
// Country flag written after a name, e.g. "misete [FR]"
const FLAG_SUFFIX = /\s+\[[a-z]{2}\]$/i;
const COMBINED_SUB_NAME = /^(.+?)\((\d+)\)\/(.+?)\((\d+)\)$/;

function splitCombinedSubScores(
  scores: number[],
  starterRaces: number,
  subRaces: number
): { starterScores: number[]; subScores: number[] } {
  const totalRaces = starterRaces + subRaces;
  const racesPerColumn = totalRaces / scores.length;
  if (!Number.isFinite(racesPerColumn) || racesPerColumn <= 0) {
    return { starterScores: scores, subScores: scores.map(() => 0) };
  }

  const starterScores: number[] = [];
  const subScores: number[] = [];
  for (let index = 0; index < scores.length; index += 1) {
    const columnStartRace = Math.floor(index * racesPerColumn) + 1;
    const columnEndRace = Math.floor((index + 1) * racesPerColumn);
    const score = scores[index] ?? 0;

    if (columnEndRace <= starterRaces) {
      starterScores.push(score);
      subScores.push(0);
    } else if (columnStartRace > starterRaces) {
      starterScores.push(0);
      subScores.push(score);
    } else {
      // If a substitution happens inside one score column, the pasted combined
      // table does not contain enough detail to split it exactly. Keep the column
      // on the starter side so admins can correct it with the structured form if
      // needed.
      starterScores.push(score);
      subScores.push(0);
    }
  }

  return { starterScores, subScores };
}

/**
 * Parses the plain-text table format used by gb.hlorenzi.com/table, e.g.:
 *
 * A
 * YaYaMapping 30|34|27
 * rafituki 22|21|25
 *
 * F
 * Nitro 15|40|27
 * Zenyy 18|34|22
 *
 * The first line of a block is the team tag, optionally followed by a hex color the
 * source site exports alongside it (e.g. "S #819496") - only the first token is used
 * as the tag, the rest is ignored.
 *
 * Pure function - no DB or format-shape validation against the *selected* form format
 * here (that happens in the caller, since this only knows what it parsed).
 */
export function parseMogiPasteText(raw: string): ParseResult {
  const normalized = raw
    .replace(/\r\n/g, "\n")
    .trim()
    .replace(/^#title\b.*\n?/i, "")
    .trim();
  if (!normalized) {
    return { ok: false, error: "Paste your mogi data above." };
  }

  const blocks = normalized
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  const teams: ParsedTeam[] = [];
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const tag = lines[0].split(/\s+/)[0];
    const playerLines = lines.slice(1);

    if (playerLines.length === 0) {
      return { ok: false, error: `Team "${tag}" has no players.` };
    }

    const players: ParsedPlayer[] = [];
    for (const line of playerLines) {
      const match = line.match(PLAYER_LINE);
      if (!match) {
        return { ok: false, error: `Could not parse line: "${line}"` };
      }
      const [, name, scoreStr] = match;
      const scores = scoreStr.split(/[|+]/).map(Number);
      const trimmedName = name.trim().replace(FLAG_SUFFIX, "");
      const subMatch = trimmedName.match(COMBINED_SUB_NAME);
      if (subMatch) {
        const [, starterName, starterRacesText, subName, subRacesText] = subMatch;
        const starterRaces = Number(starterRacesText);
        const subRaces = Number(subRacesText);
        const { starterScores, subScores } = splitCombinedSubScores(
          scores,
          starterRaces,
          subRaces
        );
        players.push({
          name: starterName.trim(),
          scores: starterScores,
          substitution: {
            name: subName.trim(),
            scores: subScores,
            starterRaces,
            subRaces,
            subInRace: starterRaces + 1,
          },
        });
      } else {
        players.push({ name: trimmedName, scores });
      }
    }

    teams.push({ tag, players });
  }

  // Duplicate player names across/within teams (case-insensitive).
  const allNames = teams.flatMap((t) =>
    t.players.flatMap((p) => [
      p.name.toLowerCase(),
      ...(p.substitution ? [p.substitution.name.toLowerCase()] : []),
    ])
  );
  const seen = new Set<string>();
  for (const name of allNames) {
    if (seen.has(name)) {
      return { ok: false, error: `Player "${name}" appears more than once in the pasted data.` };
    }
    seen.add(name);
  }

  // Every team must have the same number of players.
  const teamSize = teams[0].players.length;
  const inconsistent = teams.find((t) => t.players.length !== teamSize);
  if (inconsistent) {
    return {
      ok: false,
      error: `Team "${inconsistent.tag}" has ${inconsistent.players.length} players, but team "${teams[0].tag}" has ${teamSize} - all teams must be the same size.`,
    };
  }

  // Every player row must use the same number of score columns so the preview table
  // remains rectangular. The actual race count is stored separately because an
  // interrupted 8-race mogi might be pasted as 2 columns, while a 32-race event might
  // be pasted as 4 larger chunks.
  const scoreColumnCount = teams[0].players[0]?.scores.length ?? 0;
  const inconsistentScores = teams
    .flatMap((team) => team.players.map((player) => ({ team: team.tag, player })))
    .find((entry) => entry.player.scores.length !== scoreColumnCount);
  if (inconsistentScores) {
    return {
      ok: false,
      error: `"${inconsistentScores.player.name}" has ${inconsistentScores.player.scores.length} score columns, but the first player has ${scoreColumnCount}.`,
    };
  }

  return { ok: true, teams };
}
