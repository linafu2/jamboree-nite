import { describe, expect, it } from "vitest";
import { zComparisonQuery, zTrendQuery } from "./statistics.types.ts";

describe("zTrendQuery", () => {
  it("fills in defaults for an empty query", () => {
    expect(zTrendQuery.safeParse({})).toStrictEqual({
      success: true,
      data: { statistic: "wins", bucket: "day", cumulative: false },
    });
  });

  it("reads the text values a URL query carries", () => {
    const result = zTrendQuery.safeParse({
      statistic: "winRate",
      bucket: "week",
      cumulative: "true",
      game: "nim",
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-02-01T00:00:00.000Z",
    });
    expect(result).toMatchObject({
      success: true,
      data: { statistic: "winRate", bucket: "week", cumulative: true, game: "nim" },
    });
  });

  it("rejects unknown statistics, buckets, games, and malformed values", () => {
    for (const bad of [
      { statistic: "xp" },
      { bucket: "month" },
      { game: "chess" },
      { cumulative: "yes" },
      { from: "yesterday" },
      { to: "2026-01-01T00:00:00+05:00" },
    ]) {
      expect(zTrendQuery.safeParse(bad), JSON.stringify(bad)).toMatchObject({ success: false });
    }
  });

  it("rejects a range that does not start before it ends", () => {
    const same = "2026-01-01T00:00:00.000Z";
    expect(zTrendQuery.safeParse({ from: same, to: same })).toMatchObject({ success: false });
    expect(zTrendQuery.safeParse({ from: "2026-02-01T00:00:00.000Z", to: same })).toMatchObject({
      success: false,
    });
  });
});

describe("zComparisonQuery", () => {
  const periods = {
    aFrom: "2026-01-01T00:00:00.000Z",
    aTo: "2026-01-08T00:00:00.000Z",
    bFrom: "2026-01-08T00:00:00.000Z",
    bTo: "2026-01-15T00:00:00.000Z",
  };

  it("accepts two periods, with or without a game", () => {
    expect(zComparisonQuery.safeParse(periods)).toMatchObject({ success: true });
    expect(zComparisonQuery.safeParse({ ...periods, game: "guess" })).toMatchObject({
      success: true,
    });
  });

  it("requires both periods and each must end after it starts", () => {
    expect(zComparisonQuery.safeParse({ aFrom: periods.aFrom })).toMatchObject({ success: false });
    expect(zComparisonQuery.safeParse({ ...periods, aTo: periods.aFrom })).toMatchObject({
      success: false,
    });
    expect(zComparisonQuery.safeParse({ ...periods, bTo: periods.bFrom })).toMatchObject({
      success: false,
    });
  });
});
