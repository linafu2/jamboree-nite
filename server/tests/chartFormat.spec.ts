import { describe, expect, it } from "vitest";
import {
  bucketLabels,
  describeCounts,
  formatChange,
  formatDay,
  formatMetric,
  formatPeriod,
  formatStatistic,
  metricLabel,
  statisticLabels,
} from "../../client/src/util/chartFormat.ts";

describe("formatDay", () => {
  it("labels a time with its UTC date", () => {
    expect(formatDay("2026-01-05T00:00:00.000Z")).toBe("Jan 5");
    expect(formatDay(new Date(Date.UTC(2026, 11, 31, 23, 59)))).toBe("Dec 31");
  });

  it("uses UTC, so just before and just after midnight are different days", () => {
    expect(formatDay("2026-03-09T23:59:59.999Z")).toBe("Mar 9");
    expect(formatDay("2026-03-10T00:00:00.000Z")).toBe("Mar 10");
  });
});

describe("formatPeriod", () => {
  it("names a single day once", () => {
    // The end is exclusive, so a period ending at the next midnight is one day long
    expect(formatPeriod("2026-01-05T00:00:00.000Z", "2026-01-06T00:00:00.000Z")).toBe("Jan 5");
  });

  it("names the first and last day of a longer period", () => {
    // A week starting on Monday Jan 5 ends (exclusively) on Monday Jan 12
    expect(formatPeriod("2026-01-05T00:00:00.000Z", "2026-01-12T00:00:00.000Z")).toBe(
      "Jan 5 \u2013 Jan 11",
    );
  });

  it("works across months and years", () => {
    expect(formatPeriod("2025-12-29T00:00:00.000Z", "2026-01-05T00:00:00.000Z")).toBe(
      "Dec 29 \u2013 Jan 4",
    );
  });
});

describe("formatStatistic", () => {
  it("shows counts as whole numbers", () => {
    expect(formatStatistic("wins", 3)).toBe("3");
    expect(formatStatistic("played", 0)).toBe("0");
  });

  it("rounds the win rate to a whole percentage", () => {
    expect(formatStatistic("winRate", 82.27)).toBe("82%");
    expect(formatStatistic("winRate", 82.5)).toBe("83%");
    expect(formatStatistic("winRate", 100)).toBe("100%");
    expect(formatStatistic("winRate", 0)).toBe("0%");
  });

  it("shows a dash where there is no value", () => {
    expect(formatStatistic("winRate", null)).toBe("—");
    expect(formatStatistic("losses", null)).toBe("—");
  });
});

describe("describeCounts", () => {
  it("uses the singular for exactly one", () => {
    expect(describeCounts({ played: 1, wins: 1, losses: 0, draws: 0 })).toBe(
      "1 game (1 win, 0 losses, 0 draws)",
    );
    expect(describeCounts({ played: 1, wins: 0, losses: 1, draws: 0 })).toBe(
      "1 game (0 wins, 1 loss, 0 draws)",
    );
    expect(describeCounts({ played: 1, wins: 0, losses: 0, draws: 1 })).toBe(
      "1 game (0 wins, 0 losses, 1 draw)",
    );
  });

  it("uses the plural for zero and for several", () => {
    expect(describeCounts({ played: 0, wins: 0, losses: 0, draws: 0 })).toBe(
      "0 games (0 wins, 0 losses, 0 draws)",
    );
    expect(describeCounts({ played: 6, wins: 3, losses: 2, draws: 1 })).toBe(
      "6 games (3 wins, 2 losses, 1 draw)",
    );
  });
});

describe("metricLabel", () => {
  it("turns a camelCase metric name into a sentence-case label", () => {
    expect(metricLabel("moves")).toBe("Moves");
    expect(metricLabel("durationSeconds")).toBe("Duration seconds");
    expect(metricLabel("offBy")).toBe("Off by");
  });
});

describe("formatMetric", () => {
  it("keeps whole numbers whole and rounds the rest to one decimal place", () => {
    expect(formatMetric(15)).toBe("15");
    expect(formatMetric(0)).toBe("0");
    expect(formatMetric(4.26)).toBe("4.3");
    expect(formatMetric(2.04)).toBe("2.0");
  });
});

describe("formatChange", () => {
  it("puts a plus sign on increases only", () => {
    expect(formatChange(3)).toBe("+3");
    expect(formatChange(-2)).toBe("-2");
    expect(formatChange(0)).toBe("0");
  });

  it("rounds fractions to one decimal place and adds the unit", () => {
    expect(formatChange(2.46)).toBe("+2.5");
    expect(formatChange(-2.46)).toBe("-2.5");
    expect(formatChange(12.34, " pts")).toBe("+12.3 pts");
    expect(formatChange(-5, " pts")).toBe("-5 pts");
  });
});

describe("the chart labels", () => {
  it("name every statistic and bucket", () => {
    expect(statisticLabels).toStrictEqual({
      played: "Games played",
      wins: "Wins",
      losses: "Losses",
      draws: "Draws",
      winRate: "Win rate",
    });
    expect(bucketLabels).toStrictEqual({ day: "day", week: "week" });
  });
});
