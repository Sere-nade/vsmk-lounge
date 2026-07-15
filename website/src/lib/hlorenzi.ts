import "server-only";

import { existsSync } from "node:fs";
import type { MogiFormat } from "@/generated/prisma/enums";

type TableTeam = {
  tag?: string;
  players: { name: string; raceScores: number[] }[];
};

type HlorenziCaptureState = {
  contentPixels: number;
  height: number;
  since: number;
  srcLength: number;
  width: number;
};

type PngSize = {
  height: number;
  width: number;
};

const HLORENZI_NAVIGATION_TIMEOUT_MS = 20_000;
const HLORENZI_RENDER_TIMEOUT_MS = 45_000;

function safeLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function countMeaningfulTableLines(tableText: string): number {
  return tableText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean).length;
}

function countMaxRaceScoreColumns(tableText: string): number {
  return tableText
    .split(/\r?\n/)
    .map((line) => {
      const scoreText = line.trim().match(/\s+(!*[0-9+|-]+)$/)?.[1];
      if (!scoreText) return 0;

      return scoreText
        .replace(/^!+/, "")
        .split("|")
        .filter((score) => /[+-]?\d+/.test(score)).length;
    })
    .reduce((max, count) => Math.max(max, count), 0);
}

function expectedHlorenziImageWidth(tableText: string): number {
  const raceScoreColumns = countMaxRaceScoreColumns(tableText);
  return 860 + (raceScoreColumns > 1 ? raceScoreColumns * 40 : 0);
}

function readPngSize(image: Buffer): PngSize | null {
  const pngSignature = "89504e470d0a1a0a";
  if (image.length < 24 || image.subarray(0, 8).toString("hex") !== pngSignature) {
    return null;
  }

  return {
    height: image.readUInt32BE(20),
    width: image.readUInt32BE(16),
  };
}

export function buildHlorenziText(format: MogiFormat, teams: TableTeam[]): string {
  if (format === "FFA") {
    return [
      "-",
      ...teams.flatMap((team) =>
        team.players.map(
          (player) => `${safeLine(player.name)} ${player.raceScores.join("|")}`
        )
      ),
    ].join("\n");
  }

  return teams
    .map((team, index) =>
      [
        safeLine(team.tag || `Team ${index + 1}`),
        ...team.players.map(
          (player) => `${safeLine(player.name)} ${player.raceScores.join("|")}`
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
  playedAt: Date
): Promise<Uint8Array<ArrayBuffer>> {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
    args: ["--disable-gpu", "--no-sandbox"],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const timestamp = playedAt.getTime();
    await context.addInitScript(`
      (() => {
        const NativeDate = Date;
        const timestamp = ${JSON.stringify(timestamp)};
        class FixedDate extends NativeDate {
          constructor(...args) {
            super(...(args.length ? args : [timestamp]));
          }
          static now() { return timestamp; }
        }
        globalThis.Date = FixedDate;
      })();
    `);
    const page = await context.newPage();
    const url = new URL("https://gb.hlorenzi.com/table");
    url.searchParams.set("data", tableText);
    url.searchParams.set("game", "mkwii");

    await page.goto(url.toString(), {
      waitUntil: "domcontentloaded",
      timeout: HLORENZI_NAVIGATION_TIMEOUT_MS,
    });
    const expectedMinImageWidth = expectedHlorenziImageWidth(tableText);
    const minContentPixels = Math.max(
      80,
      Math.min(1_000, countMeaningfulTableLines(tableText) * 25)
    );
    let dataUrl: string;
    try {
      const dataUrlHandle = await page.waitForFunction(
        ({ expectedMinImageWidth, minContentPixels, stableForMs }) => {
          const image = document.querySelector<HTMLImageElement>(
            'img[src^="data:image/png;base64,"]'
          );
          if (!image?.src || !image.complete || image.naturalWidth === 0) {
            return false;
          }
          if (image.naturalWidth < expectedMinImageWidth) {
            return false;
          }
          if (Number(getComputedStyle(image).opacity) < 0.99) {
            return false;
          }

          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!context) return false;

          context.drawImage(image, 0, 0);

          const startY = Math.floor(canvas.height * 0.16);
          const pixels = context.getImageData(
            0,
            startY,
            canvas.width,
            canvas.height - startY
          ).data;
          let contentPixels = 0;

          for (let index = 0; index < pixels.length; index += 16) {
            const red = pixels[index] ?? 0;
            const green = pixels[index + 1] ?? 0;
            const blue = pixels[index + 2] ?? 0;
            const alpha = pixels[index + 3] ?? 0;

            if (alpha > 80 && red + green + blue > 90) {
              contentPixels += 1;
            }
          }

          const now = performance.now();
          const globalState = window as typeof window & {
            __hlorenziCaptureState?: HlorenziCaptureState & { src?: string };
          };
          const previous = globalState.__hlorenziCaptureState;
          globalState.__hlorenziCaptureState = {
            contentPixels,
            height: canvas.height,
            since: previous?.src === image.src ? previous.since : now,
            src: image.src,
            srcLength: image.src.length,
            width: canvas.width,
          };

          const isReady =
            contentPixels >= minContentPixels &&
            now - globalState.__hlorenziCaptureState.since >= stableForMs;

          return isReady ? image.src : false;
        },
        { expectedMinImageWidth, minContentPixels, stableForMs: 1_500 },
        { timeout: HLORENZI_RENDER_TIMEOUT_MS, polling: 500 }
      );

      const value = await dataUrlHandle.jsonValue();
      if (typeof value !== "string") {
        throw new Error("Hlorenzi did not return a PNG image.");
      }
      dataUrl = value;
    } catch {
      const state = await page
        .evaluate<HlorenziCaptureState | undefined>(
          () =>
            (
              window as typeof window & {
                __hlorenziCaptureState?: HlorenziCaptureState;
              }
            ).__hlorenziCaptureState
        )
        .catch(() => undefined);

      const details = state
        ? ` Last image was ${state.width}x${state.height} with ${state.contentPixels} detected table pixels. Expected at least ${expectedMinImageWidth}px wide.`
        : "";
      throw new Error(
        `Hlorenzi did not finish rendering the table rows within ${Math.round(
          HLORENZI_RENDER_TIMEOUT_MS / 1000
        )} seconds.${details}`
      );
    }

    const encoded = dataUrl?.split(",", 2)[1];
    if (!encoded) throw new Error("Hlorenzi did not return a PNG image.");

    const image = Buffer.from(encoded, "base64");
    const imageSize = readPngSize(image);
    if (!imageSize) {
      throw new Error("Hlorenzi returned an invalid PNG image.");
    }
    if (imageSize.width < expectedMinImageWidth) {
      throw new Error(
        `Hlorenzi returned a blank table image (${imageSize.width}x${imageSize.height}).`
      );
    }
    if (image.length > 5 * 1024 * 1024) {
      throw new Error("Hlorenzi returned an unexpectedly large image.");
    }

    const result = new Uint8Array(image.length);
    result.set(image);
    return result;
  } finally {
    await browser.close();
  }
}
