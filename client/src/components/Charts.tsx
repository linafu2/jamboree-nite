import "./Charts.css";
import { useState, type KeyboardEvent } from "react";

/**
 * One point on a line chart.
 * - `label`: the short text under the point on the horizontal axis
 * - `value`: the point's height, or null for a gap in the line
 * - `text`: what to say about the point when it is hovered, focused, or clicked
 */
export interface ChartPoint {
  label: string;
  value: number | null;
  text: string;
}

interface LineChartProps {
  title: string;
  points: ChartPoint[];
  formatValue: (value: number) => string;
  maxValue?: number;
}

const WIDTH = 640;
const HEIGHT = 280;
const LEFT = 52;
const RIGHT = 16;
const TOP = 16;
const BOTTOM = 40;
const MAX_LABELS = 7;

/**
 * Picks the top of the vertical axis: whole numbers for small charts, and
 * a multiple of four for bigger ones so the four gridlines are whole numbers.
 */
function axisTop(values: number[]): number {
  const largest = Math.max(1, ...values);
  return largest <= 4 ? Math.ceil(largest) : Math.ceil(largest / 4) * 4;
}

/**
 * A line chart that can be explored: hover over, tab to, or click a point to
 * read its details underneath the chart. A point with no value breaks the line.
 */
export function LineChart({ title, points, formatValue, maxValue }: LineChartProps) {
  const [active, setActive] = useState<number | null>(null);

  const top = maxValue ?? axisTop(points.flatMap(({ value }) => (value === null ? [] : [value])));
  const gridlines = top <= 4 ? top : 4;
  const plotWidth = WIDTH - LEFT - RIGHT;
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const x = (i: number) =>
    points.length === 1 ? LEFT + plotWidth / 2 : LEFT + (plotWidth * i) / (points.length - 1);
  const y = (value: number) => TOP + plotHeight - (plotHeight * value) / top;
  const labelEvery = Math.ceil(points.length / MAX_LABELS);

  // Consecutive points with values are joined; a gap starts a new line
  const lines: string[] = [];
  let current: string[] = [];
  points.forEach(({ value }, i) => {
    if (value === null) {
      if (current.length > 1) lines.push(current.join(" "));
      current = [];
    } else {
      current.push(`${current.length === 0 ? "M" : "L"}${x(i)},${y(value)}`);
    }
  });
  if (current.length > 1) lines.push(current.join(" "));

  const select = (i: number) => setActive(i);
  const handleKey = (i: number) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select(i);
    }
  };

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={title} className="lineChart">
        {Array.from({ length: gridlines + 1 }, (_, i) => {
          const value = (top * i) / gridlines;
          return (
            <g key={i}>
              <line className="gridline" x1={LEFT} x2={WIDTH - RIGHT} y1={y(value)} y2={y(value)} />
              <text className="axisLabel" x={LEFT - 8} y={y(value) + 4} textAnchor="end">
                {formatValue(value)}
              </text>
            </g>
          );
        })}
        {points.map(({ label }, i) =>
          i % labelEvery === 0 ? (
            <text
              className="axisLabel"
              key={i}
              x={x(i)}
              y={HEIGHT - BOTTOM + 20}
              textAnchor="middle"
            >
              {label}
            </text>
          ) : null,
        )}
        {lines.map((d) => (
          <path className="chartLine" d={d} key={d} />
        ))}
        {points.map(({ label, value, text }, i) =>
          value === null ? null : (
            <g
              key={i}
              className={`chartPoint${active === i ? " active" : ""}`}
              role="button"
              tabIndex={0}
              aria-label={text}
              onMouseEnter={() => select(i)}
              onFocus={() => select(i)}
              onClick={() => select(i)}
              onKeyDown={handleKey(i)}
            >
              <title>{text}</title>
              <circle className="hitArea" cx={x(i)} cy={y(value)} r={12} />
              <circle className="dot" cx={x(i)} cy={y(value)} r={active === i ? 6 : 4} />
            </g>
          ),
        )}
      </svg>
      <p className="chartReadout" role="status">
        {active === null || points[active] === undefined
          ? "Hover over, or tab to, a point for details."
          : points[active].text}
      </p>
    </div>
  );
}

/**
 * One row of a paired bar chart: two values for the same thing, like the
 * wins in each of two periods.
 */
export interface PairedRow {
  label: string;
  first: number;
  second: number;
  format: (value: number) => string;
}

interface PairedBarsProps {
  title: string;
  firstName: string;
  secondName: string;
  rows: PairedRow[];
}

/**
 * Bars that compare two things row by row. Each row's bars are drawn on
 * their own scale, so rows with different units (wins and seconds) can share
 * a chart. Hover over or tab to a row to read its exact values.
 */
export function PairedBars({ title, firstName, secondName, rows }: PairedBarsProps) {
  const [active, setActive] = useState<number | null>(null);

  const describe = ({ label, first, second, format }: PairedRow) =>
    `${label}: ${firstName} ${format(first)}, ${secondName} ${format(second)}`;

  return (
    <div className="chart" role="group" aria-label={title}>
      <div className="chartLegend">
        <span className="swatch first" /> {firstName}
        <span className="swatch second" /> {secondName}
      </div>
      <ul className="plainList pairedBars">
        {rows.map((row, i) => {
          const scale = Math.max(row.first, row.second);
          const width = (value: number) => (scale === 0 ? 0 : (100 * value) / scale);
          return (
            <li
              key={row.label}
              className={`pairedRow${active === i ? " active" : ""}`}
              tabIndex={0}
              aria-label={describe(row)}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={() => setActive(i)}
            >
              <span className="pairedLabel">{row.label}</span>
              <span className="pairedTracks">
                <span className="barTrack">
                  <span className="bar first" style={{ width: `${width(row.first)}%` }} />
                  <span className="barValue">{row.format(row.first)}</span>
                </span>
                <span className="barTrack">
                  <span className="bar second" style={{ width: `${width(row.second)}%` }} />
                  <span className="barValue">{row.format(row.second)}</span>
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="chartReadout" role="status">
        {active === null || rows[active] === undefined
          ? "Hover over, or tab to, a row for details."
          : describe(rows[active])}
      </p>
    </div>
  );
}
