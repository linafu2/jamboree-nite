import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import type { ActivityHistoryPage } from "@gamenite/shared";
import { app } from "../src/app.ts";

let response: Response;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The UTC date, like "2026-01-31", of the given number of days ago */
function dateDaysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
}

/** Gets a page of user0's history, which has the 11 seeded matches (9 wins and 2 losses) */
async function history(query = ""): Promise<ActivityHistoryPage> {
  response = await supertest(app).get(`/api/profile/user0/history${query}`);
  expect(response.status).toBe(200);
  return response.body as ActivityHistoryPage;
}

describe("GET /api/profile/:username/history", () => {
  it("shows the first page of everything, newest first", async () => {
    const page = await history();
    expect(page).toMatchObject({ total: 11, page: 1, pageSize: 10, pageCount: 2 });
    expect(page.items).toHaveLength(10);
    const times = page.items.map(({ completedAt }) => new Date(completedAt).getTime());
    expect(times).toStrictEqual([...times].sort((a, b) => b - a));
  });

  it("pages through the history", async () => {
    const second = await history("?page=2");
    expect(second.page).toBe(2);
    // The only activity left is the oldest seeded match
    expect(second.items.map(({ gameId }) => gameId)).toStrictEqual(["seed-match-01"]);

    // A page past the end is the last page
    expect((await history("?page=99")).page).toBe(2);

    const small = await history("?pageSize=5");
    expect(small.items).toHaveLength(5);
    expect(small.pageCount).toBe(3);
  });

  it("filters by game and by result", async () => {
    const guess = await history("?game=guess");
    expect(guess.total).toBe(2);
    expect(guess.items.every(({ type }) => type === "guess")).toBe(true);

    const losses = await history("?outcome=loss");
    expect(losses.total).toBe(2);
    expect(losses.items.every(({ outcome }) => outcome === "loss")).toBe(true);

    expect((await history("?game=nim&outcome=win")).total).toBe(8);
  });

  it("filters by opponent username or display name", async () => {
    expect((await history("?opponent=user1")).total).toBe(6);
    expect((await history("?opponent=user2")).total).toBe(5);
    // Sénior Dos is user2's display name
    const byName = await history("?opponent=dos");
    expect(byName.total).toBe(5);
    expect(byName.items.every(({ opponents }) => opponents[0].username === "user2")).toBe(true);
    expect((await history("?opponent=nobody")).total).toBe(0);
  });

  it("filters by date, counting the whole day at each end", async () => {
    // The seeded matches are 20 down to 9 days ago, so these days hold 12, 11, and 10 days ago
    const range = await history(`?from=${dateDaysAgo(12)}&to=${dateDaysAgo(10)}`);
    expect(range.total).toBe(3);
    expect(range.items.map(({ gameId }) => gameId)).toStrictEqual([
      "seed-match-11",
      "seed-match-10",
      "seed-match-09",
    ]);
    expect((await history(`?from=${dateDaysAgo(0)}`)).total).toBe(0);
  });

  it("sorts by date, game, and result", async () => {
    const oldest = await history("?sort=date&order=asc");
    expect(oldest.items[0].gameId).toBe("seed-match-01");

    const byOutcome = await history("?sort=outcome&order=asc&pageSize=50");
    expect(byOutcome.items.map(({ outcome }) => outcome)).toStrictEqual([
      ...Array<string>(9).fill("win"),
      "loss",
      "loss",
    ]);

    // Nim sorts before Number Guesser
    const byGame = await history("?sort=game&order=asc&pageSize=50");
    expect(byGame.items.map(({ type }) => type)).toStrictEqual([
      ...Array<string>(9).fill("nim"),
      "guess",
      "guess",
    ]);
    const lastFirst = await history("?sort=game&order=desc&pageSize=50");
    expect(lastFirst.items[0].type).toBe("guess");
  });

  it("has one empty page for a player who has played nothing", async () => {
    response = await supertest(app).get("/api/profile/user3/history");
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      pageCount: 1,
    });
  });

  it("rejects bad queries", async () => {
    for (const bad of [
      "?game=chess",
      "?outcome=won",
      "?sort=opponent",
      "?order=up",
      "?page=0",
      "?pageSize=51",
      "?from=yesterday",
      "?from=2026-02-01&to=2026-01-01",
      `?opponent=${"x".repeat(51)}`,
    ]) {
      response = await supertest(app).get(`/api/profile/user0/history${bad}`);
      expect(response.status, bad).toBe(400);
    }
  });

  it("returns 404 for an unknown user", async () => {
    response = await supertest(app).get("/api/profile/nobody/history");
    expect(response.status).toBe(404);
  });
});
