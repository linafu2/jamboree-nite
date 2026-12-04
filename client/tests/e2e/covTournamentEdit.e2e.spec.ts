import { test, expect, type Browser } from "@playwright/test";
import {
  type Made,
  type Player,
  cleanUp,
  closePlayers,
  createTournament,
  failRoute,
  localDate,
  moveStart,
  open,
  post,
  signUp,
  skipBrowserValidation,
  unique,
} from "./covTournamentHelpers.ts";

let made: Made = { tournaments: [], groups: [] };
let players: Player[] = [];

test.afterEach(async ({ request }) => {
  await cleanUp(request, made);
  made = { tournaments: [], groups: [] };
  await closePlayers(players);
  players = [];
});

/** Signs up a player and remembers to close them */
async function newUser(browser: Browser, options: Parameters<typeof signUp>[1] = {}) {
  const player = await signUp(browser, options);
  players.push(player);
  return player;
}

const errorText = (player: Player) => player.page.locator("p.error-message");
const save = (player: Player) => player.page.getByRole("button", { name: "Save Changes" });

test.describe("Editing a tournament", () => {
  test("explains problems with the settings, and with saving them", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const { page } = host;
    const { tournamentId, name } = await createTournament(request, made, host);
    await open(page, `/tournament/${tournamentId}/edit`);
    await expect(page.getByLabel("Tournament name:")).toHaveValue(name);
    await skipBrowserValidation(page);

    await page.getByLabel("Tournament name:").fill("   ");
    await save(host).click();
    await expect(errorText(host)).toHaveText("Give the tournament a name");

    await page.getByLabel("Tournament name:").fill(`${name} again`);
    await page.getByLabel("Select time:").fill(localDate(-1));
    await save(host).click();
    await expect(errorText(host)).toHaveText("The tournament must be in the future");
    await page.getByLabel("Select time:").fill(localDate(9));

    // The server turns the change down
    await failRoute(page, `**/api/tournament/${tournamentId}/edit`, "Edits are paused");
    await save(host).click();
    await expect(errorText(host)).toHaveText("Error: Edits are paused");
    await page.unroute(`**/api/tournament/${tournamentId}/edit`);

    // The next try works, and the old error goes away
    await save(host).click();
    await expect(page.getByText("Changes saved")).toBeVisible();
    await expect(errorText(host)).toHaveCount(0);

    // A mistake after saving hides the saved message
    await page.getByLabel("Number of rounds:").fill("0");
    await save(host).click();
    await expect(errorText(host)).toContainText("Number of rounds must be a whole number");
    await expect(page.getByText("Changes saved")).toHaveCount(0);
  });

  test("shows why a tournament could not be deleted", async ({ browser, request }) => {
    const host = await newUser(browser);
    const { page } = host;
    const { tournamentId, name } = await createTournament(request, made, host);
    await open(page, `/tournament/${tournamentId}/edit`);

    await failRoute(page, `**/api/tournament/${tournamentId}/delete`, "Deleting is paused");
    await page.getByRole("button", { name: "Delete Tournament" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(errorText(host)).toHaveText("Error: Deleting is paused");
    await expect(page).toHaveURL(`/tournament/${tournamentId}/edit`);
    await expect(page.getByLabel("Tournament name:")).toHaveValue(name);
  });

  test("says when the tournament to edit does not exist", async ({ browser }) => {
    const host = await newUser(browser);
    await open(host.page, `/tournament/not-a-tournament-${unique()}/edit`);
    await expect(host.page.getByText("Error: Error: Tournament not found")).toBeVisible();
  });
});

test.describe("Time zones the form does not offer", () => {
  test("make the host choose one, and edit in Eastern time", async ({ browser, request }) => {
    const host = await newUser(browser, { timezoneId: "Pacific/Auckland" });
    const { page } = host;

    await open(page, "/tournament/new");
    await expect(page.getByLabel("Time zone:")).toHaveValue("");
    await skipBrowserValidation(page);
    await page.getByLabel("Tournament name:").fill(`Zones ${unique()}`);
    await page.getByLabel("Number of rounds:").fill("2");
    await page.getByLabel("Capacity:").fill("4");
    await page.getByLabel("Select time:").fill(localDate(10));
    await page.getByRole("button", { name: "Create Tournament" }).click();
    await expect(errorText(host)).toHaveText("Select a time zone");

    const { tournamentId } = await createTournament(request, made, host);
    await open(page, `/tournament/${tournamentId}/edit`);
    await expect(page.getByLabel("Tournament name:")).toBeVisible();
    await expect(page.getByLabel("Time zone:")).toHaveValue("America/New_York");
  });
});

test.describe("Opening a tournament invite link", () => {
  test("goes to the live lobby when the tournament has already started", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId, name } = await createTournament(request, made, host);
    const res = await post(request, "tournament/invite/create", host.auth, {
      tournamentId,
      audience: { kind: "user", username: player.username },
    });
    const { inviteId } = (await res.json()) as { inviteId: string };
    await moveStart(request, host, tournamentId, name, {});

    await open(player.page, `/tournament/invite/${inviteId}`);
    await expect(player.page).toHaveURL(`/tournament/${tournamentId}/live`, { timeout: 15_000 });
    await expect(player.page.getByRole("heading", { name: `${name}: Live Lobby` })).toBeVisible();
  });

  test("says when the link does not exist", async ({ browser }) => {
    const player = await newUser(browser);
    await open(player.page, `/tournament/invite/not-an-invite-${unique()}`);
    await expect(player.page.getByRole("heading", { name: "Tournament invite" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(player.page.locator("p.chatError")).toBeVisible();
  });
});
