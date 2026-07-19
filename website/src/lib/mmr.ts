import {
  DEFAULT_MMR_FORMULA_SETTINGS,
  formulaTeamSizeForPlayerCount,
  type FormulaTeamSize,
  type MmrFormulaSettings,
} from "@/lib/mmr-formula-settings";
import { competitionRanks } from "@/lib/ranking";

export type MmrTeamInput = {
  avgMmr: number;
  score: number;
  playerMmrs?: number[];
};

function mmrCalculateChange(
  score1: number,
  score2: number,
  whoWon: 0 | 0.5 | 1,
  b: number,
  p: number
): number {
  const loserRating = whoWon > 0.5 ? score1 : score2;
  const winnerRating = whoWon <= 0.5 ? score1 : score2;
  const ratingRatio = Math.max(-9997, loserRating - winnerRating) / 9998;

  if (whoWon === 0.5) {
    const amount =
      1.5 *
      p *
      (b + 1) *
      Math.pow(Math.pow(Math.pow(ratingRatio, 2), 1 / 3), 2);
    return amount * (score1 < score2 ? 1 : -1);
  }

  const amount = 1 + b * Math.pow(1 + ratingRatio, p);
  return amount * (whoWon < 0.5 ? 1 : -1);
}

function ratingsForTeam(team: MmrTeamInput): number[] {
  return team.playerMmrs?.length ? team.playerMmrs : [team.avgMmr];
}

function formulaTeamSizeForTeams(teams: MmrTeamInput[]) {
  const largestTeamSize = Math.max(1, ...teams.map((team) => ratingsForTeam(team).length));
  return formulaTeamSizeForPlayerCount(largestTeamSize);
}

type Mk8dxLoungeTeamSize = Exclude<FormulaTeamSize, 5>;

// Fixed values from VikeMK's original MK8DX Lounge MMR calculator.
const MK8DX_LOUNGE_CAPS: Record<Mk8dxLoungeTeamSize, number> = {
  1: 60,
  2: 120,
  3: 180,
  4: 240,
  6: 300,
};

const MK8DX_LOUNGE_SCALING_FACTORS: Record<Mk8dxLoungeTeamSize, number> = {
  1: 9500,
  2: 5500,
  3: 5100,
  4: 4800,
  6: 4650,
};

const MK8DX_LOUNGE_OFFSETS: Record<Mk8dxLoungeTeamSize, number> = {
  1: 2746.116,
  2: 1589.856,
  3: 1474.23,
  4: 1387.511,
  6: 1344.151,
};

function mk8dxLoungeTeamSize(teams: MmrTeamInput[]): Mk8dxLoungeTeamSize {
  const teamSize = formulaTeamSizeForTeams(teams);
  // MK8DX Lounge supports FFA, 2v2, 3v3, 4v4, and 6v6. Five-player
  // teams are not a supported format, so use the six-player constants as a
  // defensive fallback if malformed data ever reaches this calculator.
  return teamSize === 5 ? 6 : teamSize;
}

function mk8dxLoungeWinDelta(
  teamSize: Mk8dxLoungeTeamSize,
  winnerMmr: number,
  loserMmr: number
): number {
  const cap = MK8DX_LOUNGE_CAPS[teamSize];
  const scalingFactor = MK8DX_LOUNGE_SCALING_FACTORS[teamSize];
  const offset = MK8DX_LOUNGE_OFFSETS[teamSize];
  return cap / (1 + Math.pow(11, -(loserMmr - winnerMmr - offset) / scalingFactor));
}

function mk8dxLoungeTieDelta(
  teamSize: Mk8dxLoungeTeamSize,
  mmr1: number,
  mmr2: number
): number {
  const cap = MK8DX_LOUNGE_CAPS[teamSize];
  const scalingFactor = MK8DX_LOUNGE_SCALING_FACTORS[teamSize];
  const offset = MK8DX_LOUNGE_OFFSETS[teamSize];
  return (
    cap /
      (1 + Math.pow(11, -(Math.abs(mmr1 - mmr2) - offset) / scalingFactor)) -
    cap / 3
  );
}

