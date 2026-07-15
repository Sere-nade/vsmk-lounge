import "server-only";

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { format as formatDate } from "date-fns";
import { findBrowserExecutable } from "@/lib/hlorenzi";
import { formatRaceMultiplier, STANDARD_MOGI_RACES } from "@/lib/mogi-format";
import type { MogiResultsData } from "@/lib/mogi-results-data";
import type { MogiTeamRow } from "@/lib/mogi-view-types";

const TABLE_WIDTH = 715;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function signed(value: number): string {
  return `${value >= 0 ? "+" : ""}${value}`;
}

function changeColor(change: number): string {
  const magnitude = Math.abs(change);
  if (change > 0) {
    if (magnitude >= 180) return "#357f1d";
    if (magnitude >= 100) return "#79a96a";
    return "#acc8a3";
  }
  if (change < 0) {
    if (magnitude >= 180) return "#b00000";
    if (magnitude >= 100) return "#b94141";
    return "#c87678";
  }
  return "#7f7f7f";
}

function subLabel(player: MogiTeamRow["players"][number]): string | null {
  const labels: string[] = [];
  if (player.isSubstitute && player.subInRace != null) labels.push(`Sub in R${player.subInRace}`);
  if (player.subOutRace != null) labels.push(`Sub out R${player.subOutRace}`);
  if (player.subPenalty) labels.push(`-${player.subPenalty}`);
  return labels.length > 0 ? labels.join(", ") : null;
}

function promotion(player: MogiTeamRow["players"][number]): string {
  if (!player.tierChange) return "-";
  const arrow = player.tierChange === "promoted" ? "&#9650;" : "&#9660;";
  const color = player.tierChange === "promoted" ? "#00b050" : "#ff6b1a";
  return `<span class="promotion"><span style="color:${color}">${arrow}</span> ${escapeHtml(
    player.tierAfterName
  )}</span>`;
}

function raceLabel(races: number): string {
  if (races === STANDARD_MOGI_RACES) return `${races}`;
  return `${races} (x${formatRaceMultiplier(races)})`;
}

function bundledFontCss(fontFamily: "Oswald" | "Roboto"): string {
  const chunksDir = [
    join(process.cwd(), ".next", "static", "chunks"),
    join(process.cwd(), ".next", "dev", "static", "chunks"),
  ].find(existsSync);
  if (!chunksDir) return "";

  for (const name of readdirSync(chunksDir)) {
    if (!name.endsWith(".css")) continue;
    const css = readFileSync(join(chunksDir, name), "utf8");
    if (
      !css.includes(`font-family:${fontFamily}`) &&
      !css.includes(`font-family: ${fontFamily}`)
    ) {
      continue;
    }

    const mediaDir = resolve(chunksDir, "..", "media");
    return css.replace(/url\(\.\.\/media\/([^)]+)\)/g, (_match, fileName: string) => {
      const fontPath = join(mediaDir, fileName);
      if (!existsSync(fontPath)) {
        return `url(${pathToFileURL(fontPath).href})`;
      }

      const encoded = readFileSync(fontPath).toString("base64");
      return `url(data:font/woff2;base64,${encoded})`;
    });
  }

  return "";
}

function rowsHtml(teams: MogiTeamRow[]): string {
  return teams
    .map((team) =>
      [...team.players]
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
        .map((player, playerIndex) => {
          const label = subLabel(player);
          return `
            <tr>
              ${
                playerIndex === 0
                  ? `<td class="rank" rowspan="${team.players.length}">${team.rank}</td>`
                  : ""
              }
              <td class="player">
                ${escapeHtml(player.name)}
                ${label ? `<span class="sub">(${escapeHtml(label)})</span>` : ""}
              </td>
              <td class="score">${player.score}</td>
              <td class="change" style="background:${changeColor(player.mmrChange)}">${signed(
                player.mmrChange
              )}</td>
              <td class="new-mmr">${player.mmrAfter}</td>
              <td class="promo">${promotion(player)}</td>
            </tr>
          `;
        })
        .join("")
    )
    .join("");
}

