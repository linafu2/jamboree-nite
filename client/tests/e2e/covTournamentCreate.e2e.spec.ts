import { test, expect, type Page } from "@playwright/test";
import { befriend } from "./testUtils.ts";
import {
  type Made,
  type Player,
  cleanUp,
  closePlayers,
  createGroup,
  createTournament,
  failRoute,
  findTournamentIds,
  localDate,
  open,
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
async function newUser(browser: Parameters<typeof signUp>[0]) {
  const player = await signUp(browser);
  players.push(player);
  return player;
}

/** Opens the host-a-tournament form */
async function openForm(page: Page) {
  await open(page, "/tournament/new");
  await expect(page.getByRole("heading", { name: "Host a Tournament" })).toBeVisible();
  await skipBrowserValidation(page);
}

const yesNo = (page: Page, legend: string, answer: "Y" | "N") =>
  page.getByRole("group", { name: legend }).getByLabel(answer, { exact: true });
const errorText = (page: Page) => page.locator("p.error-message");
const create = (page: Page) => page.getByRole("button", { name: "Create Tournament" });
/** The Invite button beside the invite-by-username box */
const inviteButton = (page: Page) =>
  page.locator(".inviteRow").getByRole("button", { name: "Invite", exact: true });

/** Fills the fields every valid tournament needs, apart from the name */
async function fillBasics(page: Page) {
  await page.getByLabel("Number of rounds:").fill("2");
  await page.getByLabel("Capacity:").fill("6");
  await page.getByLabel("Select time:").fill(localDate(10));
  await page.getByLabel("Time zone:").selectOption("UTC");
}

test.describe("Hosting a tournament: the form", () => {
  test("explains each problem with the settings before creating anything", async ({ browser }) => {
    const host = await newUser(browser);
    const { page } = host;
    await openForm(page);

    await create(page).click();
    await expect(errorText(page)).toHaveText("Give the tournament a name");

    await page.getByLabel("Tournament name:").fill(`Rules ${unique()}`);
    await yesNo(page, "Cohost?", "Y").check();
    await create(page).click();
    await expect(errorText(page)).toHaveText("Choose a cohost, or select N for cohost");
    await yesNo(page, "Cohost?", "N").check();

    // A kick-out needs a limit, and a limit must be in range
    await yesNo(page, "Kick out after limit?", "Y").check();
    await create(page).click();
    await expect(errorText(page)).toContainText("Banned word limit must be a whole number");
    await page.getByLabel("Banned word limit:").fill("0");
    await create(page).click();
    await expect(errorText(page)).toContainText("Banned word limit must be a whole number");
    await page.getByLabel("Banned word limit:").fill("2.5");
    await create(page).click();
    await expect(errorText(page)).toContainText("Banned word limit must be a whole number");
    await page.getByLabel("Banned word limit:").fill("3");

    await create(page).click();
    await expect(errorText(page)).toContainText("Number of rounds must be a whole number");
    await page.getByLabel("Number of rounds:").fill("11");
    await create(page).click();
    await expect(errorText(page)).toContainText("Number of rounds must be a whole number");
    await page.getByLabel("Number of rounds:").fill("2");

    await create(page).click();
    await expect(errorText(page)).toContainText("Capacity must be a whole number");
    await page.getByLabel("Capacity:").fill("1");
    await create(page).click();
    await expect(errorText(page)).toContainText("Capacity must be a whole number");
    await page.getByLabel("Capacity:").fill("101");
    await create(page).click();
    await expect(errorText(page)).toContainText("Capacity must be a whole number");
    await page.getByLabel("Capacity:").fill("4");

    await create(page).click();
    await expect(errorText(page)).toHaveText("Select a time for the tournament");

    await page.getByLabel("Select time:").fill(localDate(10));
    await page.getByLabel("Time zone:").selectOption("");
    await create(page).click();
    await expect(errorText(page)).toHaveText("Select a time zone");

    await page.getByLabel("Time zone:").selectOption("Asia/Tokyo");
    await page.getByLabel("Select time:").fill(localDate(0));
    await create(page).click();
    await expect(errorText(page)).toHaveText("The tournament must be after today");
  });

  test("keeps a list of banned words, ignoring blanks and repeats", async ({ browser }) => {
    const host = await newUser(browser);
    const { page } = host;
    await openForm(page);

    const words = page.getByLabel("Add banned words:");
    await words.fill("   ");
    await words.press("Enter");
    await expect(page.getByRole("list").filter({ hasText: "✕" })).toHaveCount(0);

    for (const word of ["spam", "SPAM", "rude"]) {
      await words.fill(word);
      await words.press("Enter");
    }
    await expect(words).toHaveValue("");
    await expect(page.getByRole("button", { name: /^Remove banned word/ })).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Remove banned word spam" })).toBeVisible();

    await page.getByRole("button", { name: "Remove banned word spam" }).click();
    await expect(page.getByRole("button", { name: /^Remove banned word/ })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Remove banned word rude" })).toBeVisible();
  });

  test("picks, replaces, and forgets a cohost", async ({ browser }) => {
    const host = await newUser(browser);
    const cohost = await newUser(browser);
    const { page } = host;
    await openForm(page);

    await yesNo(page, "Cohost?", "Y").check();
    const search = page.getByLabel("Search for a cohost by username");
    // Typing is not searching, and neither is an empty search
    await search.pressSequentially("ab");
    await expect(errorText(page)).toHaveCount(0);
    await search.fill("");
    await search.press("Enter");
    await expect(errorText(page)).toHaveCount(0);

    await search.fill(`nobody_${unique()}`);
    await search.press("Enter");
    await expect(errorText(page)).toContainText("No player found with username");

    // The host can't be their own cohost
    await search.fill(host.username);
    await search.press("Enter");
    await page.getByRole("button", { name: "Choose" }).click();
    await expect(errorText(page)).toHaveText("You are already the host");

    await search.fill(cohost.username);
    await search.press("Enter");
    await page.getByRole("button", { name: "Choose" }).click();
    await expect(page.getByText(`Cohost: `)).toContainText(`@${cohost.username}`);
    await expect(errorText(page)).toHaveCount(0);

    // Removing the cohost brings the search back; saying No forgets it too
    await page.getByRole("button", { name: "Remove cohost" }).click();
    await expect(search).toBeVisible();
    await search.fill(cohost.username);
    await search.press("Enter");
    await page.getByRole("button", { name: "Choose" }).click();
    await expect(page.getByRole("button", { name: "Remove cohost" })).toBeVisible();
    await yesNo(page, "Cohost?", "N").check();
    await expect(page.getByRole("button", { name: "Remove cohost" })).toHaveCount(0);
    await expect(search).toHaveCount(0);
  });

  test("shows empty friend and group lists, and invites by username", async ({ browser }) => {
    const host = await newUser(browser);
    const other = await newUser(browser);
    const { page } = host;
    await openForm(page);

    await page.getByRole("button", { name: "Friends" }).click();
    await expect(page.getByText("You don't have any friends to invite yet.")).toBeVisible();
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    await expect(page.getByText("You aren't in any group chats yet.")).toBeVisible();
    await page.getByRole("button", { name: "Friends" }).click();
    await expect(page.getByText("You don't have any friends to invite yet.")).toHaveCount(0);
    // The groups are only loaded the first time
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    await expect(page.getByText("You aren't in any group chats yet.")).toHaveCount(0);
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    await expect(page.getByText("You aren't in any group chats yet.")).toBeVisible();

    await expect(page.getByText("No players invited yet.")).toBeVisible();
    // Nothing typed yet
    await inviteButton(page).click();
    await expect(page.getByText("No players invited yet.")).toBeVisible();

    await page.getByLabel("Invite by username").fill(`nobody_${unique()}`);
    await inviteButton(page).click();
    await expect(errorText(page)).toContainText("No player found with username");

    await page.getByLabel("Invite by username").fill(host.username);
    await page.getByLabel("Invite by username").press("Enter");
    await page
      .getByRole("listitem")
      .filter({ hasText: `@${host.username}` })
      .getByRole("button", { name: "Invite" })
      .click();
    await expect(errorText(page)).toHaveText("You don't need to invite yourself");

    // Invite by pressing Enter and picking the result
    await page.getByLabel("Invite by username").fill(other.username);
    await page.getByLabel("Invite by username").press("Enter");
    const found = page.getByRole("listitem").filter({ hasText: `@${other.username}` });
    await found.getByRole("button", { name: "Invite" }).click();
    await expect(found.getByRole("button", { name: "Invited ✓" })).toBeDisabled();
    await expect(errorText(page)).toHaveCount(0);
    await expect(page.getByLabel(`invited`)).toHaveCount(1);

    // Inviting the same player again by username changes nothing
    await page.getByLabel("Invite by username").fill(other.username);
    await inviteButton(page).click();
    await expect(page.getByLabel("invited")).toHaveCount(1);

    await page.getByRole("button", { name: /^Uninvite/ }).click();
    await expect(page.getByText("No players invited yet.")).toBeVisible();
  });
});

test.describe("Hosting a tournament: creating it", () => {
  test("creates it with a cohost and settings, then opens its lobby", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const cohost = await newUser(browser);
    const { page } = host;
    await openForm(page);

    const name = `Created ${unique()}`;
    await page.getByLabel("Tournament name:").fill(name);
    await yesNo(page, "Cohost?", "Y").check();
    await page.getByLabel("Search for a cohost by username").fill(cohost.username);
    await page.getByLabel("Search for a cohost by username").press("Enter");
    await page.getByRole("button", { name: "Choose" }).click();

    await page.getByLabel("Add banned words:").fill("heck");
    await page.getByLabel("Add banned words:").press("Enter");
    await page.getByLabel("Banned word limit:").fill("3");
    await yesNo(page, "Kick out after limit?", "Y").check();
    await yesNo(page, "Round robin?", "Y").check();
    await yesNo(page, "Bracket?", "Y").check();
    await page.getByLabel("Board game rounds per game:").selectOption("15");
    await page.getByLabel("Tournament description:").fill("Made in the form");
    await page.getByLabel("Tournament rules:").fill("No peeking");
    await fillBasics(page);

    // The server has its own rules, which it explains
    await create(page).click();
    await expect(errorText(page)).toContainText("needs at least 5 rounds");
    await page.getByLabel("Number of rounds:").fill("5");
    await create(page).click();
    await page.waitForURL(/\/tournament\/(?!new)[^/]+$/);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    for (const text of [
      "Format: Round robin, then bracket",
      "Rounds: 5",
      "Board game rounds per game: 15",
      "Banned words: heck",
      "Banned word limit: 3, then players are kicked out",
      "No peeking",
      "Made in the form",
    ]) {
      await expect(page.getByText(text)).toBeVisible();
    }
    await expect(page.getByRole("link", { name: cohost.username }).first()).toBeAttached();

    const [tournamentId] = await findTournamentIds(request, name);
    made.tournaments.push({ auth: host.auth, id: tournamentId });
    expect(tournamentId).toBeTruthy();
  });

  test("tells the host which friends and groups could not be invited", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const friend = await newUser(browser);
    const stranger = await newUser(browser);
    const mate = await newUser(browser);
    await befriend(host, friend);
    await befriend(host, mate);
    const group = await createGroup(request, made, host, [mate]);
    const { page } = host;
    await openForm(page);

    const name = `Notices ${unique()}`;
    await page.getByLabel("Tournament name:").fill(name);
    await fillBasics(page);

    // Friends are listed to pick from; a stranger is found by username
    await page.getByRole("button", { name: "Friends" }).click();
    await page
      .getByRole("listitem")
      .filter({ hasText: `@${friend.username}` })
      .getByRole("button", { name: "Invite" })
      .click();
    await page.getByLabel("Invite by username").fill(stranger.username);
    await inviteButton(page).click();
    await expect(page.getByRole("list").filter({ hasText: stranger.username })).toBeVisible();

    // The group's only other member can't be invited twice over
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    const groupRow = page.getByRole("listitem").filter({ hasText: group.name });
    await expect(groupRow).toContainText("2 members");
    await groupRow.getByRole("button", { name: "Invite" }).click();
    await expect(groupRow.getByRole("button", { name: "Invited ✓" })).toBeDisabled();
    await expect(page.getByText("Invited groups:")).toBeVisible();

    // The group invite fails on the server, but the others carry on
    await failRoute(page, "**/api/tournament/invite/create", "no invites today");
    await create(page).click();
    await expect(page.getByText(/Tournament created for/)).toBeVisible();
    const notice = page.locator("p.smallAndGray").filter({ hasText: /Tournament created for/ });
    await expect(notice).toContainText("Couldn't message");
    await expect(notice).toContainText("since you aren't friends");
    await expect(notice).toContainText(`Couldn't send an invite to ${group.name}`);
    await expect(notice).not.toContainText("Invites were sent in your chats.");
    await expect(page).toHaveURL(/\/tournament\/new$/);

    const [tournamentId] = await findTournamentIds(request, name);
    made.tournaments.push({ auth: host.auth, id: tournamentId });
  });

  test("says who could not be messaged, and that the others were", async ({ browser, request }) => {
    const host = await newUser(browser);
    const friend = await newUser(browser);
    const stranger = await newUser(browser);
    await befriend(host, friend);
    const { page } = host;
    await openForm(page);

    const name = `Mixed ${unique()}`;
    await page.getByLabel("Tournament name:").fill(name);
    await fillBasics(page);
    for (const user of [friend, stranger]) {
      await page.getByLabel("Invite by username").fill(user.username);
      await inviteButton(page).click();
      await expect(page.getByRole("button", { name: `Uninvite ${user.username}` })).toBeVisible();
    }
    await create(page).click();
    const notice = page.locator("p.smallAndGray").filter({ hasText: /Tournament created for/ });
    await expect(notice).toContainText("Invites were sent in your chats.");
    await expect(notice).toContainText(`Couldn't message ${stranger.username}`);
    await expect(notice).not.toContainText("Couldn't send an invite to");

    const [tournamentId] = await findTournamentIds(request, name);
    made.tournaments.push({ auth: host.auth, id: tournamentId });
  });

  test("sends invite links to friends and groups, then opens the lobby", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const friend = await newUser(browser);
    const mate = await newUser(browser);
    await befriend(host, friend);
    await befriend(host, mate);
    const group = await createGroup(request, made, host, [mate]);
    const { page } = host;
    await openForm(page);

    const name = `Invites ${unique()}`;
    await page.getByLabel("Tournament name:").fill(name);
    await page.getByLabel("Tournament description:").fill("Come play");
    await fillBasics(page);

    await page.getByRole("button", { name: "Friends" }).click();
    await page
      .getByRole("listitem")
      .filter({ hasText: `@${friend.username}` })
      .getByRole("button", { name: "Invite" })
      .click();

    // A group can be invited, taken back, and invited again
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    const groupRow = page.getByRole("listitem").filter({ hasText: group.name });
    await groupRow.getByRole("button", { name: "Invite" }).click();
    await page.getByRole("button", { name: `Uninvite ${group.name}` }).click();
    await expect(groupRow.getByRole("button", { name: "Invite" })).toBeEnabled();
    await groupRow.getByRole("button", { name: "Invite" }).click();

    await create(page).click();
    await page.waitForURL(/\/tournament\/(?!new)[^/]+$/);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();

    const [tournamentId] = await findTournamentIds(request, name);
    made.tournaments.push({ auth: host.auth, id: tournamentId });

    // The friend finds the link in their direct chat with the host
    await open(friend.page, `/chats/${host.username}`);
    await expect(friend.page.getByText("You're invited to Come play!")).toBeVisible({
      timeout: 15_000,
    });
    await expect(friend.page.locator('a[href*="/tournament/invite/"]').first()).toBeAttached();
  });

  test("shows why the server refused to create it", async ({ browser }) => {
    const host = await newUser(browser);
    const { page } = host;
    await openForm(page);
    await page.getByLabel("Tournament name:").fill(`Refused ${unique()}`);
    await fillBasics(page);

    await failRoute(page, "**/api/tournament/create", "Tournaments are closed");
    await create(page).click();
    await expect(errorText(page)).toHaveText("Error: Tournaments are closed");
    await expect(page).toHaveURL(/\/tournament\/new$/);
  });
});

