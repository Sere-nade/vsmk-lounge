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
    <div className="mb-4 flex flex-wrap justify-center gap-1 border border-[#444] bg-[#222] p-1">
      {seasons.map((s) => (
        <Link
          key={s.id}
          href={hrefForSeason(s)}
          className={`px-3 py-1.5 text-sm no-underline ${
            s.id === currentSeasonId
              ? "bg-[#53a5ed] !text-white"
              : "!text-white hover:!bg-[#09c]"
          }`}
        >
          {s.name}
        </Link>
      ))}
    </div>
  );
}
