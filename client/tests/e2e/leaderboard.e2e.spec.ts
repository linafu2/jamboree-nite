import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { deleteTournaments, logInUser } from "./testUtils.ts";

const host = { username: "user0", password: "pwd0000" };
const player = { username: "user2", password: "pwd2222" };

/** What the current test made, deleted after it finishes */
let created: string[] = [];

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, host, created);
  created = [];
  for (const auth of [host, player]) {
    await request.post("/api/notification/clear", { data: { auth, payload: {} } });
  }
});

/** The settings for a tournament hosted by user0 */
function settings(name: string, date: Date) {
  return {
    tournamentName: name,
    description: "A leaderboard test",
    rules: "",
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity: 4,
    date: date.toISOString(),
  };
}

/** Posts to a tournament route through the API, as a user */
async function api(request: APIRequestContext, path: string, auth: object, payload: object = {}) {
  const res = await request.post(`/api/tournament/${path}`, { data: { auth, payload } });
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

/**
 * Makes a tournament a week away with user2 as a contestant, optionally moving
 * its start a few seconds ahead and waiting for it to start
 */
async function makeTournament(request: APIRequestContext, start = false) {
  const name = `Board ${Math.floor(Math.random() * 1_000_000_000)}`;
  const week = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const res = await api(request, "create", host, { ...settings(name, week), invited: [] });
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  created.push(tournamentId);
  await api(request, "invite/create", host, {
    tournamentId,
    audience: { kind: "user", username: player.username },
  });
  await api(request, `${tournamentId}/join`, player);
  if (start) {
    await api(request, `${tournamentId}/edit`, host, settings(name, new Date(Date.now() + 3000)));
    await new Promise((resolve) => setTimeout(resolve, 3500));
  }
  return { tournamentId, name };
}

/** Logs in and goes to a page without reloading the app */
async function open(page: Page, user: typeof host, path: string) {
  await logInUser(page, user.username, user.password);
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

const tab = (page: Page, name: "Local" | "Global") => page.getByRole("tab", { name });
const panel = (page: Page) => page.getByRole("tabpanel");

/** A made-up achievement, for stubbed leaderboards */
const achievement = (id: string, icon: string, unlockedBy: number) => ({
  achievementId: id,
  name: `Name of ${id}`,
  description: `How to get ${id}`,
  icon,
  unlockedAt: "2026-11-01T00:00:00.000Z",
  unlockedBy,
});

/** A made-up leaderboard row */
const row = (rank: number, username: string, display: string, extra: object = {}) => ({
  rank,
  user: { username, display, createdAt: "" },
  name: display,
  wins: 10 - rank,
  played: 12,
  winRate: 50,
  achievements: [],
  ...extra,
});

/** Answers the global leaderboard request with made-up pages of 20, 45 players in all */
async function stubGlobal(page: Page) {
  const requested: number[] = [];
  await page.route("**/api/leaderboard?**", (route) => {
    const pageNumber = Number(new URL(route.request().url()).searchParams.get("page"));
    requested.push(pageNumber);
    return route.fulfill({
      json: {
        rows: [
          row(1 + (pageNumber - 1) * 20, "ada", "Ada", {
            achievements: [
              achievement("rare", "💎", 1),
              achievement("odd", "🦄", 2),
              achievement("uncommon", "🎯", 3),
              achievement("common", "🏅", 9),
              achievement("everyone", "⭐", 20),
            ],
          }),
          row(2 + (pageNumber - 1) * 20, "grace", "Grace"),
        ],
        total: 45,
        page: pageNumber,
        pageSize: 20,
        you: row(30, player.username, "Sénior Dos"),
      },
    });
  });
  return requested;
}

test.describe("The Full Leaderboard button", () => {
  test("sits under the waitlist in the waiting room, and opens the local leaderboard", async ({
    page,
    request,
  }) => {
    const { tournamentId, name } = await makeTournament(request);
    await open(page, player, `/tournament/${tournamentId}`);

    const button = page.getByRole("button", { name: `Full leaderboard for ${name}` });
    await expect(button).toBeVisible({ timeout: 15_000 });
    const waitlist = (await page.getByRole("region", { name: "Waitlist" }).boundingBox())!;
    const buttonBox = (await button.boundingBox())!;
    expect(buttonBox.y).toBeGreaterThanOrEqual(waitlist.y + waitlist.height - 1);

    await button.click();
    await expect(page).toHaveURL(`/tournament/${tournamentId}/leaderboard`);
    await expect(tab(page, "Local")).toHaveAttribute("aria-selected", "true");
    await expect(panel(page)).toContainText("ranked by their total wins", { timeout: 15_000 });
  });

  test("is in the live lobby too, once the tournament has started", async ({ page, request }) => {
    const { tournamentId, name } = await makeTournament(request, true);
    await open(page, player, `/tournament/${tournamentId}/live`);
    await page.getByRole("button", { name: `Full leaderboard for ${name}` }).click({
      timeout: 15_000,
    });
    await expect(page).toHaveURL(`/tournament/${tournamentId}/leaderboard`);
    // It has started without any games, so there's nothing to rank yet
    await expect(panel(page)).toContainText("No tournament results yet", { timeout: 15_000 });
  });
});

test.describe("The leaderboard page", () => {
  test("highlights the viewer's own row on the local leaderboard", async ({ page, request }) => {
    const { tournamentId } = await makeTournament(request);
    await open(page, player, `/tournament/${tournamentId}/leaderboard`);
    const mine = panel(page).locator('tr[aria-current="true"]');
    await expect(mine).toHaveCount(1, { timeout: 15_000 });
    await expect(mine).toContainText(`@${player.username}`);
    await expect(mine).toContainText("You");
  });

  test("switches between the local and global leaderboards with the tabs", async ({
    page,
    request,
  }) => {
    const { tournamentId } = await makeTournament(request);
    await stubGlobal(page);
    await open(page, player, `/tournament/${tournamentId}/leaderboard`);
    await expect(tab(page, "Local")).toHaveAttribute("aria-selected", "true", { timeout: 15_000 });

    await tab(page, "Global").click();
    await expect(page).toHaveURL(/view=global/);
    await expect(tab(page, "Global")).toHaveAttribute("aria-selected", "true");
    await expect(panel(page)).toContainText("Every JamboreeNite player");

    // The keyboard moves between the tabs too
    await tab(page, "Global").press("ArrowLeft");
    await expect(tab(page, "Local")).toHaveAttribute("aria-selected", "true");
    await expect(tab(page, "Local")).toBeFocused();
    await tab(page, "Local").press("ArrowRight");
    await expect(tab(page, "Global")).toHaveAttribute("aria-selected", "true");
  });

  test("shows the three rarest achievements, then +N for the rest", async ({ page, request }) => {
    const { tournamentId } = await makeTournament(request);
    await stubGlobal(page);
    await open(page, player, `/tournament/${tournamentId}/leaderboard?view=global`);

    const ada = page.getByRole("group", { name: "Ada's achievements" });
    await expect(ada.getByRole("button")).toHaveCount(4, { timeout: 15_000 });
    for (const name of ["Name of rare", "Name of odd", "Name of uncommon"]) {
      await expect(ada.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect(ada.getByRole("button", { name: "Show all 5 of Ada's achievements" })).toHaveText(
      "+2",
    );
    await expect(page.getByRole("group", { name: "Grace's achievements" })).toHaveCount(0);
    await expect(panel(page)).toContainText("No achievements yet");
  });

  test("shows an achievement's name and description in a tooltip", async ({ page, request }) => {
    const { tournamentId } = await makeTournament(request);
    await stubGlobal(page);
    await open(page, player, `/tournament/${tournamentId}/leaderboard?view=global`);

    const icon = page.getByRole("button", { name: "Name of rare", exact: true });
    await icon.hover({ timeout: 15_000 });
    const tooltip = page.getByRole("tooltip").filter({ hasText: "Name of rare" });
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText("How to get rare");
    await expect(icon).toHaveAccessibleDescription(/How to get rare/);
  });

  test("lists every achievement after clicking +N", async ({ page, request }) => {
    const { tournamentId } = await makeTournament(request);
    await stubGlobal(page);
    await open(page, player, `/tournament/${tournamentId}/leaderboard?view=global`);

    await page.getByRole("button", { name: "Show all 5 of Ada's achievements" }).click({
      timeout: 15_000,
    });
    const dialog = page.getByRole("dialog", { name: "Ada's achievements" });
    await expect(dialog.getByRole("listitem")).toHaveCount(5);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  });

  test("pages through the global leaderboard, with the viewer's rank pinned", async ({
    page,
    request,
  }) => {
    const { tournamentId } = await makeTournament(request);
    const requested = await stubGlobal(page);
    await open(page, player, `/tournament/${tournamentId}/leaderboard?view=global`);

    const pages = page.getByRole("navigation", { name: "Leaderboard pages" });
    await expect(pages).toContainText("Page 1 of 3", { timeout: 15_000 });
    await expect(pages.getByRole("button", { name: "Previous" })).toBeDisabled();
    // The viewer is 30th, so not on page 1: their row is pinned below it
    const pinned = panel(page).getByRole("rowgroup", { name: "Your rank" });
    await expect(pinned).toContainText("30");
    await expect(pinned.locator('tr[aria-current="true"]')).toContainText("Sénior Dos");

    await pages.getByRole("button", { name: "Next" }).click();
    await expect(pages).toContainText("Page 2 of 3");
    await expect(page).toHaveURL(/page=2/);
    expect(requested).toContain(2);
    await expect(panel(page)).toContainText("21");
  });

  test("explains a leaderboard for a tournament that doesn't exist", async ({ page }) => {
    await open(page, player, "/tournament/nonexistent/leaderboard");
    await expect(page.getByRole("alert")).toContainText("This tournament doesn't exist", {
      timeout: 15_000,
    });
    // The global leaderboard still works
    await tab(page, "Global").click();
    await expect(panel(page)).toContainText("Every JamboreeNite player", { timeout: 15_000 });
  });
});