test.describe("The all tournaments page", () => {
  test("lists tournaments, and opens one from its player count", async ({ browser, request }) => {
    const host = await newUser(browser);
    const { page } = host;
    const { tournamentId, name } = await createTournament(request, made, host);
    await open(page, "/tournaments");

    const item = page.getByRole("listitem").filter({ hasText: `A tournament: ${name}` });
    await expect(item).toContainText("0/4 players");
    await item.getByText("0/4 players").click();
    await page.waitForURL(`/tournament/${tournamentId}`);

    await open(page, "/tournaments");
    await page.getByRole("button", { name: "Host Tournament" }).click();
    await page.waitForURL("/tournament/new");

    await open(page, "/tournaments");
    await page.getByRole("link", { name: "Preview award ceremony (dev only)" }).click();
    await page.waitForURL(/\/ceremony$/);
  });

  test("says when tournaments are loading, missing, or failed to load", async ({ browser }) => {
    const host = await newUser(browser);
    const { page } = host;

    await page.route("**/api/tournament/list", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fulfill({ json: [] });
    });
    await open(page, "/tournaments");
    // The home page it came from has its own Loading... messages, so wait until it is gone
    await expect(page.getByRole("heading", { name: "All tournaments" })).toBeVisible();
    await expect(page.getByText("Loading...")).toBeVisible();
    await expect(page.getByText("No tournaments found...")).toBeVisible();

    await page.unroute("**/api/tournament/list");
    await page.route("**/api/tournament/list", (route) => route.fulfill({ status: 500 }));
    await open(page, "/");
    await open(page, "/tournaments");
    await expect(page.getByText(/Error: AxiosError/)).toBeVisible();

    await page.unroute("**/api/tournament/list");
    await failRoute(page, "**/api/tournament/list", "The list is gone", 200);
    await open(page, "/");
    await open(page, "/tournaments");
    await expect(page.getByText("Error: Error: The list is gone")).toBeVisible();
  });
});
