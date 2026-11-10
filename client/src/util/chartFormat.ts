import type { OutcomeCounts, TimeBucket, TrendStatistic } from "@gamenite/shared";

export const DAY_MS = 24 * 60 * 60 * 1000;

/** What each trend statistic is called on screen */
export const statisticLabels: { [key in TrendStatistic]: string } = {
  played: "Games played",
  wins: "Wins",
  losses: "Losses",
  draws: "Draws",
  winRate: "Win rate",
};

/**
 * Formats a date-time as a short UTC date like "Nov 2". Buckets and periods
 * are whole UTC days, so they are labeled in UTC no matter where the viewer is.
 */
export function formatDay(time: string | Date): string {
  return new Date(time).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Describes a period that starts at `start` (inclusive) and ends at `end`
 * (exclusive): "Nov 2" for one day, "Nov 2 – Nov 8" for longer.
 */
export function formatPeriod(start: string, end: string): string {
  const lastDay = new Date(new Date(end).getTime() - DAY_MS);
  const first = formatDay(start);
  const last = formatDay(lastDay);
  return first === last ? first : `${first} – ${last}`;
}

/**
 * Formats a plotted value: whole numbers for counts, a percentage for the
 * win rate, and a dash where there is no value.
 */
export function formatStatistic(statistic: TrendStatistic, value: number | null): string {
  if (value === null) return "—";
  return statistic === "winRate" ? `${Math.round(value)}%` : `${value}`;
}

/**
 * Describes how a period's games ended: "3 games (2 wins, 1 loss, 0 draws)"
 */
export function describeCounts({ played, wins, losses, draws }: OutcomeCounts): string {
  const games = `${played} ${played === 1 ? "game" : "games"}`;
  return `${games} (${wins} ${wins === 1 ? "win" : "wins"}, ${losses} ${losses === 1 ? "loss" : "losses"}, ${draws} ${draws === 1 ? "draw" : "draws"})`;
}

/**
 * Turns a metric name like `durationSeconds` into a label like "Duration seconds"
 */
export function metricLabel(name: string): string {
  const words = name.replace(/([A-Z])/g, " $1").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Formats a metric value with at most one decimal place
 */
export function formatMetric(value: number): string {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

/**
 * Formats a change with a sign: "+3", "-2", "0"
 */
export function formatChange(change: number, unit = ""): string {
  const text = Number.isInteger(change) ? `${change}` : change.toFixed(1);
  return `${change > 0 ? "+" : ""}${text}${unit}`;
}

/** What each time bucket is called when finishing "per ___" */
export const bucketLabels: { [key in TimeBucket]: string } = { day: "day", week: "week" };
