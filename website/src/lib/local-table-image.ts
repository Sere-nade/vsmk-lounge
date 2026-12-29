import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import { FFA_TABLE_COLOR, TEAM_TABLE_COLORS } from "@/lib/table-style";

type RenderPlayer = {
  flag: string | null;
  name: string;
  penalty: number;
  scores: number[];
  total: number;
  totalBeforePenalty: number;
};

type RenderTeam = {
  color: string | null;
  name: string | null;
  penalty: number;
  players: RenderPlayer[];
  tag: string;
};

type LocalTableImageInput = {
  browserExecutable: string;
  playedAt: Date;
  raceCount?: number;
  tableText: string;
  title?: string | null;
};

const RACE_POINTS = [0, 1, 4, 0, 11, 0, 22, 0, 39, 48, 58, 69, 82];
const PLAYER_LINE = /^(.*?)\s+([!0-9+|-]+)\|?$/;
const FLAG_SUFFIX = /^(.*?)\s+\[([a-z]{2})\]$/i;
const PNG_SIGNATURE = "89504e470d0a1a0a";

let browserPromise: Promise<Browser> | null = null;

function parseScoreColumn(column: string): { penalty: number; score: number } {
  const values = column.match(/[+-]?\d+/g)?.map(Number) ?? [];
  return values.reduce(
    (result, value) => {
      if (value < 0) result.penalty += value;
      else result.score += value;
      return result;
    },
    { penalty: 0, score: 0 }
  );
}

function parsePlayer(line: string): RenderPlayer | null {
  const match = line.match(PLAYER_LINE);
  if (!match) return null;

  const rawName = match[1].trim();
  const rawScores = match[2];
  if (rawScores.startsWith("!")) return null;

  const flagMatch = rawName.match(FLAG_SUFFIX);
  const name = (flagMatch?.[1] ?? rawName).trim();
  const flag = flagMatch?.[2]?.toLowerCase() ?? null;
  const columns = rawScores.split("|").filter(Boolean).map(parseScoreColumn);
  if (columns.length === 0) return null;

  const scores = columns.map((column) => column.score);
  const penalty = columns.reduce((sum, column) => sum + column.penalty, 0);
  const totalBeforePenalty = scores.reduce((sum, score) => sum + score, 0);

  return {
    flag,
    name,
    penalty,
    scores,
    total: totalBeforePenalty + penalty,
    totalBeforePenalty,
  };
}

function parseTeamHeader(line: string): Pick<RenderTeam, "color" | "name" | "tag"> {
  const colorMatch = line.match(/^(.*?)\s+#([0-9a-f]{6})$/i);
  const withoutColor = (colorMatch?.[1] ?? line).trim();
  const separator = withoutColor.indexOf(" - ");
  const rawTag = (separator >= 0 ? withoutColor.slice(0, separator) : withoutColor).trim();
  const name = separator >= 0 ? withoutColor.slice(separator + 3).trim() || null : null;

  if (rawTag === "-") {
    return { color: colorMatch?.[2] ?? null, name: "Free for All", tag: "FFA" };
  }

  return {
    color: colorMatch?.[2] ?? null,
    name,
    tag: rawTag || "Team",
  };
}

function parseTableText(tableText: string): RenderTeam[] {
  const lines = tableText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines[0]?.startsWith("#")) lines.shift();

  const teams: RenderTeam[] = [];
  let current: RenderTeam | null = null;

  for (const line of lines) {
    if (/^.+?\s+![-+]?\d+$/.test(line)) continue;

    const player = parsePlayer(line);
    if (player) {
      if (!current) {
        current = { color: null, name: "Free for All", penalty: 0, players: [], tag: "FFA" };
        teams.push(current);
      }

      if (player.name.toLowerCase() === "penalty" && player.total <= 0) {
        current.penalty += player.total;
      } else {
        current.players.push(player);
      }
      continue;
    }

    const header = parseTeamHeader(line);
    current = { ...header, penalty: 0, players: [] };
    teams.push(current);
  }

  const populated = teams.filter((team) => team.players.length > 0);
  if (populated.length === 0) {
    throw new Error("The table text did not contain any player rows.");
  }

  // An FFA can also be pasted as one block per player
  if (
    populated.length > 2 &&
    populated.every((team) => team.players.length === 1 && !team.color && !team.penalty)
  ) {
    return [
      {
        color: null,
        name: "Free for All",
        penalty: 0,
        players: populated.flatMap((team) => team.players),
        tag: "FFA",
      },
    ];
  }

  return populated;
}

