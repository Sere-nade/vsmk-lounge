import Link from "next/link";
import { seasonQueryValue } from "@/lib/season-urls";

export function SeasonSelector({
  seasons,
  currentSeasonId,
  basePath,
  extraQuery,
}: {
  seasons: { id: string; name: string }[];
  currentSeasonId: string;
  basePath: string;
  extraQuery?: Record<string, string | undefined>;
}) {
  function hrefForSeason(season: { id: string; name: string }) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(extraQuery ?? {})) {
      if (value) params.set(key, value);
    }
    params.set("season", seasonQueryValue(season));
    return `${basePath}?${params.toString()}`;
  }

  return (
    <div className="lounge-selector">
      <div className="lounge-selector-label">Seasons</div>
      <div className="lounge-selector-links">
        {seasons.map((s) => (
          <Link
            key={s.id}
            href={hrefForSeason(s)}
            className={`lounge-selector-link ${
              s.id === currentSeasonId ? "lounge-selector-link-active" : ""
            }`}
          >
            {s.name}
          </Link>
        ))}
      </div>
    </div>
  );
}
