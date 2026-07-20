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
    <div className="lounge-selector">
      <div className="lounge-selector-label">Ladders</div>
      <div className="lounge-selector-links">
        {SEASON_CATEGORIES.map((category) => (
          <Link
            key={category}
            href={`${basePath}?category=${seasonCategoryQueryValue(category)}`}
            className={`lounge-selector-link ${
              category === currentCategory ? "lounge-selector-link-active" : ""
            }`}
          >
            <strong>{SEASON_CATEGORY_CODES[category]}</strong>
            <span className="ml-1 hidden text-sm sm:inline">
              {SEASON_CATEGORY_LABELS[category]}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