function inferredRaceCount(teams: RenderTeam[]): number | undefined {
  const players = teams.flatMap((team) => team.players);
  const pointsPerRace = RACE_POINTS[players.length] ?? 0;
  if (pointsPerRace <= 0) return undefined;

  const total = players.reduce((sum, player) => sum + player.totalBeforePenalty, 0);
  const races = total / pointsPerRace;
  return Number.isInteger(races) && races > 0 ? races : undefined;
}

function dateLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: process.env.APP_TIME_ZONE || "Europe/Paris",
    year: "numeric",
  })
    .format(date)
    .replace(/,/g, "");
}

let embeddedFontCssCache: string | null = null;
let placementIconDataCache: string[] | null = null;

function embeddedFontCss(): string {
  if (embeddedFontCssCache) return embeddedFontCssCache;

  const fontsDirectory = join(process.cwd(), "public", "fonts");
  const roboto = readFileSync(join(fontsDirectory, "roboto-latin.woff2")).toString("base64");
  const rubikMonoOne = readFileSync(
    join(fontsDirectory, "rubik-mono-one-latin.woff2")
  ).toString("base64");

  embeddedFontCssCache = `
    @font-face {
      font-family: "Roboto";
      font-style: normal;
      font-weight: 100 900;
      font-display: block;
      src: url(data:font/woff2;base64,${roboto}) format("woff2");
    }
    @font-face {
      font-family: "Rubik Mono One";
      font-style: normal;
      font-weight: 400;
      font-display: block;
      src: url(data:font/woff2;base64,${rubikMonoOne}) format("woff2");
    }
  `;
  return embeddedFontCssCache;
}

function placementIconData(): string[] {
  if (placementIconDataCache) return placementIconDataCache;

  const assetsDirectory = join(process.cwd(), "public", "table-assets");
  placementIconDataCache = ["1st.png", "2nd.png", "3rd.png"].map((name) => {
    const encoded = readFileSync(join(assetsDirectory, name)).toString("base64");
    return `data:image/png;base64,${encoded}`;
  });
  return placementIconDataCache;
}

async function getBrowser(executablePath: string): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = import("playwright-core")
      .then(({ chromium }) =>
        chromium.launch({
          args: [
            "--disable-dev-shm-usage",
            "--disable-gpu",
            "--font-render-hinting=none",
            "--no-sandbox",
          ],
          executablePath,
          headless: true,
        })
      )
      .then((browser) => {
        browser.once("disconnected", () => {
          browserPromise = null;
        });
        return browser;
      })
      .catch((error) => {
        browserPromise = null;
        throw error;
      });
  }

  return browserPromise;
}

export async function closeLocalTableRendererBrowser(): Promise<void> {
  const pending = browserPromise;
  browserPromise = null;
  if (!pending) return;
  const browser = await pending.catch(() => null);
  await browser?.close();
}

