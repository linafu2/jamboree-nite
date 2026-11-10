import "./Charts.css";
import { useState } from "react";
import type { ComparisonQuery, GameKey, PeriodSummary } from "@gamenite/shared";
import useAsyncData from "../hooks/useAsyncData.ts";
import { getComparison } from "../services/profileService.ts";
import { gameNames } from "../util/consts.ts";
import {
  DAY_MS,
  formatChange,
  formatMetric,
  formatPeriod,
  metricLabel,
} from "../util/chartFormat.ts";
import { PairedBars } from "./Charts.tsx";

type Periods = Pick<ComparisonQuery, "aFrom" | "aTo" | "bFrom" | "bTo">;

/** The ready-made comparisons: the most recent `days` days against the same number just before */
const PRESETS = [
  { value: "7", label: "Last 7 days vs the 7 days before", days: 7 },
  { value: "30", label: "Last 30 days vs the 30 days before", days: 30 },
];

/**
 * @returns the last `days` days (period B) and the same number of days just before (period A)
 */
function lastDaysPeriods(days: number): Periods {
  const now = Date.now();
  const iso = (daysAgo: number) => new Date(now - daysAgo * DAY_MS).toISOString();
  return { aFrom: iso(2 * days), aTo: iso(days), bFrom: iso(days), bTo: iso(0) };
}

/**
 * Turns a date from a date input ("2026-01-31") into the start of that day in UTC
 * and, with `endOfDay`, into the start of the next day.
 * @returns an ISO date-time, or null if there is no date
 */
function dayToIso(date: string, endOfDay: boolean): string | null {
  const start = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + (endOfDay ? DAY_MS : 0)).toISOString();
}

/** The date input fields for one custom period */
interface CustomDates {
  aStart: string;
  aEnd: string;
  bStart: string;
  bEnd: string;
}

/**
 * Compares how a player did in two time periods: a table of the numbers
 * and their changes, and bars showing the two periods side by side.
 */
export default function PeriodComparison({ username }: { username: string }) {
  const [preset, setPreset] = useState("7");
  const [periods, setPeriods] = useState<Periods>(() => lastDaysPeriods(7));
  const [dates, setDates] = useState<CustomDates>({ aStart: "", aEnd: "", bStart: "", bEnd: "" });
  const [game, setGame] = useState<GameKey | "">("");

  const handlePreset = (value: string) => {
    setPreset(value);
    const days = PRESETS.find((option) => option.value === value)?.days;
    if (days) setPeriods(lastDaysPeriods(days));
  };

  const custom = preset === "custom";
  const customPeriods: Periods | null = (() => {
    const aFrom = dayToIso(dates.aStart, false);
    const aTo = dayToIso(dates.aEnd, true);
    const bFrom = dayToIso(dates.bStart, false);
    const bTo = dayToIso(dates.bEnd, true);
    return aFrom && aTo && bFrom && bTo && aFrom < aTo && bFrom < bTo
      ? { aFrom, aTo, bFrom, bTo }
      : null;
  })();
  const query = custom ? customPeriods : periods;

  const dateInput = (label: string, name: keyof CustomDates) => (
    <label>
      {label}
      <input
        type="date"
        value={dates[name]}
        onChange={(e) => setDates({ ...dates, [name]: e.target.value })}
      />
    </label>
  );

  return (
    <section aria-labelledby="comparison-heading" className="spacedSection">
      <h3 id="comparison-heading">Compare time periods</h3>
      <div className="chartControls">
        <label>
          Compare
          <select
            aria-label="Comparison"
            value={preset}
            onChange={(e) => handlePreset(e.target.value)}
          >
            {PRESETS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            <option value="custom">Custom periods</option>
          </select>
        </label>
        <label>
          Game
          <select
            aria-label="Game to compare"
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
      </div>
      {custom && (
        <div className="chartControls">
          {dateInput("Period A start", "aStart")}
          {dateInput("Period A end", "aEnd")}
          {dateInput("Period B start", "bStart")}
          {dateInput("Period B end", "bEnd")}
        </div>
      )}
      {query === null ? (
        <p>
          Choose a start and end date for each period. Each end date must not be before its start.
        </p>
      ) : (
        <ComparisonResult username={username} periods={query} game={game} />
      )}
    </section>
  );
}

/**
 * Loads and shows the comparison of two periods
 */
function ComparisonResult({
  username,
  periods,
  game,
}: {
  username: string;
  periods: Periods;
  game: GameKey | "";
}) {
  const query: ComparisonQuery = { ...periods, game: game === "" ? undefined : game };
  const comparison = useAsyncData(`${username}/${JSON.stringify(query)}`, () =>
    getComparison(username, query),
  );
  if ("message" in comparison) return <p>{comparison.message}</p>;

  const { a, b, change } = comparison;
  if (a.counts.played === 0 && b.counts.played === 0) {
    return <p>No games in either period.</p>;
  }

  const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value)}%`);
  const countRows = [
    { label: "Games played", key: "played" },
    { label: "Wins", key: "wins" },
    { label: "Losses", key: "losses" },
    { label: "Draws", key: "draws" },
  ] as const;
  const metricNames = [
    ...new Set([...Object.keys(a.metricAverages), ...Object.keys(b.metricAverages)]),
  ].sort();
  const metric = (summary: PeriodSummary, name: string) =>
    name in summary.metricAverages ? formatMetric(summary.metricAverages[name]) : "—";

  return (
    <>
      <table className="comparisonTable">
        <caption className="smallAndGray">All dates are in UTC.</caption>
        <thead>
          <tr>
            <th scope="col"></th>
            <th scope="col">Period A ({formatPeriod(a.from, a.to)})</th>
            <th scope="col">Period B ({formatPeriod(b.from, b.to)})</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {countRows.map(({ label, key }) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              <td>{a.counts[key]}</td>
              <td>{b.counts[key]}</td>
              <td>{formatChange(change.counts[key])}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">Win rate</th>
            <td>{percent(a.winRate)}</td>
            <td>{percent(b.winRate)}</td>
            <td>{change.winRate === null ? "—" : formatChange(change.winRate, " pts")}</td>
          </tr>
          {metricNames.map((name) => (
            <tr key={name}>
              <th scope="row">{metricLabel(name)} (average)</th>
              <td>{metric(a, name)}</td>
              <td>{metric(b, name)}</td>
              <td>
                {name in a.metricAverages && name in b.metricAverages
                  ? formatChange(b.metricAverages[name] - a.metricAverages[name])
                  : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <PairedBars
        title="Period A and period B side by side"
        firstName="Period A"
        secondName="Period B"
        rows={countRows.map(({ label, key }) => ({
          label,
          first: a.counts[key],
          second: b.counts[key],
          format: (value) => `${value}`,
        }))}
      />
    </>
  );
}
