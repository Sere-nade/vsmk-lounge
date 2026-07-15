import {
  DEFAULT_MMR_FORMULA_SETTINGS,
  formulaTeamSizeForPlayerCount,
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
  if (formula.useAverageTeamRating) {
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
