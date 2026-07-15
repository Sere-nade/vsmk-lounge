export type MogiPlayerRow = {
  id: string;
  playerId: string;
  name: string;
  discordId?: string | null;
  raceScores: number[];
  score: number;
  individualRank: number;
  mmrChange: number;
  mmrAfter: number;
  isSubstitute: boolean;
  subInRace: number | null;
  subOutRace: number | null;
  subPenalty: number;
  didNotFinish: boolean;
  tierChange: "promoted" | "demoted" | null;
  tierBeforeName: string;
  tierAfterName: string;
};

export type MogiTeamRow = {
  id: string;
  tag: string | null;
  rank: number;
  score: number;
  players: MogiPlayerRow[];
};
