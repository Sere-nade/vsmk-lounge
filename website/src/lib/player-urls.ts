export type PlayerUrlTarget = {
  id: string;
  name: string;
};

export function playerSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "player";
}

export function playerProfilePath(player: PlayerUrlTarget): string {
  return `/players/${encodeURIComponent(playerSlug(player.name))}`;
}

export function playerProfileHref(
  player: PlayerUrlTarget,
  seasonParam?: string,
  categoryParam?: string
): string {
  const path = playerProfilePath(player);
  const params = new URLSearchParams();
  if (categoryParam) params.set("category", categoryParam);
  if (seasonParam) params.set("season", seasonParam);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
