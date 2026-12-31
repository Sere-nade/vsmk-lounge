"use client";

import { useState } from "react";
import { buttonClass, CopyButton } from "@/components/event/ui";
import type { MkpcSettings } from "@/lib/lineup";
import {
  encodePicks,
  helperBookmark,
  mkpcGameUrl,
  type MkpcGp,
  type MkpcPick,
  type MkpcTracks,
} from "@/lib/mkpc-picks";

/** Sends the CPUs of a GP to the helper that picks them in Mario Kart PC. */
export function MkpcPanel({
  label,
  played,
  picks,
  settings,
  tracks,
}: {
  label: string;
  played: MkpcGp;
  picks: MkpcPick[];
  settings: MkpcSettings | undefined;
  tracks: MkpcTracks;
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  const code = encodePicks(label, played, picks, settings, tracks);
  const missing = picks.filter((pick) => pick.skinId === null).map((pick) => pick.name);

  // React refuses javascript: links, so the address is set on the element itself
  const setBookmark = (link: HTMLAnchorElement | null) => {
    link?.setAttribute("href", helperBookmark(window.location.origin));
  };

  return (
    <div className="space-y-2 border-t border-[#454d55] pt-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-11 rounded bg-[#1b6ec2] px-4 font-semibold text-white hover:bg-[#2b80d6]"
          // Same tab every time: a new order reaches the game without reloading it
          onClick={() => window.open(mkpcGameUrl(code), "vsmk-mkpc")}
        >
          Open in MKPC
        </button>
        <CopyButton label="Copy picks for MKPC" text={() => code} />
        <button
          type="button"
          className={buttonClass}
          aria-expanded={helpOpen}
          onClick={() => setHelpOpen(!helpOpen)}
        >
          How it works
        </button>
      </div>
      {!tracks.vote && !tracks.names.some(Boolean) && (
        <p className="text-amber-400">
          No tracks yet. Pick them first, so MKPC can show you which one to choose.
        </p>
      )}
      {settings && (
        <p className="text-zinc-300">
          {settings.difficulty} CPUs. Your stats: {settings.stats.join(" ")}.
          {played.humans.length > 1 && " Online, set both yourself."}
        </p>
      )}
      {played.teams && (
        <p className="text-zinc-300">
          In MKPC, each team has its color and its tag in front of the names. Items can
          still hit teammates, but the CPUs try to avoid it.
        </p>
      )}
      {missing.length > 0 && (
        <p className="text-amber-400">
          No skin saved for {missing.join(", ")}. MKPC will show{" "}
          {missing.length === 1
            ? "a regular character with this name."
            : "regular characters with these names."}
        </p>
      )}
      {helpOpen && (
        <div className="space-y-2 text-zinc-300">
          <p>
            Only once: drag this to your bookmarks bar.{" "}
            <a
              ref={setBookmark}
              draggable
              onClick={(e) => e.preventDefault()}
              className="inline-block cursor-grab rounded border border-dashed border-[#58a6ff] px-2 py-1 font-semibold text-[#58a6ff]"
            >
              VSMK CPUs
            </a>
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Click &quot;Open in MKPC&quot; and go to VS, then 1 player.</li>
            <li>Set the class, then click the bookmark.</li>
            <li>
              Click &quot;Pick the CPUs&quot;. The first time, choose any character for yourself:
              it&apos;s remembered for the next times. The CPUs follow, and the difficulty and your
              stats are set for the tier. Alone, each CPU is as fast as its rank.
            </li>
            <li>
              {tracks.vote
                ? "Before each race, click the track you vote for. The CPUs vote too, then one of the votes is drawn and the race starts."
                : "Before each race, the track to pick and its cup get a green frame."}
            </li>
            {played.humans.length > 1 ? (
              <>
                <li>
                  After the 4th race, click &quot;Send points&quot; in the VSMK box: they arrive in
                  &quot;Points and table&quot;.
                </li>
                <li>
                  For the next GP, roll its order here and click &quot;Open in MKPC&quot; again.
                </li>
              </>
            ) : (
              <>
                <li>
                  Play the 12 races in a row with &quot;Next race&quot;. MKPC adds up everyone&apos;s
                  points, and the teams&apos; points too.
                </li>
                <li>
                  After the 12th race, click &quot;Send points&quot; in the VSMK box: the 3 GPs
                  arrive in &quot;Points and table&quot;. You can also send them after races 4 and 8.
                </li>
                <li>
                  If you have to leave in the middle, choose &quot;From race 5&quot; or &quot;From
                  race 9&quot; here to go on.
                </li>
              </>
            )}
          </ol>
          <p>
            On a custom track page, use &quot;Copy picks for MKPC&quot; here and &quot;Paste
            picks&quot; there. The bookmark works in a browser on a computer.
          </p>
        </div>
      )}
    </div>
  );
}
