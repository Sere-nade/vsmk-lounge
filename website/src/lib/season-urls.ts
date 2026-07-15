export type SeasonUrlTarget = {
  id: string;
  name: string;
};

export function seasonSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "season";
}

export function seasonQueryValue(season: SeasonUrlTarget): string {
  return seasonSlug(season.name);
}

export function resolveSeasonParam<TSeason extends SeasonUrlTarget>(
  seasons: TSeason[],
  seasonParam?: string
): TSeason | undefined {
  if (!seasonParam) return undefined;

  let decodedParam = seasonParam;
  try {
    decodedParam = decodeURIComponent(seasonParam);
  } catch {
    decodedParam = seasonParam;
  }

  return (
    seasons.find((season) => season.id === decodedParam) ??
    seasons.find((season) => season.name === decodedParam) ??
    seasons.find((season) => seasonSlug(season.name) === seasonSlug(decodedParam))
  );
}