function calculateMk8dxLoungeMmrChanges(
  teams: MmrTeamInput[],
  raceCount: number
): number[] {
  const teamSize = mk8dxLoungeTeamSize(teams);
  const places = competitionRanks(teams.map((team) => team.score)).map((rank) => rank.rank);
  const raceMultiplier = raceCount / 12;

  return teams.map((team, teamIndex) => {
    let total = 0;
    for (let opponentIndex = 0; opponentIndex < teams.length; opponentIndex += 1) {
      if (teamIndex === opponentIndex) continue;
      const opponent = teams[opponentIndex];

      if (places[teamIndex] === places[opponentIndex]) {
        total +=
          (team.avgMmr < opponent.avgMmr ? 1 : -1) *
          mk8dxLoungeTieDelta(teamSize, team.avgMmr, opponent.avgMmr);
      } else if (places[teamIndex] < places[opponentIndex]) {
        total += mk8dxLoungeWinDelta(teamSize, team.avgMmr, opponent.avgMmr);
      } else {
        total -= mk8dxLoungeWinDelta(teamSize, opponent.avgMmr, team.avgMmr);
      }
    }

    return Math.round(total * raceMultiplier);
  });
}

function calculatePlayerRatingChangeForPosition(
  teamIndex: number,
  rating: number,
  teams: MmrTeamInput[],
  places: number[],
  b: number,
  p: number
): number {
  let total = 0;
  let count = 0;
  for (let opponentIndex = 0; opponentIndex < teams.length; opponentIndex += 1) {
    if (opponentIndex === teamIndex) continue;
    const other = teams[opponentIndex];
    const opponentRatings = ratingsForTeam(other);

    let whoWon: 0 | 0.5 | 1;
    if (places[teamIndex] === places[opponentIndex]) {
      whoWon = 0.5;
    } else if (places[teamIndex] < places[opponentIndex]) {
      whoWon = 0;
    } else {
      whoWon = 1;
    }

    for (const opponentRating of opponentRatings) {
      total += mmrCalculateChange(rating, opponentRating, whoWon, b, p);
      count += 1;
    }
  }

  return count > 0 ? total / count : 0;
}

function calculateTeamRatingChangeForPosition(
  teamIndex: number,
  teams: MmrTeamInput[],
  places: number[],
  b: number,
  p: number
): number {
  const teamRatings = ratingsForTeam(teams[teamIndex]);
  const total = teamRatings.reduce(
    (sum, rating) => sum + calculatePlayerRatingChangeForPosition(teamIndex, rating, teams, places, b, p),
    0
  );
  return teamRatings.length > 0 ? total / teamRatings.length : 0;
}

/**
 * Hlorenzi / MK8DX-style MMR calculator.
 *
 * A team is compared against every other team using the configurable baseline (b)
 * and scaling factor (p) for the match arity. Interrupted/long events scale the
 * normal 12-race delta by raceCount / 12.
 */
export function calculateMogiMmrChanges(
  teams: MmrTeamInput[],
  raceCount = 12,
  formula: MmrFormulaSettings = DEFAULT_MMR_FORMULA_SETTINGS
): number[] {
  if (formula.algorithm === "MK8DX_LOUNGE") {
    return calculateMk8dxLoungeMmrChanges(teams, raceCount);
  }

  const teamSizeKey = formulaTeamSizeForTeams(teams);
  const b = formula.baselines[teamSizeKey];
  const p = formula.scalingFactors[teamSizeKey];
  const places = competitionRanks(teams.map((t) => t.score)).map((r) => r.rank);
  const raceMultiplier = raceCount / 12;

  return teams.map((team, teamIndex) =>
    Math.round(
      calculateTeamRatingChangeForPosition(teamIndex, teams, places, b, p) * raceMultiplier
    )
  );
}

export function calculateMogiPlayerMmrChanges(
  teams: MmrTeamInput[],
  raceCount = 12,
  formula: MmrFormulaSettings = DEFAULT_MMR_FORMULA_SETTINGS
): number[][] {
  const teamChanges = calculateMogiMmrChanges(teams, raceCount, formula);
  if (formula.algorithm === "MK8DX_LOUNGE" || formula.useAverageTeamRating) {
    return teams.map((team, teamIndex) => {
      const playerCount = team.playerMmrs?.length ?? 1;
      return Array.from({ length: playerCount }, () => teamChanges[teamIndex]);
    });
  }

  const teamSizeKey = formulaTeamSizeForTeams(teams);
  const b = formula.baselines[teamSizeKey];
  const p = formula.scalingFactors[teamSizeKey];
  const places = competitionRanks(teams.map((t) => t.score)).map((r) => r.rank);
  const raceMultiplier = raceCount / 12;

  return teams.map((team, teamIndex) => {
    const playerMmrs = team.playerMmrs ?? [team.avgMmr];
    return playerMmrs.map((playerMmr) =>
      Math.round(
        calculatePlayerRatingChangeForPosition(teamIndex, playerMmr, teams, places, b, p) *
          raceMultiplier
      )
    );
  });
}
