"use client";

import dynamic from "next/dynamic";

/** Browser only: the page restores the event in progress from this browser's storage. */
export const LineupPickerLoader = dynamic(
  () => import("@/components/lineup-picker").then((module) => module.LineupPicker),
  { ssr: false, loading: () => <p className="text-zinc-400">Loading...</p> }
);
