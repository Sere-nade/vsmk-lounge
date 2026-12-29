import "server-only";

import { existsSync } from "node:fs";
import type { MogiFormat } from "@/generated/prisma/enums";
import { generateLocalTableImage } from "@/lib/local-table-image";
import type { ScoreSeparator } from "@/lib/table-style";

type TableTeam = {
  tag?: string;
  players: { name: string; raceScores: number[] }[];
};

function safeLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export function buildHlorenziText(
  format: MogiFormat,
  teams: TableTeam[],
  separator: ScoreSeparator = "|"
): string {
  if (format === "FFA") {
    return [
      "-",
      ...teams.flatMap((team) =>
        team.players.map(
          (player) => `${safeLine(player.name)} ${player.raceScores.join(separator)}`
        )
      ),
    ].join("\n");
  }

  return teams
    .map((team, index) =>
      [
        safeLine(team.tag || `Team ${index + 1}`),
        ...team.players.map(
          (player) => `${safeLine(player.name)} ${player.raceScores.join(separator)}`
        ),
      ].join("\n")
    )
    .join("\n\n");
}

export function findBrowserExecutable(): string {
  const configured = process.env.HLORENZI_BROWSER_PATH;
  const candidates = [
    configured,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter((path): path is string => Boolean(path));

  const executable = candidates.find(existsSync);
  if (!executable) {
    throw new Error(
      "No Chrome or Edge browser was found. Set HLORENZI_BROWSER_PATH to its executable."
    );
  }
  return executable;
}

export async function generateHlorenziTableImage(
  tableText: string,
  playedAt: Date,
  raceCount?: number,
  title?: string | null
): Promise<Uint8Array<ArrayBuffer>> {
  return generateLocalTableImage({
    browserExecutable: findBrowserExecutable(),
    playedAt,
    raceCount,
    tableText,
    title,
  });
}
