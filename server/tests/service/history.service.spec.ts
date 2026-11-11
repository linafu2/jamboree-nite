import { describe, expect, it } from "vitest";
import type {
  ActivityHistoryQuery,
  ActivityInfo,
  ActivityOutcome,
  GameKey,
  SafeUserInfo,
} from "@gamenite/shared";
import { filterHistory, queryHistory, sortHistory } from "../../src/services/history.service.ts";

/** The time at the given day and hour of January 2026 */
function jan(day: number, hour = 12): Date {
  return new Date(Date.UTC(2026, 0, day, hour));
}

function player(username: string, display: string): SafeUserInfo {
  return { username, display, createdAt: jan(1) };
}

const ana = player("ana", "Ana Smith");
const bo = player("bo", "Bo Jones");

/** An activity completed at noon on the given day of January 2026 */
function activity(
  day: number,
  type: GameKey,
  outcome: ActivityOutcome,
  opponents: SafeUserInfo[],
): ActivityInfo {
  return {
    activityId: `game${day}:user`,
    gameId: `game${day}`,
    type,
    outcome,
    metrics: {},
    opponents,
    startedAt: jan(day, 11),
    completedAt: jan(day),
  };
}

/** Jan 1: nim win vs Ana. 2: guess loss vs Bo. 3: jamboree draw vs both. 4: nim loss vs Bo. 5: guess win vs Ana. */
const ACTIVITIES = [
  activity(1, "nim", "win", [ana]),
  activity(2, "guess", "loss", [bo]),
  activity(3, "jamboree", "draw", [ana, bo]),
  activity(4, "nim", "loss", [bo]),
  activity(5, "guess", "win", [ana]),
];

const defaults: ActivityHistoryQuery = { sort: "date", order: "desc", page: 1, pageSize: 10 };

/** The days of January of some activities, to make expectations short */
function days(found: ActivityInfo[]): number[] {
  return found.map(({ completedAt }) => completedAt.getUTCDate());
}

describe("filterHistory", () => {
  it("keeps everything when there are no filters", () => {
    expect(days(filterHistory(ACTIVITIES, defaults))).toStrictEqual([1, 2, 3, 4, 5]);
  });

  it("filters by game and by outcome", () => {
    expect(days(filterHistory(ACTIVITIES, { ...defaults, game: "nim" }))).toStrictEqual([1, 4]);
    expect(days(filterHistory(ACTIVITIES, { ...defaults, outcome: "loss" }))).toStrictEqual([2, 4]);
  });

  it("filters by opponent, matching a username or a display name in any case", () => {
    const byOpponent = (opponent: string) =>
      days(filterHistory(ACTIVITIES, { ...defaults, opponent }));
    expect(byOpponent("ANA")).toStrictEqual([1, 3, 5]);
    expect(byOpponent("smith")).toStrictEqual([1, 3, 5]);
    expect(byOpponent("jones")).toStrictEqual([2, 3, 4]);
    expect(byOpponent("zzz")).toStrictEqual([]);
  });

  it("counts a whole day at each end of a date range", () => {
    const inRange = (from?: string, to?: string) =>
      days(filterHistory(ACTIVITIES, { ...defaults, from, to }));
    expect(inRange("2026-01-02", "2026-01-04")).toStrictEqual([2, 3, 4]);
    expect(inRange("2026-01-04")).toStrictEqual([4, 5]);
    expect(inRange(undefined, "2026-01-02")).toStrictEqual([1, 2]);
    expect(inRange("2026-01-03", "2026-01-03")).toStrictEqual([3]);
  });

  it("includes midnight at the start of `from` but not at the start of the day after `to`", () => {
    const midnight = { ...activity(5, "nim", "win", []), completedAt: jan(5, 0) };
    expect(filterHistory([midnight], { ...defaults, from: "2026-01-05" })).toHaveLength(1);
    expect(filterHistory([midnight], { ...defaults, to: "2026-01-04" })).toHaveLength(0);
    expect(filterHistory([midnight], { ...defaults, to: "2026-01-05" })).toHaveLength(1);
  });

  it("combines filters", () => {
    const query = { ...defaults, game: "nim" as const, outcome: "loss" as const };
    expect(days(filterHistory(ACTIVITIES, query))).toStrictEqual([4]);
  });
});

describe("sortHistory", () => {
  it("sorts by date, newest first or oldest first", () => {
    expect(days(sortHistory(ACTIVITIES, "date", "desc"))).toStrictEqual([5, 4, 3, 2, 1]);
    expect(days(sortHistory(ACTIVITIES, "date", "asc"))).toStrictEqual([1, 2, 3, 4, 5]);
  });

  it("sorts by game name, putting newer activities first within a game", () => {
    // Jamboree Board Game, Nim, Number Guesser
    expect(days(sortHistory(ACTIVITIES, "game", "asc"))).toStrictEqual([3, 4, 1, 5, 2]);
    expect(days(sortHistory(ACTIVITIES, "game", "desc"))).toStrictEqual([5, 2, 4, 1, 3]);
  });

  it("sorts by outcome: wins, then draws, then losses", () => {
    expect(days(sortHistory(ACTIVITIES, "outcome", "asc"))).toStrictEqual([5, 1, 3, 4, 2]);
    expect(days(sortHistory(ACTIVITIES, "outcome", "desc"))).toStrictEqual([4, 2, 3, 5, 1]);
  });

  it("does not change the activities it is given", () => {
    const before = days(ACTIVITIES);
    sortHistory(ACTIVITIES, "outcome", "asc");
    expect(days(ACTIVITIES)).toStrictEqual(before);
  });

  it("orders activities finished at the same moment the same way every time", () => {
    const twins = [
      { ...activity(2, "nim", "win", []), activityId: "b:user" },
      { ...activity(2, "nim", "win", []), activityId: "a:user" },
    ];
    const ids = (order: "asc" | "desc") =>
      sortHistory(twins, "date", order).map(({ activityId }) => activityId);
    expect(ids("asc")).toStrictEqual(["a:user", "b:user"]);
    expect(ids("desc")).toStrictEqual(["a:user", "b:user"]);
  });
});

describe("queryHistory", () => {
  it("returns one page and says how many activities and pages there are", () => {
    const query = { ...defaults, pageSize: 2 };
    const first = queryHistory(ACTIVITIES, query);
    expect(days(first.items)).toStrictEqual([5, 4]);
    expect(first).toMatchObject({ total: 5, page: 1, pageSize: 2, pageCount: 3 });

    const last = queryHistory(ACTIVITIES, { ...query, page: 3 });
    expect(days(last.items)).toStrictEqual([1]);
    expect(last.page).toBe(3);
  });

  it("returns the last page if the page is past the end", () => {
    const result = queryHistory(ACTIVITIES, { ...defaults, pageSize: 2, page: 9 });
    expect(result.page).toBe(3);
    expect(days(result.items)).toStrictEqual([1]);
  });

  it("filters before it pages", () => {
    const result = queryHistory(ACTIVITIES, { ...defaults, game: "guess", pageSize: 1, page: 2 });
    expect(result).toMatchObject({ total: 2, page: 2, pageCount: 2 });
    expect(days(result.items)).toStrictEqual([2]);
  });

  it("has one empty page when nothing matches", () => {
    expect(queryHistory(ACTIVITIES, { ...defaults, opponent: "zzz" })).toStrictEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      pageCount: 1,
    });
  });
});
