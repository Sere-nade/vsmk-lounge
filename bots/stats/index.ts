import "dotenv/config";
import { createRequire } from "node:module";
import {
  AttachmentBuilder,
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from "discord.js";
import sharp from "sharp";

type TextToSvgAnchor =
  | "left baseline"
  | "center baseline"
  | "right baseline"
  | "left top"
  | "center top"
  | "right top"
  | "left middle"
  | "center middle"
  | "right middle"
  | "left bottom"
  | "center bottom"
  | "right bottom";

type TextToSvgRenderer = {
  getPath: (
    text: string,
    options: {
      x: number;
      y: number;
      fontSize: number;
      anchor: TextToSvgAnchor;
      attributes: Record<string, string | number>;
    }
  ) => string;
};

const require = createRequire(import.meta.url);
const TextToSVG = require("text-to-svg") as {
  loadSync: () => TextToSvgRenderer;
};
const textToSVG = TextToSVG.loadSync();

type LadderCategory = "RR" | "CT" | "TT";

type RankTier = {
  name: string;
  minMmr: number;
  color: string;
};

type StatsApiResponse = {
  category: "RR" | "RT" | "CT" | "TT";
  season: {
    id: string;
    name: string;
    startingMmr: number;
  };
  player: {
    id: string;
    name: string;
    countryCode: string | null;
    url: string | null;
  };
  placement: {
    isPlaced: boolean;
    rank: number | null;
    total: number;
    percentile: number | null;
    baseMmr: number | null;
    mmr: number | null;
    peakMmr: number | null;
    lowestMmr: number | null;
    division: {
      name: string;
      color: string;
      iconUrl: string | null;
    } | null;
  };
  stats: {
    wins: number;
    losses: number;
    winPercentage: number;
    last10Wins: number;
    last10Losses: number;
    last10MmrChange: number;
    last10MmrChangeText: string;
    averageScore: number | null;
    averageScoreLast10: number | null;
    partnerAverageScore: number | null;
    partnerAverageScoreLast10: number | null;
    topScore: number | null;
    topScoreMogi: {
      id: string;
      score: number;
      playedAt: string;
      url: string | null;
    } | null;
    totalMogis: number;
  };
  chart: {
    points: { date: string; mmr: number }[];
    rankTiers: RankTier[];
  };
  latestMogis: {
    id: string;
    playedAt: string;
    raceCount: number;
    rank: number | null;
    score: number;
    mmrChange: number;
    mmrAfter: number;
  }[];
  links: {
    profile: string | null;
    profileWithSeason: string | null;
  };
};

type PlayerSearchResponse = {
  players: { id: string; name: string }[];
};

function normalizeLadder(value: string | null | undefined): LadderCategory {
  const normalized = value?.trim().toUpperCase();
  if (normalized === "CT") return "CT";
  if (normalized === "TT") return "TT";
  return "RR";
}

function apiCategory(category: LadderCategory): string {
  return category === "RR" ? "rr" : category.toLowerCase();
}

function displayCategory(category: LadderCategory | StatsApiResponse["category"]): LadderCategory {
  return category === "RT" ? "RR" : category;
}

const DISCORD_BOT_TOKEN = requiredEnv("DISCORD_BOT_TOKEN");
const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID?.trim();
const LOUNGE_API_BASE_URL = trimTrailingSlash(
  process.env.LOUNGE_API_BASE_URL || "http://localhost:3000"
);
const PUBLIC_SITE_URL = trimTrailingSlash(process.env.PUBLIC_SITE_URL || LOUNGE_API_BASE_URL);

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function fmtNumber(value: number | null | undefined): string {
  return value == null ? "TBD" : String(Math.round(value));
}

function fmtDecimal(value: number | null | undefined): string {
  return value == null ? "-" : value.toFixed(1);
}

function fmtSigned(value: number): string {
  const rounded = Math.round(value);
  return `${rounded >= 0 ? "+" : ""}${rounded}`;
}

function safeEmbedUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).toString();
  } catch {
    return null;
  }
}

function markdownLink(label: string, url: string | null | undefined): string {
  const safeUrl = safeEmbedUrl(url);
  return safeUrl ? `[${label}](${safeUrl})` : label;
}

