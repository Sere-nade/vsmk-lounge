/** Table colors: FFA is a single light blue, teams alternate from first place down. */
export const FFA_TABLE_COLOR = "#4A82D0";
export const TEAM_TABLE_COLORS = ["#1D6ADE", "#4A82D0"];

/**
 * How the GPs of a player are written: MKWii tables use "36|30|26" and show one column per
 * GP, MK8DX tables use "36+30+26" and only show the total.
 */
export type ScoreSeparator = "|" | "+";

export function scoreSeparatorOf(tableText: string | null | undefined): ScoreSeparator {
  return /\s\d+(?:\+\d+)+\s*$/m.test(tableText ?? "") ? "+" : "|";
}
