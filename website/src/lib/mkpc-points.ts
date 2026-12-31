import { GP_COUNT } from "@/lib/event-table";
import { TRACKS_PER_EVENT } from "@/lib/event-tracks";

/** Name of the Lineup tab, so the helper in MKPC can send the points to the tab already open. */
export const LINEUP_WINDOW = "vsmk-lineup";
const HASH = "#points=";

export type ReceivedPoints = {
  event: string;
  /** The GP that was just played */
  latest: number;
  /** Text for the points box of each GP: one "name|points" line per player */
  texts: Map<number, string>;
  /** The tracks voted in MKPC so far, null if unknown. Empty when they were picked in advance. */
  tracks: (string | null)[];
};

/** Reads the points sent by the helper (public/mkpc-helper.js) in the page's address. */
export function decodePoints(hash: string): ReceivedPoints | null {
  if (!hash.startsWith(HASH)) return null;
  try {
    const base64 = hash.slice(HASH.length).replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    const isGp = (gp: unknown) => Number.isInteger(gp) && Number(gp) >= 0 && Number(gp) < GP_COUNT;
    const texts = new Map<number, string>();
    for (const { gp, points } of data.gps) {
      if (!isGp(gp)) return null;
      const lines = points.map(([name, total]: [unknown, unknown]) => {
        if (typeof name !== "string" || !Number.isInteger(total)) throw new Error("Invalid points");
        return `${name.replace(/\s+/g, " ").trim()}|${total}`;
      });
      texts.set(gp, lines.join("\n"));
    }
    if (!isGp(data.latest) || !texts.has(data.latest)) return null;
    const tracks = (Array.isArray(data.tracks) ? data.tracks : [])
      .slice(0, TRACKS_PER_EVENT)
      .map((name: unknown) => (typeof name === "string" ? name.slice(0, 60) : null));
    return { event: String(data.event ?? ""), latest: data.latest, texts, tracks };
  } catch {
    return null;
  }
}