function colorToNumber(color: string | undefined): number {
  const normalized = color?.trim().replace(/^#/, "");
  if (!normalized || !/^[0-9a-f]{6}$/i.test(normalized)) return 0x2f3136;
  return Number.parseInt(normalized, 16);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function renderTextPath(
  text: string,
  x: number,
  y: number,
  options: {
    fontSize: number;
    fill: string;
    anchor?: TextToSvgAnchor;
    fontWeight?: number;
    transform?: string;
  }
): string {
  const path = textToSVG.getPath(text, {
    x,
    y,
    fontSize: options.fontSize,
    anchor: options.anchor ?? "left baseline",
    attributes: {
      fill: options.fill,
      "font-weight": options.fontWeight ?? 400,
    },
  });

  return options.transform ? `<g transform="${options.transform}">${path}</g>` : path;
}

function chartDomain(points: { mmr: number }[]): { min: number; max: number } {
  const values = points.map((point) => point.mmr);
  if (values.length === 0) return { min: 0, max: 1200 };
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const padding = Math.max(100, Math.round((maxValue - minValue) * 0.08));
  return {
    min: minValue - padding,
    max: maxValue + padding,
  };
}

type ChartLayout = {
  width: number;
  height: number;
  padding: { top: number; right: number; bottom: number; left: number };
  tickFontSize: number;
  dateFontSize: number;
  axisFontSize: number;
};

const DEFAULT_CHART_LAYOUT: ChartLayout = {
  width: 940,
  height: 360,
  padding: { top: 28, right: 34, bottom: 46, left: 74 },
  tickFontSize: 15,
  dateFontSize: 14,
  axisFontSize: 16,
};

const LAST10_CHART_LAYOUT: ChartLayout = {
  width: 720,
  height: 520,
  padding: { top: 34, right: 34, bottom: 62, left: 92 },
  tickFontSize: 18,
  dateFontSize: 17,
  axisFontSize: 19,
};

function chartSvg(
  data: StatsApiResponse,
  layout: ChartLayout = DEFAULT_CHART_LAYOUT
): string {
  const { width, height, padding, tickFontSize, dateFontSize, axisFontSize } = layout;
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const points = data.chart.points;
  const domain = chartDomain(points);
  const range = Math.max(1, domain.max - domain.min);

  const xForIndex = (index: number) =>
    padding.left + (index / Math.max(1, points.length - 1)) * chartWidth;
  const yForMmr = (mmr: number) => padding.top + ((domain.max - mmr) / range) * chartHeight;

  const bandRects = data.chart.rankTiers
    .map((tier, index, tiers) => {
      const top = index + 1 < tiers.length ? tiers[index + 1].minMmr : domain.max;
      const bottom = tier.minMmr;
      if (top <= domain.min || bottom >= domain.max) return "";
      const y1 = yForMmr(Math.min(top, domain.max));
      const y2 = yForMmr(Math.max(bottom, domain.min));
      return `<rect x="${padding.left}" y="${Math.min(y1, y2).toFixed(2)}" width="${chartWidth}" height="${Math.abs(y2 - y1).toFixed(2)}" fill="${escapeXml(tier.color)}" opacity="0.13"/>`;
    })
    .join("");

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => domain.min + ratio * range);
  const yGrid = yTicks
    .map((tick) => {
      const y = yForMmr(tick);
      return `
        <line x1="${padding.left}" x2="${width - padding.right}" y1="${y.toFixed(2)}" y2="${y.toFixed(2)}" stroke="#ffffff" stroke-opacity="0.09"/>
        ${renderTextPath(String(Math.round(tick)), padding.left - 14, y, {
          fontSize: tickFontSize,
          fill: "#aeb4bf",
          anchor: "right middle",
        })}
      `;
    })
    .join("");

  const maxXTicks = 6;
  const xGrid =
    points.length > 1
      ? Array.from({ length: Math.min(maxXTicks, points.length) }, (_, tick) => {
          const index =
            points.length <= maxXTicks
              ? tick
              : Math.round((tick / (maxXTicks - 1)) * (points.length - 1));
          const point = points[index];
          const x = xForIndex(index);
          const label = new Intl.DateTimeFormat("en-US", {
            day: "numeric",
            month: "short",
          }).format(new Date(point.date));
          return `
            <line x1="${x.toFixed(2)}" x2="${x.toFixed(2)}" y1="${padding.top}" y2="${padding.top + chartHeight}" stroke="#ffffff" stroke-opacity="0.06"/>
            ${renderTextPath(label, x, height - 18, {
              fontSize: dateFontSize,
              fill: "#aeb4bf",
              anchor: "center middle",
            })}
          `;
        }).join("")
      : "";

  const linePoints =
    points.length > 1
      ? points.map((point, index) => ({
          x: xForIndex(index),
          y: yForMmr(point.mmr),
        }))
      : [];
  const polyline = linePoints
    .map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`)
    .join(" ");
  const area =
    linePoints.length > 1
      ? [
          `${linePoints[0].x.toFixed(2)},${(padding.top + chartHeight).toFixed(2)}`,
          ...linePoints.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`),
          `${linePoints[linePoints.length - 1].x.toFixed(2)},${(padding.top + chartHeight).toFixed(2)}`,
        ].join(" ")
      : "";

  const endpoint =
    linePoints.length > 1
      ? `<circle cx="${linePoints[linePoints.length - 1].x.toFixed(2)}" cy="${linePoints[linePoints.length - 1].y.toFixed(2)}" r="6" fill="#f4f7fb" stroke="#35c7ff" stroke-width="4"/>`
      : "";

  const noData =
    points.length < 2
      ? renderTextPath("Not enough MMR history yet", width / 2, height / 2, {
          fontSize: 28,
          fill: "#d6d6d6",
          anchor: "center middle",
          fontWeight: 700,
        })
      : "";

  return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lineGradient" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stop-color="#8fd3ff"/>
          <stop offset="55%" stop-color="#4dc9ff"/>
          <stop offset="100%" stop-color="#f4f7fb"/>
        </linearGradient>
        <linearGradient id="areaGradient" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="#35c7ff" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#35c7ff" stop-opacity="0"/>
        </linearGradient>
        <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur"/>
          <feMerge>
            <feMergeNode in="blur"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>
      <rect width="${width}" height="${height}" rx="18" fill="#111214"/>
      <rect x="${padding.left}" y="${padding.top}" width="${chartWidth}" height="${chartHeight}" rx="10" fill="#1b1d22"/>
      ${bandRects}
      ${yGrid}
      ${xGrid}
      <line x1="${padding.left}" x2="${width - padding.right}" y1="${padding.top + chartHeight}" y2="${padding.top + chartHeight}" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>
      <line x1="${padding.left}" x2="${padding.left}" y1="${padding.top}" y2="${padding.top + chartHeight}" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>
      ${renderTextPath("MMR", 14, padding.top + chartHeight / 2, {
        fontSize: axisFontSize,
        fill: "#d7dce3",
        anchor: "center middle",
        fontWeight: 700,
        transform: `rotate(-90 14 ${padding.top + chartHeight / 2})`,
      })}
      ${area ? `<polygon points="${area}" fill="url(#areaGradient)"/>` : ""}
      ${polyline ? `<polyline points="${polyline}" fill="none" stroke="url(#lineGradient)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" filter="url(#softGlow)"/>` : ""}
      ${endpoint}
      ${noData}
    </svg>
  `;
}

async function renderChartPng(
  data: StatsApiResponse,
  layout: ChartLayout = DEFAULT_CHART_LAYOUT
): Promise<Buffer> {
  return sharp(Buffer.from(chartSvg(data, layout))).png().toBuffer();
}

function buildStatsEmbed(data: StatsApiResponse): EmbedBuilder {
  const division = data.placement.division;
  const playerUrl = safeEmbedUrl(data.player.url ?? data.links.profileWithSeason);
  const rankText =
    data.placement.rank == null ? "TBD" : `${data.placement.rank}/${data.placement.total}`;
  const mmrText = data.placement.mmr == null ? "TBD" : fmtNumber(data.placement.mmr);
  const peakText = data.placement.peakMmr == null ? "TBD" : fmtNumber(data.placement.peakMmr);
  const baseMmrText =
    data.placement.baseMmr == null ? "TBD" : fmtNumber(data.placement.baseMmr);
  const topScoreText =
    data.stats.topScoreMogi != null
      ? markdownLink(String(data.stats.topScoreMogi.score), data.stats.topScoreMogi.url)
      : data.stats.topScore == null
        ? "-"
        : String(data.stats.topScore);

  const embed = new EmbedBuilder()
    .setTitle(`${data.season.name} Stats`)
    .setColor(colorToNumber(division?.color))
    .setDescription(playerUrl ? `[${data.player.name}](${playerUrl})` : data.player.name)
    .addFields(
      { name: "Rank", value: rankText, inline: true },
      { name: "MMR", value: mmrText, inline: true },
      { name: "Peak MMR", value: peakText, inline: true },
      { name: "Win Rate", value: data.stats.winPercentage.toFixed(1), inline: true },
      { name: "W-L (Last 10)", value: `${data.stats.last10Wins}-${data.stats.last10Losses}`, inline: true },
      { name: "+/- (Last 10)", value: fmtSigned(data.stats.last10MmrChange), inline: true },
      { name: "Avg. Score", value: fmtDecimal(data.stats.averageScore), inline: true },
      { name: "Top Score", value: topScoreText, inline: true },
      { name: "Partner Avg.", value: fmtDecimal(data.stats.partnerAverageScore), inline: true },
      { name: "Events Played", value: String(data.stats.totalMogis), inline: true },
      { name: "Base MMR", value: baseMmrText, inline: true },
      { name: "Division", value: division?.name ?? "TBD", inline: true }
    )
    .setImage("attachment://mmr-chart.png")
    .setFooter({ text: `${displayCategory(data.category)} stats • VSMK` });

  const thumbnail = safeEmbedUrl(division?.iconUrl);
  if (thumbnail) embed.setThumbnail(thumbnail);
  return embed;
}

function last10ChartData(data: StatsApiResponse): StatsApiResponse {
  const chronologicalMogis = [...data.latestMogis.slice(0, 10)].reverse();
  const firstMogi = chronologicalMogis[0];
  const points = firstMogi
    ? [
        {
          date: firstMogi.playedAt,
          mmr: firstMogi.mmrAfter - firstMogi.mmrChange,
        },
        ...chronologicalMogis.map((mogi) => ({
          date: mogi.playedAt,
          mmr: mogi.mmrAfter,
        })),
      ]
    : [];

  return {
    ...data,
    chart: {
      ...data.chart,
      points,
    },
  };
}

function buildLast10Embed(data: StatsApiResponse): EmbedBuilder {
  const division = data.placement.division;
  const playerUrl = safeEmbedUrl(data.player.url ?? data.links.profileWithSeason);
  const recentMogis = data.latestMogis.slice(0, 10);
  const chronologicalMogis = [...recentMogis].reverse();
  const startingMmr = chronologicalMogis[0]
    ? chronologicalMogis[0].mmrAfter - chronologicalMogis[0].mmrChange
    : null;
  const last10PeakMmr =
    startingMmr == null
      ? null
      : Math.max(startingMmr, ...recentMogis.map((mogi) => mogi.mmrAfter));
  const countedResults = data.stats.last10Wins + data.stats.last10Losses;
  const winPercentage =
    countedResults > 0 ? (data.stats.last10Wins / countedResults) * 100 : 0;
  const topScoreMogi =
    recentMogis.length > 0
      ? recentMogis.reduce((best, current) =>
          current.score > best.score ? current : best
        )
      : null;
  const topScoreText = topScoreMogi
    ? markdownLink(
        String(topScoreMogi.score),
        `${PUBLIC_SITE_URL}/mogis/${encodeURIComponent(topScoreMogi.id)}`
      )
    : "-";
  const rankText =
    data.placement.rank == null ? "TBD" : `${data.placement.rank}/${data.placement.total}`;

  const embed = new EmbedBuilder()
    .setTitle(`${data.season.name} Last 10`)
    .setColor(colorToNumber(division?.color))
    .setDescription(playerUrl ? `[${data.player.name}](${playerUrl})` : data.player.name)
    .addFields(
      { name: "Rank", value: rankText, inline: true },
      { name: "MMR", value: fmtNumber(data.placement.mmr), inline: true },
      { name: "Peak MMR", value: fmtNumber(last10PeakMmr), inline: true },
      { name: "Win Rate", value: winPercentage.toFixed(1), inline: true },
      {
        name: "W-L",
        value: `${data.stats.last10Wins}-${data.stats.last10Losses}`,
        inline: true,
      },
      { name: "+/-", value: fmtSigned(data.stats.last10MmrChange), inline: true },
      { name: "Avg. Score", value: fmtDecimal(data.stats.averageScoreLast10), inline: true },
      { name: "Top Score", value: topScoreText, inline: true },
      {
        name: "Partner Avg.",
        value: fmtDecimal(data.stats.partnerAverageScoreLast10),
        inline: true,
      },
      { name: "Division", value: division?.name ?? "TBD", inline: true }
    )
    .setImage("attachment://last10-mmr-chart.png")
    .setFooter({ text: `${displayCategory(data.category)} last 10 - VSMK` });

  const thumbnail = safeEmbedUrl(division?.iconUrl);
  if (thumbnail) embed.setThumbnail(thumbnail);
  return embed;
}

function buildMmrEmbed(data: StatsApiResponse): EmbedBuilder {
  const division = data.placement.division;
  const playerUrl = safeEmbedUrl(data.player.url ?? data.links.profileWithSeason);
  const mmrText = data.placement.mmr == null ? "TBD" : fmtNumber(data.placement.mmr);
  const rankText =
    data.placement.rank == null ? "TBD" : `${data.placement.rank}/${data.placement.total}`;
  const divisionText = division?.name ?? "TBD";

  const embed = new EmbedBuilder()
    .setTitle(`${data.player.name} - ${displayCategory(data.category)} MMR`)
    .setColor(colorToNumber(division?.color))
    .addFields(
      { name: "MMR", value: mmrText, inline: true },
      { name: "Rank", value: rankText, inline: true },
      { name: "Division", value: divisionText, inline: true }
    )
    .setFooter({ text: `${data.season.name} - VSMK` });

  if (playerUrl) embed.setDescription(`[View player page](${playerUrl})`);
  const thumbnail = safeEmbedUrl(division?.iconUrl);
  if (thumbnail) embed.setThumbnail(thumbnail);
  return embed;
}

async function fetchPlayerStats(playerName: string, category: LadderCategory): Promise<StatsApiResponse> {
  const url = new URL(`${LOUNGE_API_BASE_URL}/api/stats/player`);
  url.searchParams.set("player", playerName);
  url.searchParams.set("category", apiCategory(category));

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    let message = `Stats API returned ${response.status}.`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep default message.
    }
    throw new Error(message);
  }

  return (await response.json()) as StatsApiResponse;
}

async function fetchPlayerSuggestions(
  query: string,
  category: LadderCategory
): Promise<PlayerSearchResponse["players"]> {
  const url = new URL(`${LOUNGE_API_BASE_URL}/api/stats/players`);
  url.searchParams.set("q", query);
  url.searchParams.set("category", apiCategory(category));

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) return [];
  const body = (await response.json()) as PlayerSearchResponse;
  return body.players.slice(0, 25);
}

async function handleAutocomplete(interaction: AutocompleteInteraction) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== "player") {
    await interaction.respond([]);
    return;
  }

  const category = normalizeLadder(interaction.options.getString("ladder"));

  try {
    const players = await fetchPlayerSuggestions(String(focused.value), category);
    await interaction.respond(
      players.map((player) => ({
        name: player.name,
        value: player.name,
      }))
    );
  } catch {
    await interaction.respond([]);
  }
}

async function handleStatsCommand(interaction: ChatInputCommandInteraction) {
  const playerName = interaction.options.getString("player", true);
  const category = normalizeLadder(interaction.options.getString("ladder"));

  await interaction.deferReply();

  try {
    const stats = await fetchPlayerStats(playerName, category);
    const chartPng = await renderChartPng(stats);
    const attachment = new AttachmentBuilder(chartPng, { name: "mmr-chart.png" });
    const embed = buildStatsEmbed(stats);
    await interaction.editReply({ embeds: [embed], files: [attachment] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not fetch player stats.";
    await interaction.editReply(`Could not load stats for **${playerName}** in **${category}**: ${message}`);
  }
}

async function handleMmrCommand(interaction: ChatInputCommandInteraction) {
  const playerName = interaction.options.getString("player", true);
  const category = normalizeLadder(interaction.options.getString("ladder"));

  await interaction.deferReply();

  try {
    const stats = await fetchPlayerStats(playerName, category);
    await interaction.editReply({ embeds: [buildMmrEmbed(stats)] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not fetch player MMR.";
    await interaction.editReply(
      `Could not load MMR for **${playerName}** in **${category}**: ${message}`
    );
  }
}

async function handleLast10Command(interaction: ChatInputCommandInteraction) {
  const playerName = interaction.options.getString("player", true);
  const category = normalizeLadder(interaction.options.getString("ladder"));

  await interaction.deferReply();

  try {
    const stats = await fetchPlayerStats(playerName, category);
    const chartPng = await renderChartPng(last10ChartData(stats), LAST10_CHART_LAYOUT);
    const attachment = new AttachmentBuilder(chartPng, {
      name: "last10-mmr-chart.png",
    });
    await interaction.editReply({
      embeds: [buildLast10Embed(stats)],
      files: [attachment],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not fetch last 10 stats.";
    await interaction.editReply(
      `Could not load the last 10 stats for **${playerName}** in **${category}**: ${message}`
    );
  }
}

async function registerCommands() {
  if (!client.application) throw new Error("Discord application is not ready yet.");

  const statsCommand = new SlashCommandBuilder()
    .setName("stats")
    .setDescription("Show a VSMK player stats card.")
    .addStringOption((option) =>
      option
        .setName("player")
        .setDescription("Leaderboard name")
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption((option) =>
      option
        .setName("ladder")
        .setDescription("Leaderboard category")
        .setRequired(false)
        .addChoices(
          { name: "RR - VSMK", value: "RR" },
          { name: "CT - Custom Tracks", value: "CT" },
          { name: "TT - Time Trial", value: "TT" }
        )
    );
  const mmrCommand = new SlashCommandBuilder()
    .setName("mmr")
    .setDescription("Show a player's MMR for a VSMK ladder.")
    .addStringOption((option) =>
      option
        .setName("player")
        .setDescription("Leaderboard name")
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption((option) =>
      option
        .setName("ladder")
        .setDescription("Leaderboard category")
        .setRequired(false)
        .addChoices(
          { name: "RR - VSMK", value: "RR" },
          { name: "CT - Custom Tracks", value: "CT" },
          { name: "TT - Time Trial", value: "TT" }
        )
    );
  const last10Command = new SlashCommandBuilder()
    .setName("last10")
    .setDescription("Show a player's stats from their latest 10 Lounge events.")
    .addStringOption((option) =>
      option
        .setName("player")
        .setDescription("Leaderboard name")
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption((option) =>
      option
        .setName("ladder")
        .setDescription("Leaderboard category")
        .setRequired(false)
        .addChoices(
          { name: "RR - VSMK", value: "RR" },
          { name: "CT - Custom Tracks", value: "CT" },
          { name: "TT - Time Trial", value: "TT" }
        )
    );

  const rest = new REST({ version: "10" }).setToken(DISCORD_BOT_TOKEN);
  const route = DISCORD_GUILD_ID
    ? Routes.applicationGuildCommands(client.application.id, DISCORD_GUILD_ID)
    : Routes.applicationCommands(client.application.id);
  await rest.put(route, {
    body: [statsCommand.toJSON(), mmrCommand.toJSON(), last10Command.toJSON()],
  });
  console.log(
    DISCORD_GUILD_ID
      ? `Registered /stats, /mmr, and /last10 in guild ${DISCORD_GUILD_ID}.`
      : "Registered global /stats, /mmr, and /last10 commands."
  );
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user?.tag ?? "stats bot"}.`);
  try {
    await registerCommands();
  } catch (error) {
    console.error("Could not register slash commands", error);
  }
});

client.on("interactionCreate", async (interaction) => {
  if (interaction.isAutocomplete()) {
    await handleAutocomplete(interaction);
    return;
  }

  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === "stats") {
    await handleStatsCommand(interaction);
  } else if (interaction.commandName === "mmr") {
    await handleMmrCommand(interaction);
  } else if (interaction.commandName === "last10") {
    await handleLast10Command(interaction);
  }
});

client.login(DISCORD_BOT_TOKEN).catch((error) => {
  console.error("Stats bot failed to log in", error);
  process.exit(1);
});
