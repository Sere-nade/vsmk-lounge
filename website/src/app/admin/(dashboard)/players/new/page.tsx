import { PlayerForm } from "@/components/admin/player-form";
import { createPlayerAction } from "@/actions/player-actions";

export default function NewPlayerPage() {
  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Add Player</h1>
      <PlayerForm action={createPlayerAction} />
    </div>
  );
}
