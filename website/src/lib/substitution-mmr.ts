export type MmrSubstitutionParticipant = {
  isSubstitute?: boolean | null;
  playerId?: string | null;
  score?: number | null;
  slotIndex?: number | null;
  subInRace?: number | null;
  subOutRace?: number | null;
  subPenalty?: number | null;
};

export type MmrChangeAdjustmentOptions = {
  applyReducedLoss?: boolean;
};

export const REDUCED_LOSS_RACE_COUNT = 12;
export const REDUCED_LOSS_MIN_SCORE = 85;
export const REDUCED_LOSS_SCORE_RATIO = 3;
export const REDUCED_LOSS_MULTIPLIER = 0.5;

export function racesPlayedBySubstitute(
  participant: MmrSubstitutionParticipant,
  raceCount: number
): number {
  if (!participant.isSubstitute || participant.subInRace == null) return raceCount;
  return Math.max(0, raceCount - participant.subInRace + 1);
}

export function qualifiesForReducedLoss(
  participant: MmrSubstitutionParticipant,
  teamParticipants: MmrSubstitutionParticipant[] | undefined,
  raceCount: number
): boolean {
  if (raceCount !== REDUCED_LOSS_RACE_COUNT) return false;
  if (!teamParticipants?.length) return false;

  const score = Number(participant.score);
  if (!Number.isFinite(score) || score < REDUCED_LOSS_MIN_SCORE) return false;

  return teamParticipants.some((teammate) => {
    if (teammate === participant) return false;
    if (participant.playerId && teammate.playerId === participant.playerId) return false;
    if (participant.slotIndex != null && teammate.slotIndex === participant.slotIndex) return false;
    const teammateScore = Number(teammate.score);
    return Number.isFinite(teammateScore) && teammateScore * REDUCED_LOSS_SCORE_RATIO <= score;
  });
}

export function applyReducedLoss(
  change: number,
  participant: MmrSubstitutionParticipant,
  raceCount: number,
  teamParticipants?: MmrSubstitutionParticipant[]
): number {
  if (change >= 0) return change;
  if (!qualifiesForReducedLoss(participant, teamParticipants, raceCount)) return change;
  return Math.round(change * REDUCED_LOSS_MULTIPLIER);
}

export function adjustMmrChangeForSubstitution(
  rawChange: number,
  participant: MmrSubstitutionParticipant,
  raceCount: number,
  teamParticipants?: MmrSubstitutionParticipant[],
  options: MmrChangeAdjustmentOptions = {}
): number {
  const penalty = Math.max(0, participant.subPenalty ?? 0);
  let adjustedChange: number;

  if (participant.isSubstitute && participant.subInRace != null) {
    adjustedChange =
      rawChange <= 0
        ? 0
        : Math.round(rawChange * (racesPlayedBySubstitute(participant, raceCount) / raceCount));
  } else if (participant.subOutRace != null) {
    adjustedChange = Math.min(0, rawChange);
  } else {
    adjustedChange = rawChange;
  }

  const reducedAdjustedChange =
    options.applyReducedLoss === false
      ? adjustedChange
      : applyReducedLoss(adjustedChange, participant, raceCount, teamParticipants);

  return reducedAdjustedChange - penalty;
}
