import { DEFAULT_RANK_TIERS, normalizeRankTiers, type RankTier } from "@/lib/ranks";

export type MmrHistoryPoint = { date: string; mmr: number };

const WIDTH = 1200;
const HEIGHT = 260;
const PADDING = {
  bottom: 34,
  left: 58,
  right: 18,
  top: 10,
};

function formatDateLabel(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
  }).format(new Date(value));
}

function formatMmrTick(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

/** Evenly spaced points, always with the first and the last one, far enough apart to read. */
function tickIndexes(length: number, maxSteps: number): number[] {
  const lastIndex = length - 1;
  const step = Math.max(1, Math.ceil(lastIndex / maxSteps));
  const indexes: number[] = [];
  for (let index = 0; index <= lastIndex - step; index += step) indexes.push(index);
  return [...indexes, lastIndex];
}

export function MmrHistoryChart({
  data,
  rankTiers = DEFAULT_RANK_TIERS,
}: {
  data: MmrHistoryPoint[];
  rankTiers?: RankTier[];
}) {
  if (data.length < 2) {
    return (
      <p className="text-sm text-zinc-500">Not enough mogi history yet to chart MMR.</p>
    );
  }

  const chartWidth = WIDTH - PADDING.left - PADDING.right;
  const chartHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const values = data.map((d) => d.mmr);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const padding = Math.max(100, Math.round((maxValue - minValue) * 0.06));
  const domainMin = minValue - padding;
  const domainMax = maxValue + padding;
  const domainRange = Math.max(1, domainMax - domainMin);

  const xForIndex = (index: number) =>
    PADDING.left + (index / Math.max(1, data.length - 1)) * chartWidth;
  const yForMmr = (mmr: number) =>
    PADDING.top + ((domainMax - mmr) / domainRange) * chartHeight;

  const seasonRankTiers = normalizeRankTiers(rankTiers);
  const bands = seasonRankTiers
    .map((tier, index) => ({
      ...tier,
      bottom: tier.minMmr,
      top: index + 1 < seasonRankTiers.length ? seasonRankTiers[index + 1].minMmr : domainMax,
    }))
    .filter((band) => band.top > domainMin && band.bottom < domainMax);

  const points = data.map((point, index) => ({
    ...point,
    x: xForIndex(index),
    y: yForMmr(point.mmr),
  }));
  const linePoints = points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ");
  const yTicks = [0, 1 / 3, 2 / 3, 1].map((ratio) => domainMin + ratio * domainRange);
  const xTickIndexes = tickIndexes(data.length, 8);

  return (
    <div className="h-64 w-full overflow-x-auto overflow-y-hidden">
      <svg
        aria-label="MMR trend chart"
        className="h-full w-full min-w-[900px]"
        preserveAspectRatio="none"
        role="img"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      >
        <rect
          x={PADDING.left}
          y={PADDING.top}
          width={chartWidth}
          height={chartHeight}
          fill="rgba(22,22,22,0.55)"
        />

        {bands.map((band) => {
          const y1 = yForMmr(Math.min(band.top, domainMax));
          const y2 = yForMmr(Math.max(band.bottom, domainMin));
          return (
            <rect
              key={band.name}
              x={PADDING.left}
              y={Math.min(y1, y2)}
              width={chartWidth}
              height={Math.abs(y2 - y1)}
              fill={band.color}
              opacity={0.22}
            />
          );
        })}

        {yTicks.map((tick) => {
          const y = yForMmr(tick);
          return (
            <g key={tick}>
              <line
                x1={PADDING.left}
                x2={WIDTH - PADDING.right}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.12)"
                strokeDasharray="3 3"
              />
              <text
                x={PADDING.left - 8}
                y={y + 4}
                fill="#d8d8d8"
                fontSize="12"
                textAnchor="end"
              >
                {formatMmrTick(tick)}
              </text>
            </g>
          );
        })}

        {xTickIndexes.map((index) => {
          const point = points[index];
          if (!point) return null;

          return (
            <g key={`${point.date}-${index}`}>
              <line
                x1={point.x}
                x2={point.x}
                y1={PADDING.top}
                y2={PADDING.top + chartHeight}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="3 3"
              />
              <text
                x={point.x}
                y={HEIGHT - 10}
                fill="#f4f4f5"
                fontSize="12"
                textAnchor={index === 0 ? "start" : index === data.length - 1 ? "end" : "middle"}
              >
                {formatDateLabel(point.date)}
              </text>
            </g>
          );
        })}

        <line
          x1={PADDING.left}
          x2={WIDTH - PADDING.right}
          y1={PADDING.top + chartHeight}
          y2={PADDING.top + chartHeight}
          stroke="rgba(255,255,255,0.35)"
        />
        <line
          x1={PADDING.left}
          x2={PADDING.left}
          y1={PADDING.top}
          y2={PADDING.top + chartHeight}
          stroke="rgba(255,255,255,0.35)"
        />

        <polyline fill="none" points={linePoints} stroke="#d8d8d8" strokeWidth="1.5" />

        {points.map((point, index) => (
          <circle
            key={`${point.date}-${point.mmr}-${index}`}
            cx={point.x}
            cy={point.y}
            r="3"
            fill="#09c"
            stroke="#09c"
          >
            <title>{`${formatDateLabel(point.date)} - ${point.mmr} MMR`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
