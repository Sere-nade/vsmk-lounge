import savedSkins from "@/lib/mkpc-skins.json";

export const MKPC_URL = "https://mkpc.malahieude.net";

/** MKPC's name for the pictures of a character, which ends with its number: "cp-5bb3a1479-1053" */
const SKIN_KEY = /^cp-\w+-(\d+)$/;

export type MkpcSkin = { key: string; name: string; author: string };

/**
 * Skins found by name on MKPC when this list was made. "guessed" ones are the most played
 * among several characters with the same name, so an admin may want another one.
 */
const { found, guessed } = savedSkins as Record<"found" | "guessed", Record<string, string>>;

export type PlayerSkin = { key: string; guessed: boolean };

/** The skin chosen by an admin, or else the one from the saved list. */
export function skinOf(player: { name: string; mkpcSkin: string | null }): PlayerSkin | null {
  const name = player.name.toLowerCase();
  const key = player.mkpcSkin ?? found[name] ?? guessed[name];
  return key ? { key, guessed: !player.mkpcSkin && !(name in found) } : null;
}

export function isSkinKey(key: string): boolean {
  return SKIN_KEY.test(key);
}

export function skinNumber(key: string | undefined): number | null {
  const match = key?.match(SKIN_KEY);
  return match ? Number(match[1]) : null;
}

export function skinIconUrl(key: string): string {
  return `${MKPC_URL}/images/sprites/uploads/${key}-ld.png`;
}
