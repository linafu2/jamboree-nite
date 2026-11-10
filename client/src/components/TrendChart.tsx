import "./Charts.css";
import { useState, type ChangeEvent } from "react";
import {
  TIME_BUCKETS,
  TREND_STATISTICS,
  type GameKey,
  type TimeBucket,
  type TrendQuery,
  type TrendStatistic,
} from "@gamenite/shared";
import useAsyncData from "../hooks/useAsyncData.ts";
import { getTrend } from "../services/profileService.ts";
import { gameNames } from "../util/consts.ts";
import {
  DAY_MS,
  bucketLabels,
  describeCounts,
  formatDay,
  formatPeriod,
  formatStatistic,
  statisticLabels,
} from "../util/chartFormat.ts";
import { LineChart } from "./Charts.tsx";

/** How far back a trend looks; `days` is null for everything */
const RANGES = [
  { value: "all", label: "All time", days: null },
  { value: "7", label: "Last 7 days", days: 7 },
  { value: "30", label: "Last 30 days", days: 30 },
  { value: "90", label: "Last 90 days", days: 90 },
];

/**
 * A chart of how one statistic changed over time, with controls to choose the
 * statistic, the length of each point's period, the game, and how far back to look.
 */
export default function TrendChart({ username }: { username: string }) {
  const [statistic, setStatistic] = useState<TrendStatistic>("wins");
  const [bucket, setBucket] = useState<TimeBucket>("day");
  const [cumulative, setCumulative] = useState(false);
  const [game, setGame] = useState<GameKey | "">("");
  const [range, setRange] = useState<{ value: string; from?: string }>({ value: "all" });

  const query: TrendQuery = {
    statistic,
    bucket,
    cumulative,
    game: game === "" ? undefined : game,
    from: range.from,
  };
  const trend = useAsyncData(`${username}/${JSON.stringify(query)}`, () =>
    getTrend(username, query),
  );

  const handleRange = (e: ChangeEvent<HTMLSelectElement>) => {
    const days = RANGES.find(({ value }) => value === e.target.value)?.days;
    setRange({
      value: e.target.value,
      from: days ? new Date(Date.now() - days * DAY_MS).toISOString() : undefined,
    });
  };

  const description = `${cumulative ? "Running total of" : ""} ${statisticLabels[statistic].toLowerCase()} per ${bucketLabels[bucket]}`;

  return (
    <section aria-labelledby="trend-heading" className="spacedSection">
      <h3 id="trend-heading">Statistic over time</h3>
      <div className="chartControls">
        <label>
          Statistic
          <select
            aria-label="Statistic"
            value={statistic}
            onChange={(e) => setStatistic(e.target.value as TrendStatistic)}
          >
            {TREND_STATISTICS.map((option) => (
              <option key={option} value={option}>
                {statisticLabels[option]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Group by
          <select
            aria-label="Group by"
            value={bucket}
            onChange={(e) => setBucket(e.target.value as TimeBucket)}
          >
            {TIME_BUCKETS.map((option) => (
              <option key={option} value={option}>
                {option === "day" ? "Day" : "Week"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Game
          <select
            aria-label="Game"
            value={game}
            onChange={(e) => setGame(e.target.value as GameKey | "")}
          >
            <option value="">All games</option>
            {(Object.keys(gameNames) as GameKey[]).map((option) => (
              <option key={option} value={option}>
                {gameNames[option]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Time range
          <select aria-label="Time range" value={range.value} onChange={handleRange}>
            {RANGES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="checkboxLabel">
          <input
            type="checkbox"
            checked={cumulative}
            onChange={(e) => setCumulative(e.target.checked)}
          />
          Running total
        </label>
      </div>
      {"message" in trend ? (
        <p>{trend.message}</p>
      ) : trend.points.length === 0 ? (
        <p>No games to chart in this time range.</p>
      ) : (
        <LineChart
          title={description.trim()}
          maxValue={statistic === "winRate" ? 100 : undefined}
          formatValue={(value) => formatStatistic(statistic, value)}
          points={trend.points.map((point) => ({
            label: formatDay(point.start),
            value: point.value,
            text: `${formatPeriod(point.start, point.end)}: ${statisticLabels[statistic]} ${formatStatistic(statistic, point.value)}${cumulative ? " so far" : ""}. ${describeCounts(point.counts)} in this period.`,
          }))}
        />
      )}
    </section>
  );
}