export async function generateLocalTableImage({
  browserExecutable,
  playedAt,
  raceCount,
  tableText,
  title,
}: LocalTableImageInput): Promise<Uint8Array<ArrayBuffer>> {
  const startedAt = performance.now();
  const teams = parseTableText(tableText);
  const exactRaceCount = raceCount ?? inferredRaceCount(teams);
  const [firstIcon, secondIcon, thirdIcon] = placementIconData();
  const browser = await getBrowser(browserExecutable);
  const context = await browser.newContext({ viewport: { height: 900, width: 1280 } });

  try {
    await context.route(/^https?:/i, (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(
      `<!doctype html><html><head><meta charset="utf-8"><style>
        ${embeddedFontCss()}
        html,body{margin:0;background:#000;overflow:hidden}
        canvas{display:block}
      </style></head><body>
        <img hidden id="rank-1" src="${firstIcon}" alt="">
        <img hidden id="rank-2" src="${secondIcon}" alt="">
        <img hidden id="rank-3" src="${thirdIcon}" alt="">
        <canvas id="table"></canvas>
      </body></html>`,
      { timeout: 10_000, waitUntil: "load" }
    );
    await page.evaluate(async () => {
      await Promise.all([
        document.fonts.load('900 30px "Roboto"', "Player Name"),
        document.fonts.load('400 30px "Rubik Mono One"', "1234567890"),
        ...Array.from(document.querySelectorAll<HTMLImageElement>('img[id^="rank-"]')).map(
          (image) => image.decode()
        ),
      ]);
      await document.fonts.ready;

      if (
        !document.fonts.check('900 30px "Roboto"', "Player Name") ||
        !document.fonts.check('400 30px "Rubik Mono One"', "1234567890")
      ) {
        throw new Error("The exact Hlorenzi table fonts could not be loaded.");
      }
    });
    // TypeScript runners can annotate nested functions with an esbuild helper.
    // The browser context does not inherit that helper, so provide the no-op form
    // before serializing the canvas renderer.
    await page.evaluate("globalThis.__name = (target) => target");

    const dataUrl = await page.evaluate(
      ({ date, ffaColor, heading, suppliedRaceCount, tableTeams, teamColors }) => {
        type CanvasTeam = RenderTeam & {
          background: string;
          colorValue: number;
          height: number;
          hue: number;
          rank: number;
          saturation: number;
          score: number;
          scoreBeforePenalty: number;
          top: number;
        };
        type CanvasPlayer = RenderPlayer & { rank: number };

        const escapeColor = (value: string | null): string | null => {
          if (!value || !/^[0-9a-f]{6}$/i.test(value)) return null;
          return `#${value}`;
        };

        const hsvToHex = (h: number, s: number, v: number): string => {
          const index = Math.floor(h * 6);
          const fraction = h * 6 - index;
          const p = v * (1 - s);
          const q = v * (1 - fraction * s);
          const t = v * (1 - (1 - fraction) * s);
          const rgb = [
            [v, t, p],
            [q, v, p],
            [p, v, t],
            [p, q, v],
            [t, p, v],
            [v, p, q],
          ][index % 6];
          return `#${rgb
            .map((channel) => Math.round(channel * 255).toString(16).padStart(2, "0"))
            .join("")}`;
        };

        const hexToHsv = (hex: string): { h: number; s: number; v: number } => {
          const red = Number.parseInt(hex.slice(1, 3), 16) / 255;
          const green = Number.parseInt(hex.slice(3, 5), 16) / 255;
          const blue = Number.parseInt(hex.slice(5, 7), 16) / 255;
          const maximum = Math.max(red, green, blue);
          const minimum = Math.min(red, green, blue);
          const delta = maximum - minimum;
          let hue = 0;
          if (delta > 0) {
            if (maximum === red) hue = ((green - blue) / delta) % 6;
            else if (maximum === green) hue = (blue - red) / delta + 2;
            else hue = (red - green) / delta + 4;
            hue /= 6;
            if (hue < 0) hue += 1;
          }
          return { h: hue, s: maximum === 0 ? 0 : delta / maximum, v: maximum };
        };

        const teamColor = (
          team: RenderTeam,
          index: number,
          isFfa: boolean
        ): Pick<CanvasTeam, "background" | "colorValue" | "hue" | "saturation"> => {
          const explicit = escapeColor(team.color);
          if (explicit) {
            const hsv = hexToHsv(explicit);
            return {
              background: explicit,
              colorValue: hsv.v,
              hue: hsv.h,
              saturation: hsv.s,
            };
          }

          const automatic = isFfa ? ffaColor : teamColors[index % teamColors.length];
          const hsv = hexToHsv(automatic);
          return {
            background: automatic,
            colorValue: hsv.v,
            hue: hsv.h,
            saturation: hsv.s,
          };
        };

        const ordinal = (rank: number): string => {
          const mod100 = rank % 100;
          if (mod100 >= 11 && mod100 <= 13) return `${rank}th`;
          if (rank % 10 === 1) return `${rank}st`;
          if (rank % 10 === 2) return `${rank}nd`;
          if (rank % 10 === 3) return `${rank}rd`;
          return `${rank}th`;
        };

        const competitionRanks = (values: number[]): number[] => {
          let previous: number | undefined;
          let previousRank = 0;
          return values.map((value, index) => {
            if (previous !== undefined && value === previous) return previousRank;
            previous = value;
            previousRank = index + 1;
            return previousRank;
          });
        };

        const roundRect = (
          context: CanvasRenderingContext2D,
          x: number,
          y: number,
          width: number,
          height: number,
          radius: number
        ) => {
          context.beginPath();
          context.roundRect(x, y, width, height, radius);
          context.fill();
        };

        const drawPlacementIcon = (
          context: CanvasRenderingContext2D,
          rank: number,
          x: number,
          y: number,
          size: number
        ) => {
          const image = document.querySelector<HTMLImageElement>(`#rank-${rank}`);
          if (!image || !image.complete || image.naturalWidth === 0) {
            throw new Error(`Placement icon ${rank} is unavailable.`);
          }
          context.drawImage(image, x - size / 2, y - size / 2, size, size);
        };

        const sourceTeams = tableTeams.map((team) => ({
          ...team,
          players: team.players.map((player) => ({ ...player })) as CanvasPlayer[],
          score:
            team.players.reduce((sum, player) => sum + player.total, 0) + team.penalty,
          scoreBeforePenalty: team.players.reduce(
            (sum, player) => sum + player.totalBeforePenalty,
            0
          ),
        }));
        sourceTeams.sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag));
        const ranks = competitionRanks(sourceTeams.map((team) => team.score));
        const teams = sourceTeams.map(
          (team, index) =>
            ({
              ...team,
              ...teamColor(team, index, sourceTeams.length === 1),
              height: 0,
              rank: ranks[index],
              top: 0,
            }) as CanvasTeam
        );

        const allPlayers: CanvasPlayer[] = teams
          .flatMap((team) => team.players as CanvasPlayer[])
          .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
        const playerRanks = competitionRanks(allPlayers.map((player) => player.total));
        allPlayers.forEach((player, index) => {
          player.rank = playerRanks[index];
        });

        const rawScoreColumns = Math.max(
          1,
          ...allPlayers.map((player) => player.scores.length)
        );
        const scoreColumns = rawScoreColumns > 1 ? rawScoreColumns + 1 : 1;
        const rowHeight = 520 / 14;
        const headerHeight = 520 / 13;
        const rowCount = allPlayers.length + teams.filter((team) => team.penalty !== 0).length;
        const width = 860 + 40 * (scoreColumns - 1);
        const height = 520 + (Math.max(12, rowCount) - 12) * rowHeight;
        const canvas = document.querySelector<HTMLCanvasElement>("#table");
        if (!canvas) throw new Error("Local table canvas is missing.");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Local table canvas could not be created.");

        context.fillStyle = "#000";
        context.fillRect(0, 0, width, height);
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillStyle = "#fff";
        const headerFontSize = headerHeight * 0.65;
        context.font = `900 ${headerFontSize}px Roboto, Verdana, sans-serif`;
        const raceText = suppliedRaceCount
          ? `    •    ${suppliedRaceCount} race${suppliedRaceCount === 1 ? "" : "s"}`
          : "";
        context.fillText(
          `${heading ? `${heading}    •    ` : ""}${date}${raceText}`,
          width / 2,
          headerHeight / 2 + headerFontSize * 0.1,
          width - 160
        );
        context.fillStyle = "#777";
        context.font = `700 ${Math.round(headerHeight * 0.38)}px Roboto, Arial, sans-serif`;
        context.textAlign = "right";
        context.fillText("VSMK", width - 14, headerHeight / 2 + 1, 120);

        const contentHeight = height - headerHeight;
        const baseHeight = teams.reduce(
          (sum, team) => sum + (team.players.length + (team.penalty ? 1 : 0)) * rowHeight,
          0
        );
        const extraPerTeam = Math.max(0, (contentHeight - baseHeight) / teams.length);
        let nextTop = headerHeight;
        for (const team of teams) {
          team.top = nextTop;
          team.height =
            (team.players.length + (team.penalty ? 1 : 0)) * rowHeight + extraPerTeam;
          nextTop += team.height;
        }

        const columns = 56 + scoreColumns * 4;
        const column = width / columns;
        const showTeamRanks = teams.length > 1;
        const teamRankWidth = showTeamRanks ? column * 4 : 0;
        const teamNameWidth = (showTeamRanks ? 16 : 20) * column;
        const teamNameX = teamRankWidth + teamNameWidth / 2;
        const playerX = teamRankWidth + teamNameWidth;
        const playerWidth = width - 40 * column;
        const teamScoreWidth = column * 20;
        const teamScoreX = playerX + playerWidth + teamScoreWidth / 2;
        const playerColumns = 16 + scoreColumns * 4;
        const playerColumn = playerWidth / playerColumns;
        const playerNameWidth = playerColumn * 13;
        const playerNameX = playerNameWidth / 2;
        const playerScoreWidth = playerColumn * 4;
        const playerScoreX = playerNameWidth + playerScoreWidth / 2;
        const playerRankX =
          playerNameWidth + playerScoreWidth * scoreColumns + playerColumn * 1.5;
        const teamContentHeight = (team: CanvasTeam) => Math.max(1, team.height - headerHeight);
        const teamTagSize = (team: CanvasTeam) =>
          Math.floor(Math.min(teamContentHeight(team) * 1.5, teamScoreWidth * 0.35));
        let maxTeamTagWidth = 0;
        for (const team of teams) {
          context.font = `900 ${teamTagSize(team)}px Roboto, Verdana, sans-serif`;
          maxTeamTagWidth = Math.max(
            maxTeamTagWidth,
            Math.min(context.measureText(team.tag).width, teamNameWidth - 20)
          );
        }
        const teamRankX = (teamNameX - maxTeamTagWidth / 2) / 2;

        for (const team of teams) {
          context.fillStyle = team.background;
          context.globalAlpha = 1;
          context.fillRect(0, team.top, width, team.height + 1);

          // Use the complete color band for the dot field. Hlorenzi's renderer
          // removes a half-header margin from both sides of the clan content,
          // while the texture still visually spans the entire band.
          const contentHeight = Math.max(1, team.height);
          const contentTop = team.top;
          context.fillStyle = hsvToHex(
            team.hue,
            Math.max(0, team.saturation - 0.1),
            team.colorValue * 0.4
          );
          let alternateDots = true;
          for (
            let distance = 0;
            distance < contentHeight / 2 + headerHeight / 2 + 10;
            distance += 10
          ) {
            alternateDots = !alternateDots;
            for (let dotX = alternateDots ? 7.5 : 0; dotX < width + 10; dotX += 14) {
              context.globalAlpha = 0.15 * Math.sin((Math.PI * distance) / contentHeight);
              context.beginPath();
              context.arc(dotX, contentTop + contentHeight / 2 + distance, 4, 0, Math.PI * 2);
              context.arc(dotX, contentTop + contentHeight / 2 - distance, 4, 0, Math.PI * 2);
              context.fill();
            }
          }
          context.globalAlpha = 1;

          const teamCenterY = team.top + team.height / 2;
          const tagSize = teamTagSize(team);
          if (team.players.length > 1) {
            if (showTeamRanks) {
              if (team.rank <= 3) {
                drawPlacementIcon(
                  context,
                  team.rank,
                  teamRankX,
                  teamCenterY,
                  teamRankWidth * 0.8
                );
              } else {
                context.fillStyle = "rgba(0,0,0,.62)";
                const rankFontSize = rowHeight * 0.95 * 0.6;
                context.font = `900 ${rankFontSize}px Roboto, Verdana, sans-serif`;
                context.textAlign = "center";
                context.fillText(
                  ordinal(team.rank),
                  teamRankX,
                  teamCenterY + rankFontSize * 0.1,
                  teamRankWidth
                );
              }
            }

            context.fillStyle = "#000000";
            context.font = `900 ${tagSize}px Roboto, Verdana, sans-serif`;
            context.textAlign = "center";
            context.fillText(team.tag, teamNameX, teamCenterY, teamNameWidth - 20);
            if (team.name) {
              context.font = `900 ${Math.floor(tagSize * 0.25)}px Roboto, Verdana, sans-serif`;
              context.fillText(
                team.name,
                teamNameX,
                teamCenterY + tagSize * 0.8,
                teamNameWidth - 20
              );
            }

            context.save();
            context.translate(teamScoreX, teamCenterY + tagSize * 0.1);
            context.scale(0.75, 1);
            context.font = `${tagSize}px "Rubik Mono One"`;
            context.fillText(String(team.score), 0, 0, teamScoreWidth - 20);
            context.restore();
          }

          const renderedRows = team.players.length + (team.penalty ? 1 : 0);
          const rowsTop = teamCenterY - (renderedRows * rowHeight) / 2;
          for (let index = 0; index < team.players.length; index++) {
            const player = team.players[index] as CanvasPlayer;
            const y = rowsTop + index * rowHeight;
            context.fillStyle = hsvToHex(
              team.hue,
              Math.max(0, team.saturation - 0.1),
              team.colorValue * 0.6
            );
            context.globalAlpha = 0.4;
            roundRect(context, playerX, y + 2, playerWidth, rowHeight - 4, 5);
            context.globalAlpha = 1;

            context.fillStyle = "#000000";
            context.font = `900 ${rowHeight * 0.65}px Roboto, Verdana, sans-serif`;
            context.textAlign = "center";
            context.save();
            context.translate(playerX + playerNameX, y + rowHeight / 2);
            context.scale(0.95, 1);
            context.fillText(player.name, 0, 0, playerNameWidth);
            context.restore();

            if (scoreColumns > 1) {
              for (let scoreIndex = 0; scoreIndex < rawScoreColumns; scoreIndex++) {
                if (scoreIndex > 0) {
                  const dividerX =
                    playerX + playerScoreX + playerScoreWidth * (scoreIndex - 0.5);
                  context.fillStyle = "rgba(255,255,255,.3)";
                  context.fillRect(dividerX - 1, y + rowHeight * 0.1, 2, rowHeight * 0.8);
                }
                context.save();
                context.translate(
                  playerX + playerScoreX + playerScoreWidth * scoreIndex,
                  y + rowHeight / 2 + 1
                );
                context.scale(0.75, 1);
                context.fillStyle = "rgba(0,0,0,.8)";
                context.font = `${rowHeight * 0.55}px "Rubik Mono One"`;
                context.fillText(String(player.scores[scoreIndex] ?? 0), 0, 0, playerScoreWidth);
                context.restore();
              }

              const totalCellX =
                playerX + playerScoreX + playerScoreWidth * (scoreColumns - 1);
              context.fillStyle = "rgba(255,255,255,.3)";
              context.fillRect(
                totalCellX - playerScoreWidth / 2,
                y + 2,
                playerScoreWidth,
                rowHeight - 4
              );
            }

            const totalX = playerX + playerScoreX + playerScoreWidth * (scoreColumns - 1);
            context.save();
            context.translate(totalX, y + rowHeight / 2 + 1);
            context.scale(0.75, 1);
            context.fillStyle = "#000000";
            context.font = `${rowHeight * 0.65}px "Rubik Mono One"`;
            context.fillText(String(player.totalBeforePenalty), 0, 0, playerScoreWidth);
            context.restore();

            if (player.penalty < 0) {
              context.fillStyle = "#000000";
              context.font = `${rowHeight * 0.45}px "Rubik Mono One"`;
              context.fillText(`(${player.penalty})`, totalX + playerScoreWidth * 0.8, y + rowHeight / 2 + 1);
            }

            if (player.rank <= 3) {
              drawPlacementIcon(
                context,
                player.rank,
                playerX + playerRankX,
                y + rowHeight / 2,
                rowHeight * 0.8
              );
            } else {
              context.fillStyle = "rgba(0,0,0,.62)";
              context.font = `900 ${rowHeight * 0.65 * 0.6}px Roboto, Verdana, sans-serif`;
              context.fillText(
                ordinal(player.rank),
                playerX + playerRankX,
                y + rowHeight / 2,
                playerColumn * 3
              );
            }
          }

          if (team.penalty) {
            const penaltyY = rowsTop + team.players.length * rowHeight;
            context.fillStyle = hsvToHex(
              team.hue,
              Math.max(0, team.saturation - 0.1),
              team.colorValue * 0.6
            );
            context.globalAlpha = 0.4;
            roundRect(context, playerX + 30, penaltyY + 7, playerWidth - 60, rowHeight - 14, 5);
            context.globalAlpha = 1;
            context.fillStyle = "#000000";
            context.font = `900 ${rowHeight * 0.45}px Roboto, Verdana, sans-serif`;
            context.save();
            context.translate(playerX + playerNameX, penaltyY + rowHeight / 2 + 2);
            context.scale(0.95, 1);
            context.fillText("Penalty", 0, 0, playerNameWidth);
            context.restore();
            context.font = `${rowHeight * 0.45}px "Rubik Mono One"`;
            context.fillText(
              String(team.penalty),
              playerX + playerScoreX + playerScoreWidth * (scoreColumns - 1),
              penaltyY + rowHeight / 2
            );
          }
        }

        for (let index = 0; index < teams.length - 1; index++) {
          const current = teams[index];
          const next = teams[index + 1];
          const y = current.top + current.height;
          context.fillStyle = "rgba(0,0,0,.55)";
          context.fillRect(55, y - 2, width - 180, 4);
          context.fillStyle = "#000000";
          context.font = `900 ${rowHeight * 0.75}px Roboto, Verdana, sans-serif`;
          context.fillText(`±${current.score - next.score}`, width - 90, y, 60);
        }

        return canvas.toDataURL("image/png");
      },
      {
        date: dateLabel(playedAt),
        ffaColor: FFA_TABLE_COLOR,
        heading: title ?? null,
        suppliedRaceCount: exactRaceCount,
        tableTeams: teams,
        teamColors: TEAM_TABLE_COLORS,
      }
    );

    const encoded = dataUrl.split(",", 2)[1];
    if (!encoded) throw new Error("The local table renderer did not return a PNG image.");
    const image = Buffer.from(encoded, "base64");
    if (image.length < 24 || image.subarray(0, 8).toString("hex") !== PNG_SIGNATURE) {
      throw new Error("The local table renderer returned an invalid PNG image.");
    }
    if (image.length > 5 * 1024 * 1024) {
      throw new Error("The local table renderer returned an unexpectedly large image.");
    }

    const result = new Uint8Array(image.length);
    result.set(image);
    const elapsed = Math.round(performance.now() - startedAt);
    console.info(`Local table image rendered in ${elapsed}ms (${image.readUInt32BE(16)}x${image.readUInt32BE(20)}).`);
    return result;
  } finally {
    await context.close();
  }
}
