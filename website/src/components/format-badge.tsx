import { MOGI_FORMAT_LABELS } from "@/lib/mogi-format";
import type { MogiFormat } from "@/generated/prisma/enums";

export function FormatBadge({ format }: { format: MogiFormat }) {
  return (
    <span className="inline-flex items-center rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
      {MOGI_FORMAT_LABELS[format]}
    </span>
  );
}
