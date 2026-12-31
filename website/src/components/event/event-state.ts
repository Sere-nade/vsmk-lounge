"use client";

import { useEffect, useState } from "react";
import type { TrackList, TrackMode } from "@/lib/event-tracks";
import type { PointSystem } from "@/lib/event-table";
import { GP_COUNT } from "@/lib/event-table";
import type { Lineup } from "@/lib/lineup";

export type EventState = {
  /** Tells the points of this event apart from those of an older one */
  id: string;
  tier: string;
  mode: string;
  humanText: string;
  lineup: Lineup | null;
  trackList: TrackList;
  trackMode: TrackMode;
  tracks: string[];
  /** CPU order of each GP, best first. Only used online. */
  orders: (string[] | null)[];
  gpTexts: string[];
  /** Skin name (lowercase) to lineup name */
  aliases: Record<string, string>;
  pointSystem: PointSystem;
  /** Event the finished table was submitted as */
  mogiId: string | null;
};

export const EMPTY_RESULTS = {
  orders: Array.from({ length: GP_COUNT }, () => null),
  gpTexts: Array.from({ length: GP_COUNT }, () => ""),
  aliases: {},
  mogiId: null,
};

export const NEW_EVENT: EventState = {
  id: "",
  tier: "A",
  mode: "random",
  humanText: "",
  lineup: null,
  trackList: "RT",
  trackMode: "vote",
  tracks: [],
  pointSystem: "MK8DX",
  ...EMPTY_RESULTS,
};

// Change the number whenever EventState changes shape, so old saves are ignored.
const STORAGE_KEY = "vsmk-event-1";

function load(): EventState {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!saved) return NEW_EVENT;
    // Events started before the vote existed keep the tracks they already have
    return { ...NEW_EVENT, trackMode: saved.tracks?.length > 0 ? "list" : "vote", ...saved };
  } catch {
    return NEW_EVENT;
  }
}

/** The event in progress, kept in this browser so a reload doesn't lose it. */
export function useEventState() {
  const [event, setEvent] = useState<EventState>(load);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(event));
    } catch {
      // Private browsing or full storage: the page still works, it just won't be remembered.
    }
  }, [event]);
  // The points can arrive in another tab
  useEffect(() => {
    const onStorage = (change: StorageEvent) => {
      if (change.key === STORAGE_KEY) setEvent(load());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const update = (changes: Partial<EventState>) => setEvent((old) => ({ ...old, ...changes }));
  return [event, update] as const;
}
