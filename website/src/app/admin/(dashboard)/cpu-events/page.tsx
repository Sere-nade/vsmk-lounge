import Link from "next/link";
import { notFound } from "next/navigation";
import { format as formatDate } from "date-fns";
import { CpuEventInterval } from "@/components/admin/cpu-event-interval";
import { CpuEventSwitch } from "@/components/admin/cpu-event-switch";
import { RealPeopleForm } from "@/components/admin/real-people-form";
import { CPU_EVENT_INTERVALS, getCpuEventSettings } from "@/lib/cpu-events";
import { isCurrentAdminOwner } from "@/lib/current-admin";
import { prisma } from "@/lib/prisma";

export default async function CpuEventsPage() {
  if (!(await isCurrentAdminOwner())) notFound();

  const loadedAt = new Date().getTime();
  const [settings, players, eventCount, lastEvent] = await Promise.all([
    getCpuEventSettings(),
    prisma.player.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, isHuman: true, discordId: true, createdAt: true },
    }),
    prisma.mogi.count({ where: { isAutomatic: true } }),
    prisma.mogi.findFirst({
      where: { isAutomatic: true },
      orderBy: { playedAt: "desc" },
      select: { id: true, playedAt: true },
    }),
  ]);
  const checkedAt = settings.peopleCheckedAt;
  const isNew = (player: { createdAt: Date }) => checkedAt !== null && player.createdAt > checkedAt;

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">CPU events</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Publishes random events in the active RR season, with 12 CPUs of the same tier. Their MMR
          changes like in any other event.
        </p>
      </div>
      <section className="space-y-3">
        <CpuEventSwitch enabled={settings.enabled} />
        <CpuEventInterval minutes={settings.intervalMinutes} choices={CPU_EVENT_INTERVALS} />
        <p className="text-sm text-zinc-500">
          {eventCount} published so far.{" "}
          {lastEvent && (
            <Link href={`/mogis/${lastEvent.id}`} className="text-sky-600 hover:underline dark:text-sky-400">
              Last one: {formatDate(lastEvent.playedAt, "MMM d, yyyy, h:mm a")}
            </Link>
          )}
        </p>
        {settings.enabled && settings.lastError && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
            The last try failed: {settings.lastError}
          </p>
        )}
      </section>
      <RealPeopleForm
        loadedAt={loadedAt}
        checked={checkedAt !== null}
        players={players.map((player) => ({
          id: player.id,
          name: player.name,
          isHuman: player.isHuman,
          hasDiscord: player.discordId !== null,
          isNew: isNew(player),
        }))}
      />
    </div>
  );
}