function htmlForMmrResults(data: MogiResultsData): string {
  return `<!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          ${bundledFontCss("Oswald")}

          html,
          body {
            margin: 0;
            background: #000;
          }

          body {
            display: inline-block;
            padding: 0;
            font-family: "Oswald", "Oswald Fallback", "Arial Narrow", Arial, sans-serif;
            font-weight: 400;
          }

          #mmr-card {
            display: block;
            width: ${TABLE_WIDTH}px;
            overflow: hidden;
            background: #000;
          }

          table {
            width: ${TABLE_WIDTH}px;
            table-layout: fixed;
            border-collapse: collapse;
            background: #000;
            color: #fff;
            text-align: center;
            font-size: 18px;
            line-height: 38px;
          }

          col.rank-col { width: 78px; }
          col.player-col { width: 214px; }
          col.score-col { width: 82px; }
          col.change-col { width: 82px; }
          col.mmr-col { width: 92px; }
          col.promo-col { width: 167px; }

          th,
          td {
            height: 38px;
            border: 1px solid #000;
            padding: 0 8px;
            box-sizing: border-box;
            overflow: hidden;
            white-space: nowrap;
            text-overflow: ellipsis;
            font-weight: 400;
          }

          thead .top th,
          tfoot td {
            background: #333f4f;
            font-size: 20px;
          }

          thead .columns th {
            background: #212121;
            font-size: 18px;
          }

          td.rank {
            background: #494949;
            font-size: 20px;
          }

          td.player {
            background: #212121;
            color: #00a5d8;
          }

          td.score {
            background: #494949;
            color: #fffa69;
          }

          td.change {
            color: #000;
          }

          td.new-mmr {
            background: #333b5a;
          }

          td.promo {
            background: #1f2437;
          }

          .sub {
            margin-left: 5px;
            color: #d4d4d8;
            font-size: 13px;
          }

          .promotion {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
          }
        </style>
      </head>
      <body>
        <div id="mmr-card">
          <table>
            <colgroup>
              <col class="rank-col" />
              <col class="player-col" />
              <col class="score-col" />
              <col class="change-col" />
              <col class="mmr-col" />
              <col class="promo-col" />
            </colgroup>
            <thead>
              <tr class="top">
                <th colspan="3">${escapeHtml(data.formatLabel)}</th>
                <th colspan="3">${escapeHtml(data.tierLabel)}</th>
              </tr>
              <tr class="columns">
                <th>Rank</th>
                <th>Player</th>
                <th>Score</th>
                <th>+/-</th>
                <th>New MMR</th>
                <th>Promotion</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml(data.teams)}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3">Date: ${escapeHtml(
                  formatDate(data.playedAt, "MMM d, yyyy, h:mm a")
                )}</td>
                <td colspan="2">ID: ${escapeHtml(data.resultId)}</td>
                <td>Races: ${escapeHtml(raceLabel(data.raceCount))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </body>
    </html>`;
}

export async function generateMmrResultsImage(
  data: MogiResultsData
): Promise<Uint8Array<ArrayBuffer>> {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
    args: ["--disable-gpu", "--no-sandbox"],
  });

  try {
    const rowCount = data.teams.reduce((sum, team) => sum + team.players.length, 0);
    const context = await browser.newContext({
      deviceScaleFactor: 1,
      viewport: { width: TABLE_WIDTH, height: Math.max(220, 120 + rowCount * 42) },
    });
    const page = await context.newPage();
    await page.setContent(htmlForMmrResults(data), { waitUntil: "load", timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    const box = await page.locator("#mmr-card").boundingBox();
    if (!box) throw new Error("MMR result card did not render.");

    const image = await page.screenshot({
      clip: {
        x: Math.floor(box.x),
        y: Math.floor(box.y),
        width: TABLE_WIDTH,
        height: Math.ceil(box.height),
      },
      type: "png",
    });
    const result = new Uint8Array(image.length);
    result.set(image);
    return result as Uint8Array<ArrayBuffer>;
  } finally {
    await browser.close();
  }
}
