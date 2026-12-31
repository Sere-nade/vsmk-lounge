import { mkpcTrackNumber, TRACKS, type TrackList } from "@/lib/event-tracks";
import { MKPC_DIFFICULTIES, type MkpcSettings } from "@/lib/lineup";
import { MKPC_URL } from "@/lib/mkpc-skins";

export type MkpcPick = {
  name: string;
  skinId: number | null;
  /** Speed compared to the other CPUs, or null to let the picking order decide */
  skill: number | null;
};
export type MkpcTracks = {
  list: TrackList;
  names: (string | null)[];
  /** The tracks are voted in MKPC before each race, so there are no names yet */
  vote: boolean;
};

/** What is played, so its points come back to the right place. */
export type MkpcGp = {
  event: string;
  /** The first GP to play, from 0. Alone, the event goes on until its last race. */
  gp: number;
  humans: string[];
  /** null in FFA and online, where the room decides the teams */
  teams: MkpcTeams | null;
};
/** The tags of the teams, and the team (from 0) of each racer. */
export type MkpcTeams = { tags: string[]; humans: number[]; picks: number[] };

/** Picks for the helper that runs in MKPC (public/mkpc-helper.js), as text safe in an address. */
export function encodePicks(
  label: string,
  { event, gp, humans, teams }: MkpcGp,
  picks: MkpcPick[],
  settings: MkpcSettings | undefined,
  tracks: MkpcTracks
): string {
  const speed = (skill: number | null) => skill && skill * (settings?.cpuSpeed ?? 1);
  const data = {
    label,
    event,
    gp,
    humans: humans.length,
    players: humans,
    teams: teams && [teams.tags, teams.humans, teams.picks],
    picks: picks.map((pick) => [pick.name, pick.skinId, speed(pick.skill)]),
    difficulty: settings && MKPC_DIFFICULTIES.indexOf(settings.difficulty),
    stats: settings?.stats,
    tracks: tracks.names.map((name) => name && [name, mkpcTrackNumber(tracks.list, name)]),
    // What the CPUs can vote for. Weight 0: banned.
    pool: tracks.vote
      ? TRACKS[tracks.list].map(([name, weight]) => [
          name,
          mkpcTrackNumber(tracks.list, name),
          weight,
        ])
      : undefined,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  return `#vsmk=${base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

export function mkpcGameUrl(code: string): string {
  return `${MKPC_URL}/mariokart.php${code}`;
}

/** Address of the bookmark that loads the helper from this site into the game's page. */
export function helperBookmark(siteOrigin: string): string {
  const src = JSON.stringify(`${siteOrigin}/mkpc-helper.js`);
  return `javascript:(()=>{const s=document.createElement("script");s.src=${src};document.body.append(s)})()`;
}
