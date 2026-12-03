import { test, expect, type Page } from "@playwright/test";
import { deleteTournaments, logInUser } from "./testUtils.ts";

const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const player = { username: "user2", password: "pwd2222" };

/** Tournaments made by the current test, deleted after it finishes */
let createdTournaments: string[] = [];

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, host, createdTournaments);
  createdTournaments = [];
});

/**
 * Creates a tournament hosted by user0 with user1 as cohost, through the API
 *
 * @param page - Any page; its request context is used to call the API
 * @param startsInMs - How long from now the tournament starts (default: a week)
 * @returns the new tournament's id and its unique name
 */
async function createTournament(page: Page, startsInMs = 7 * 24 * 60 * 60 * 1000) {
  const name = `E2E Tournament ${Math.floor(Math.random() * 1_000_000_000)}`;
  const res = await page.request.post("/api/tournament/create", {
    data: {
      auth: host,
      payload: {
        tournamentName: name,
        description: "A tournament for testing",
        rules: "Play fair",
        coHost: coHost.username,
        invited: [],
        roundRobin: true,
        bracket: false,
        bannedWords: [],
        kickOut: false,
        roundCount: 3,
        gameRoundCount: 10,
        capacity: 8,
        date: new Date(Date.now() + startsInMs).toISOString(),
      },
    },
  });
  expect(res.ok()).toBe(true);
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  createdTournaments.push(tournamentId);
  return { tournamentId, name };
}

/**
 * Goes to a page without reloading, so the user stays logged in (`page.goto`
 * reloads the app, which logs the user out)
 */
async function navigateInApp(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** Logs in, opens the tournaments page, and clicks a tournament's link */
async function clickTournamentLink(
  page: Page,
  user: { username: string; password: string },
  name: string,
) {
  await logInUser(page, user.username, user.password);
  await navigateInApp(page, "/tournaments");
  await page.getByRole("link", { name: `A tournament: ${name}` }).click();
}

/**
 * Logs in as the host or cohost, clicks a tournament's link, which opens its
 * lobby, and opens the edit page with the lobby's Edit Tournament button
 */
async function openEditPage(
  page: Page,
  user: { username: string; password: string },
  tournamentId: string,
  name: string,
) {
  await clickTournamentLink(page, user, name);
  await page.waitForURL(`/tournament/${tournamentId}`);
  await page.getByRole("button", { name: `Edit ${name}` }).click({ timeout: 15_000 });
  await page.waitForURL(`/tournament/${tournamentId}/edit`);
}

test.describe("Clicking a tournament under All tournaments", () => {
  test("takes the host to the lobby, where Edit Tournament opens the edit page", async ({
    page,
  }) => {
    const { tournamentId, name } = await createTournament(page);
    await openEditPage(page, host, tournamentId, name);
    await expect(page.getByRole("heading", { name: "Edit Tournament" })).toBeVisible();
    await expect(page.getByLabel("Tournament name:")).toHaveValue(name);
  });

  test("takes the cohost to the lobby, where Edit Tournament opens the edit page", async ({
    page,
  }) => {
    const { tournamentId, name } = await createTournament(page);
    await openEditPage(page, coHost, tournamentId, name);
    await expect(page.getByRole("heading", { name: "Edit Tournament" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete Tournament" })).toBeVisible();
  });

  test("takes a player who isn't the host or cohost to the lobby", async ({ page }) => {
    const { tournamentId, name } = await createTournament(page);
    await clickTournamentLink(page, player, name);
    await page.waitForURL(`/tournament/${tournamentId}`);
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Edit Tournament" })).not.toBeVisible();
    await expect(page.getByRole("button", { name: "Delete Tournament" })).not.toBeVisible();
    await expect(page.getByRole("button", { name: `Edit ${name}` })).toHaveCount(0);
  });

  test("takes the host to the live lobby once the tournament has started", async ({ page }) => {
    const { tournamentId, name } = await createTournament(page, 2000);
    await page.waitForTimeout(2500);
    await clickTournamentLink(page, host, name);
    await page.waitForURL(`/tournament/${tournamentId}/live`);
    await expect(page.getByRole("heading", { name: `${name}: Live Lobby` })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("heading", { name: "Edit Tournament" })).not.toBeVisible();
  });

  test("sends a player who opens the edit page directly to the lobby", async ({ page }) => {
    const { tournamentId, name } = await createTournament(page);
    await logInUser(page, player.username, player.password);
    await navigateInApp(page, `/tournament/${tournamentId}/edit`);
    await page.waitForURL(`/tournament/${tournamentId}`);
    await expect(page.getByRole("heading", { name })).toBeVisible();
  });
});

test.describe("The edit tournament page", () => {
  test("saves changed settings", async ({ page }) => {
    const { tournamentId, name } = await createTournament(page);
    await openEditPage(page, host, tournamentId, name);

    const renamed = `${name} (renamed)`;
    await page.getByLabel("Tournament name:").fill(renamed);
    await page.getByLabel("Board game rounds per game:").selectOption("15");
    await page.getByLabel("Number of rounds:").fill("5");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Changes saved")).toBeVisible();

    await page.getByRole("link", { name: "View the lobby" }).click();
    await page.waitForURL(`/tournament/${tournamentId}`);
    await expect(page.getByRole("heading", { name: renamed })).toBeVisible();
    await expect(page.getByText("Board game rounds per game: 15")).toBeVisible();
    await expect(page.getByText("Rounds: 5")).toBeVisible();
  });

  test("asks before deleting, and Cancel keeps the tournament", async ({ page }) => {
    const { tournamentId, name } = await createTournament(page);
    await openEditPage(page, coHost, tournamentId, name);

    await page.getByRole("button", { name: "Delete Tournament" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveText(new RegExp(`Are you sure you want to delete ${name}\\?`));
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).not.toBeVisible();

    await navigateInApp(page, "/tournaments");
    await expect(page.getByRole("link", { name: `A tournament: ${name}` })).toBeVisible();
  });

  test("deletes the tournament after Delete is confirmed", async ({ page }) => {
    const { tournamentId, name } = await createTournament(page);
    await openEditPage(page, host, tournamentId, name);

    await page.getByRole("button", { name: "Delete Tournament" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await page.waitForURL("/tournaments");
    await expect(page.getByRole("link", { name: `A tournament: ${name}` })).not.toBeVisible();

    const res = await page.request.get(`/api/tournament/${tournamentId}`);
    expect(res.status()).toBe(404);
  });
});
