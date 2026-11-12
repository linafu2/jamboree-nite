import { describe, expect, it } from "vitest";
import { MAX_HISTORY_PAGE_SIZE, zActivityHistoryQuery } from "./activity.types.ts";

describe("zActivityHistoryQuery", () => {
  it("fills in defaults for an empty query", () => {
    expect(zActivityHistoryQuery.safeParse({})).toStrictEqual({
      success: true,
      data: { sort: "date", order: "desc", page: 1, pageSize: 10 },
    });
  });

  it("reads the text values a URL query carries", () => {
    expect(
      zActivityHistoryQuery.safeParse({
        game: "nim",
        outcome: "loss",
        opponent: "  dos ",
        from: "2026-01-01",
        to: "2026-01-31",
        sort: "outcome",
        order: "asc",
        page: "3",
        pageSize: "25",
      }),
    ).toStrictEqual({
      success: true,
      data: {
        game: "nim",
        outcome: "loss",
        opponent: "dos",
        from: "2026-01-01",
        to: "2026-01-31",
        sort: "outcome",
        order: "asc",
        page: 3,
        pageSize: 25,
      },
    });
  });

  it("rejects unknown values and malformed numbers", () => {
    for (const bad of [
      { game: "chess" },
      { outcome: "won" },
      { sort: "opponent" },
      { order: "up" },
      { from: "yesterday" },
      { to: "2026-13-45" },
      { page: "0" },
      { page: "1.5" },
      { page: "abc" },
      { pageSize: "0" },
      { pageSize: `${MAX_HISTORY_PAGE_SIZE + 1}` },
      { opponent: "" },
      { opponent: "   " },
      { opponent: "x".repeat(51) },
    ]) {
      expect(zActivityHistoryQuery.safeParse(bad), JSON.stringify(bad)).toMatchObject({
        success: false,
      });
    }
  });

  it("allows a range of one day but not one that ends before it starts", () => {
    expect(zActivityHistoryQuery.safeParse({ from: "2026-01-05", to: "2026-01-05" })).toMatchObject(
      { success: true },
    );
    expect(zActivityHistoryQuery.safeParse({ from: "2026-01-06", to: "2026-01-05" })).toMatchObject(
      { success: false },
    );
  });
});
