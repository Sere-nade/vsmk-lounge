import { SkinList } from "@/components/admin/skin-list";
import { skinOf } from "@/lib/mkpc-skins";
import { prisma } from "@/lib/prisma";

export default async function AdminSkinsPage() {
  const rows = await prisma.player.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, mkpcSkin: true },
  });
  const players = rows.map((player) => ({
    id: player.id,
    name: player.name,
    skin: skinOf(player),
  }));

  return (
    <div>
      <h1 className="text-2xl font-bold">Skins</h1>
      <p className="mb-4 mt-1 text-sm text-zinc-500">
        The Mario Kart PC character of each player. The Lineup page uses them to pick the CPUs.
      </p>
      <SkinList players={players} />
    </div>
  );
}
