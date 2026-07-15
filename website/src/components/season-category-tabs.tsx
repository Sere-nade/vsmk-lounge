import Link from "next/link";
import {
  SEASON_CATEGORIES,
  SEASON_CATEGORY_CODES,
  SEASON_CATEGORY_LABELS,
  seasonCategoryQueryValue,
  type SeasonCategory,
} from "@/lib/season-categories";

export function SeasonCategoryTabs({
  basePath,
  currentCategory,
}: {
  basePath: string;
  currentCategory: SeasonCategory;
}) {
  return (
    <div className="mb-4 flex flex-wrap justify-center gap-1 border border-[#444] bg-[#151515] p-1">
      {SEASON_CATEGORIES.map((category) => (
        <Link
          key={category}
          href={`${basePath}?category=${seasonCategoryQueryValue(category)}`}
          className={`px-3 py-1.5 text-sm no-underline ${
            category === currentCategory
              ? "bg-[#53a5ed] !text-white"
              : "!text-white hover:!bg-[#09c]"
          }`}
        >
          {SEASON_CATEGORY_CODES[category]}
          <span className="ml-1 hidden text-xs text-zinc-200 sm:inline">
            {SEASON_CATEGORY_LABELS[category]}
          </span>
        </Link>
      ))}
    </div>
  );
}
