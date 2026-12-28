"use client";

import type { EventState } from "@/components/event/event-state";
import { activeButtonClass, buttonClass, CopyButton, Panel } from "@/components/event/ui";
import { fillTracks, pickTrack, RACES_PER_GP, TRACKS_PER_EVENT, type TrackList } from "@/lib/event-tracks";

const TRACK_LISTS: TrackList[] = ["RT", "CT"];

export function TracksPanel({
  event,
  update,
}: {
  event: EventState;
  update: (changes: Partial<EventState>) => void;
}) {
  const { tracks, trackList } = event;
  const full = tracks.length >= TRACKS_PER_EVENT;

  return (
    <Panel title="Tracks">
      <div className="flex flex-wrap gap-2">
        {TRACK_LISTS.map((list) => (
          <button
            key={list}
            type="button"
            aria-pressed={trackList === list}
            className={trackList === list ? activeButtonClass : buttonClass}
            disabled={tracks.length > 0 && trackList !== list}
            onClick={() => update({ trackList: list })}
          >
            {list}
          </button>
        ))}
        <button
          type="button"
          className={buttonClass}
          disabled={full}
          onClick={() => update({ tracks: [...tracks, pickTrack(trackList, tracks)] })}
        >
          Pick next track
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={full}
          onClick={() => update({ tracks: fillTracks(trackList, tracks) })}
        >
          Pick all {TRACKS_PER_EVENT}
        </button>
        <CopyButton
          label="Copy tracks"
          disabled={tracks.length === 0}
          text={() => tracks.map((track, i) => `${i + 1}. ${track}`).join("\n")}
        />
        <button
          type="button"
          className={buttonClass}
          disabled={tracks.length === 0}
          onClick={() => {
            if (window.confirm("Clear the picked tracks?")) update({ tracks: [] });
          }}
        >
          Clear
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: TRACKS_PER_EVENT / RACES_PER_GP }, (_, gp) => (
          <div key={gp}>
            <h3 className="text-sm font-semibold text-zinc-400">GP {gp + 1}</h3>
            <ol className="text-sm">
              {Array.from({ length: RACES_PER_GP }, (_, race) => {
                const index = gp * RACES_PER_GP + race;
                const latest = index === tracks.length - 1;
                return (
                  <li
                    key={race}
                    className={`flex gap-2 border-b border-[#454d55] py-1.5 ${
                      latest ? "font-semibold text-[#b0f442]" : ""
                    }`}
                  >
                    <span className="w-5 shrink-0 text-right text-zinc-500">{index + 1}</span>
                    <span>{tracks[index] ?? "-"}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
      <p className="text-xs text-zinc-400">
        A track never comes twice. If you voted for a track and it gets picked later, vote random.
      </p>
    </Panel>
  );
}
