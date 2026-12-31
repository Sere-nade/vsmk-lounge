export type TrackList = "RT" | "CT";
/** Alone, everyone can vote before each race. Online, the tracks are picked in advance. */
export type TrackMode = "vote" | "list";

export const TRACKS_PER_EVENT = 12;
export const RACES_PER_GP = 4;
/** Shown when the players vote for the track instead. */
export const VOTE = "[Vote]";
const VOTE_CHANCE = 1 / 12;

/** Track and weight. 0: banned, 0.5: appears half as often, 1: normal. */
const RT_TRACKS: [string, number][] = [
  ["SNES Mario Circuit 1", 1],
  ["SNES Donut Plains 1", 1],
  ["SNES Koopa Beach 1", 1],
  ["SNES Choco Island 1", 1],
  ["SNES Vanilla Lake 1", 1],
  ["SNES Ghost Valley 1", 1],
  ["SNES Mario Circuit 2", 1],
  ["SNES Bowser Castle 1", 1],
  ["SNES Donut Plains 2", 1],
  ["SNES Bowser Castle 2", 1],
  ["SNES Choco Island 2", 1],
  ["SNES Mario Circuit 3", 1],
  ["SNES Koopa Beach 2", 1],
  ["SNES Vanilla Lake 2", 1],
  ["SNES Ghost Valley 2", 1],
  ["SNES Donut Plains 3", 1],
  ["SNES Ghost Valley 3", 1],
  ["SNES Mario Circuit 4", 1],
  ["SNES Bowser Castle 3", 1],
  ["SNES Rainbow Road", 1],
  ["GBA Peach Circuit", 1],
  ["GBA Shy Guy Beach", 1],
  ["GBA Riverside Park", 1],
  ["GBA Bowser Castle 1", 1],
  ["GBA Mario Circuit", 1],
  ["GBA Boo Lake", 1],
  ["GBA Cheese Land", 1],
  ["GBA Bowser Castle 2", 1],
  ["GBA Luigi Circuit", 1],
  ["GBA Sky Garden", 1],
  ["GBA Cheep Cheep Island", 1],
  ["GBA Sunset Wilds", 1],
  ["GBA Snow Land", 1],
  ["GBA Ribbon Road", 1],
  ["GBA Yoshi Desert", 1],
  ["GBA Bowser Castle 3", 1],
  ["GBA Lakeside Park", 1],
  ["GBA Broken Pier", 1],
  ["GBA Bowser Castle 4", 1],
  ["GBA Rainbow Road", 1],
  ["DS Figure-8 Circuit", 1],
  ["DS Yoshi Falls", 1],
  ["DS Cheep Cheep Beach", 1],
  ["DS Luigi's Mansion", 1],
  ["DS Desert Hills", 1],
  ["DS Delfino Square", 1],
  ["DS Waluigi Pinball", 1],
  ["DS Shroom Ridge", 0],
  ["DS DK Pass", 1],
  ["DS Tick Tock Clock", 1],
  ["DS Mario Circuit", 1],
  ["DS Airship Fortress", 0.5],
  ["DS Wario Stadium", 1],
  ["DS Peach Gardens", 1],
  ["DS Bowser Castle", 0],
  ["DS Rainbow Road", 1],
];

const CT_TRACKS: [string, number][] = [
  ["Mario Circuit", 1],
  ["Dino Dino Jungle", 1],
  ["Neo Bowser City", 1],
  ["Delfino Square", 1],
  ["Luigi Circuit", 1],
  ["Choco Mountain", 1],
  ["Haunted Village", 1],
  ["Thwomp Ruins", 1],
  ["Sydney Sprint", 1],
  ["Ice Ice Mountain", 1],
  ["Bowser Factory", 1],
  ["Rainbow Road", 1],
  ["Wario Falls", 1],
  ["Ghost Valley 2", 1],
  ["Grumble Volcano", 1],
  ["Yacht Sommer", 0],
  ["Wario Stadium", 1],
  ["Snow Land", 1],
  ["Shy Guy Bazaar", 1],
  ["Dragon's Fortress", 1],
  ["Dry Dry Ruins", 1],
  ["Creta", 1],
  ["Twisted Mansion", 1],
  ["Airship Fortress", 1],
];

export const TRACKS: Record<TrackList, [string, number][]> = { RT: RT_TRACKS, CT: CT_TRACKS };

/** The tracks from a GP until the end of the event. Those that aren't picked yet are null. */
export function tracksFrom(tracks: string[], gp: number): (string | null)[] {
  return Array.from(
    { length: TRACKS_PER_EVENT - gp * RACES_PER_GP },
    (_, i) => tracks[gp * RACES_PER_GP + i] ?? null
  );
}

/** Tracks of one GP. Those that aren't picked yet are null. */
export function gpTracks(tracks: string[], gp: number): (string | null)[] {
  return Array.from({ length: RACES_PER_GP }, (_, i) => tracks[gp * RACES_PER_GP + i] ?? null);
}

/** Place of an RT track in Mario Kart PC, from 0. The list above is in the game's order. */
export function mkpcTrackNumber(list: TrackList, name: string): number | null {
  const index = list === "RT" ? RT_TRACKS.findIndex(([track]) => track === name) : -1;
  return index === -1 ? null : index;
}

/** Picks the next track. A track never comes back in the same event, but a vote can. */
export function pickTrack(list: TrackList, picked: string[]): string {
  if (Math.random() < VOTE_CHANCE) return VOTE;
  const pool = TRACKS[list].filter(([name, weight]) => weight > 0 && !picked.includes(name));
  let roll = Math.random() * pool.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [name, weight] of pool) {
    roll -= weight;
    if (roll < 0) return name;
  }
  return pool[pool.length - 1][0];
}

export function fillTracks(list: TrackList, picked: string[]): string[] {
  const tracks = [...picked];
  while (tracks.length < TRACKS_PER_EVENT) tracks.push(pickTrack(list, tracks));
  return tracks;
}
