import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { deleteTournaments, logInUser } from "./testUtils.ts";

const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const player = { username: "user2", password: "pwd2222" };
const other = { username: "user3", password: "pwd3333" };
const third = { username: "user4", password: "pwd4444" };

/** Tournaments made by the current test, deleted after it finishes */
let createdTournaments: string[] = [];

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, host, createdTournaments);
  createdTournaments = [];
  for (const auth of [player, other, third]) {
    await request.post("/api/notification/clear", { data: { auth, payload: {} } });
  }
});

/** Creates a tournament hosted by user0 with user1 as cohost, through the API */
async function createTournament(
  request: APIRequestContext,
  capacity = 8,
  startsInMs = 7 * 24 * 60 * 60 * 1000,
  changes: object = {},
) {
  const name = `Lobby ${Math.floor(Math.random() * 1_000_000_000)}`;
  const res = await request.post("/api/tournament/create", {
    data: {
      auth: host,
      payload: {
        tournamentName: name,
        description: "A lobby test",
        rules: "Be nice",
        coHost: coHost.username,
        invited: [],
        roundRobin: true,
        bracket: false,
        bannedWords: ["boo"],
        kickOut: false,
        roundCount: 3,
        gameRoundCount: 10,
        capacity,
        date: new Date(Date.now() + startsInMs).toISOString(),
        ...changes,
      },
    },
  });
  expect(res.ok()).toBe(true);
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  createdTournaments.push(tournamentId);
  return { tournamentId, name };
}

/** Posts to a tournament route through the API, as a user */
async function lobbyPost(
  request: APIRequestContext,
  path: string,
  auth: object,
  payload: object = {},
) {
  const res = await request.post(`/api/tournament/${path}`, { data: { auth, payload } });
  expect(res.ok()).toBe(true);
}

/** Sends a player a direct invite link, through the API */
const invite = (request: APIRequestContext, tournamentId: string, username: string) =>
  lobbyPost(request, "invite/create", host, {
    tournamentId,
    audience: { kind: "user", username },
  });

const side = (page: Page) => page.getByRole("complementary", { name: "Contestants and waitlist" });
const card = (page: Page, name: string) => side(page).getByRole("region", { name });
const row = (page: Page, cardName: string, username: string) =>
  card(page, cardName)
    .getByRole("listitem")
    .filter({ hasText: `@${username}` });

/**
 * Logs in and opens a tournament's lobby without reloading the app, then waits
 * for the lobby to load (the dev database can be slow)
 */
async function openLobby(page: Page, user: typeof host, tournamentId: string) {
  await logInUser(page, user.username, user.password);
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/tournament/${tournamentId}`);
  await expect(side(page)).toBeVisible({ timeout: 15_000 });
}

test.describe("The tournament lobby", () => {
  test("shows the details, and the invite tools only to hosts", async ({ page, request }) => {
    const { tournamentId, name } = await createTournament(request);
    await openLobby(page, player, tournamentId);

    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    // Hosts are shown by their display names
    const displayOf = async (username: string) =>
      ((await (await request.get(`/api/user/${username}`)).json()) as { display: string }).display;
    await expect(
      page.getByText(
        `Hosted by ${await displayOf(host.username)} with ${await displayOf(coHost.username)}`,
      ),
    ).toBeVisible();
    await expect(page.getByText("Banned words: boo")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Rules" })).toBeVisible();
    await expect(page.getByLabel("Invite by username")).toHaveCount(0);

    const hostPage = await page.context().browser()!.newPage();
    await openLobby(hostPage, coHost, tournamentId);
    await expect(hostPage.getByLabel("Invite by username")).toBeVisible();
    await expect(hostPage.getByRole("button", { name: "Send invites" })).toBeDisabled();
    await hostPage.close();
  });

  test("shows the Edit Tournament button only to the host and cohost", async ({
    page,
    request,
  }) => {
    const { tournamentId, name } = await createTournament(request);
    const editButton = (on: Page) => on.getByRole("button", { name: `Edit ${name}` });

    await openLobby(page, player, tournamentId);
    await expect(editButton(page)).toHaveCount(0);

    for (const organizer of [host, coHost]) {
      const organizerPage = await page.context().browser()!.newPage();
      await openLobby(organizerPage, organizer, tournamentId);
      await editButton(organizerPage).click();
      await expect(organizerPage).toHaveURL(`/tournament/${tournamentId}/edit`);
      await organizerPage.close();
    }
  });

  test("hides the Edit Tournament button once the lineup locks", async ({ page, request }) => {
    const { tournamentId, name } = await createTournament(request, 4, 10 * 60 * 1000);
    await openLobby(page, host, tournamentId);
    await expect(page.getByRole("button", { name: `Edit ${name}` })).toHaveCount(0);
  });

  test("lets an invited player join and leave", async ({ page, request }) => {
    const { tournamentId, name } = await createTournament(request);
    await invite(request, tournamentId, player.username);
    await openLobby(page, player, tournamentId);

    await expect(card(page, "Waitlist").getByRole("button")).toHaveCount(0);
    await card(page, "Contestants").getByRole("button", { name: "Join Tournament" }).click();
    await expect(row(page, "Contestants", player.username)).toBeVisible();

    // Leaving asks first; cancelling keeps them in
    await card(page, "Contestants")
      .getByRole("button", { name: `Leave ${name}` })
      .click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(row(page, "Contestants", player.username)).toBeVisible();
    await card(page, "Contestants")
      .getByRole("button", { name: `Leave ${name}` })
      .click();
    await page.getByRole("dialog").getByRole("button", { name: "Leave Tournament" }).click();
    await expect(row(page, "Contestants", player.username)).toHaveCount(0);
    // The invite was used, so the way back in is to ask
    await expect(
      card(page, "Contestants").getByRole("button", { name: "Request to Join" }),
    ).toBeVisible();
  });

  test("lets a host accept a request, and the player is notified", async ({ page, request }) => {
    const { tournamentId, name } = await createTournament(request);
    await lobbyPost(request, `${tournamentId}/request`, other);
    await openLobby(page, host, tournamentId);

    const requestRow = row(page, "Requests to join", other.username);
    await requestRow.getByRole("button", { name: /^Accept .*'s request$/ }).click();
    await expect(row(page, "Contestants", other.username)).toBeVisible();
    await expect(card(page, "Requests to join")).toHaveCount(0);

    const res = await request.post("/api/notification/list", {
      data: { auth: other, payload: {} },
    });
    expect(await res.json()).toEqual([
      expect.objectContaining({ kind: "tournamentAccepted", tournamentName: name }),
    ]);
  });

  test("opens the waitlist once the tournament is full", async ({ page, request }) => {
    const { tournamentId } = await createTournament(request, 2);
    for (const user of [player, other]) {
      await invite(request, tournamentId, user.username);
      await lobbyPost(request, `${tournamentId}/join`, user);
    }

    await openLobby(page, third, tournamentId);
    await expect(card(page, "Contestants").getByRole("button")).toHaveCount(0);
    await card(page, "Waitlist").getByRole("button", { name: "Join Waitlist" }).click();
    await expect(row(page, "Waitlist", third.username)).toBeVisible();
    await expect(
      card(page, "Waitlist").getByRole("button", { name: "Leave Waitlist" }),
    ).toBeVisible();

    // The host can't move anyone in while it's full, but can remove them
    const hostPage = await page.context().browser()!.newPage();
    await openLobby(hostPage, host, tournamentId);
    const waiting = row(hostPage, "Waitlist", third.username);
    await expect(waiting.getByRole("button", { name: /^Move .* to contestants$/ })).toBeDisabled();
    await waiting.getByRole("button", { name: /^Remove .* from the waitlist$/ }).click();
    await expect(row(hostPage, "Waitlist", third.username)).toHaveCount(0);
    await hostPage.close();
  });

  test("sends visitors to the live lobby once the tournament has started", async ({
    page,
    request,
  }) => {
    const { tournamentId, name } = await createTournament(request, 8, 2000);
    await page.waitForTimeout(2500);
    await logInUser(page, player.username, player.password);
    await page.evaluate((to) => {
      window.history.pushState({}, "", to);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, `/tournament/${tournamentId}`);

    await expect(page).toHaveURL(`/tournament/${tournamentId}/live`, { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: `${name}: Live Lobby` })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("stays in the waiting room before the tournament starts", async ({ page, request }) => {
    const { tournamentId } = await createTournament(request);
    await openLobby(page, player, tournamentId);
    await expect(page).toHaveURL(`/tournament/${tournamentId}`);
    await expect(page.getByRole("link", { name: "View Live Lobby" })).toHaveCount(0);
  });

  test("fills the open spots with bots once the tournament is about to begin", async ({
    page,
    request,
  }) => {
    // Starts in 10 minutes, inside the 15-minute lock window
    const { tournamentId } = await createTournament(request, 3, 10 * 60 * 1000);
    await openLobby(page, player, tournamentId);

    await expect(
      side(page).getByText("This tournament is about to begin, so the lineup is final."),
    ).toBeVisible();
    await expect(card(page, "Contestants")).toContainText("3/3");
    await expect(card(page, "Contestants").getByText("Bot 3")).toBeVisible();
    await expect(page.getByText("Players: 3/3 (3 AI bots)")).toBeVisible();
    // Nobody can join or leave a locked lineup; the leaderboard still opens
    await expect(side(page).getByRole("button", { name: /Join|Leave|Request/ })).toHaveCount(0);
    await expect(side(page).getByRole("button", { name: /^Full leaderboard for / })).toBeVisible();
    await expect(page.getByRole("link", { name: "View Live Lobby" })).toHaveCount(0);
  });

  test("sends hosts to the lobby, not the edit page, once it is about to begin", async ({
    page,
    request,
  }) => {
    const { tournamentId, name } = await createTournament(request, 4, 10 * 60 * 1000);
    await logInUser(page, host.username, host.password);
    await page.getByRole("link", { name: "Tournaments" }).click();
    await page.getByRole("link", { name: `A tournament: ${name}` }).click({ timeout: 15_000 });
    await expect(page).toHaveURL(`/tournament/${tournamentId}`);
    await expect(side(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByLabel("Invite by username")).toHaveCount(0);

    // Going to the edit page directly lands in the lobby too
    await page.evaluate((to) => {
      window.history.pushState({}, "", to);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, `/tournament/${tournamentId}/edit`);
    await expect(page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
  });

  test("shows defaults for a tournament without rules or banned words", async ({
    page,
    request,
  }) => {
    const { tournamentId } = await createTournament(request, 8, undefined, {
      rules: "",
      bannedWords: [],
    });
    await openLobby(page, player, tournamentId);
    await expect(page.getByText("Banned words: None")).toBeVisible();
    await expect(page.getByText("No rules.")).toBeVisible();
    await expect(page.getByText("No participants yet.")).toBeVisible();
    await expect(card(page, "Contestants").getByText("No contestants yet.")).toBeVisible();
    await expect(card(page, "Waitlist").getByText("Nobody is waiting.")).toBeVisible();
  });

  test("lets a player ask to join, and a host decline them", async ({ page, request }) => {
    const { tournamentId } = await createTournament(request);
    await openLobby(page, other, tournamentId);
    await card(page, "Contestants").getByRole("button", { name: "Request to Join" }).click();
    await expect(
      card(page, "Contestants").getByText("Your request to join is waiting for a host."),
    ).toBeVisible();
    await expect(card(page, "Contestants").getByRole("button")).toHaveCount(0);
    // Only hosts see requests on the side
    await expect(card(page, "Requests to join")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Asked to join" })).toBeVisible();

    const hostPage = await page.context().browser()!.newPage();
    await openLobby(hostPage, host, tournamentId);
    await row(hostPage, "Requests to join", other.username)
      .getByRole("button", { name: /^Decline .*'s request$/ })
      .click();
    await expect(card(hostPage, "Requests to join")).toHaveCount(0);
    await expect(hostPage.getByRole("heading", { name: "Asked to join" })).toHaveCount(0);
    await hostPage.close();

    const res = await request.post("/api/notification/list", {
      data: { auth: other, payload: {} },
    });
    expect(await res.json()).toEqual([
      expect.objectContaining({ kind: "tournamentRequestDeclined" }),
    ]);
  });

  test("lets a host move a waitlisted player in once a spot opens", async ({ page, request }) => {
    const { tournamentId } = await createTournament(request, 2);
    for (const user of [player, other]) {
      await invite(request, tournamentId, user.username);
      await lobbyPost(request, `${tournamentId}/join`, user);
    }
    await lobbyPost(request, `${tournamentId}/waitlist`, third);
    await lobbyPost(request, `${tournamentId}/leave`, player);

    await openLobby(page, coHost, tournamentId);
    const move = row(page, "Waitlist", third.username).getByRole("button", {
      name: /^Move .* to contestants$/,
    });
    await expect(move).toBeEnabled();
    await move.click();
    await expect(row(page, "Contestants", third.username)).toBeVisible();
    await expect(card(page, "Waitlist").getByText("Nobody is waiting.")).toBeVisible();
  });

  test("lets a waitlisted player leave the waitlist", async ({ page, request }) => {
    const { tournamentId } = await createTournament(request, 2);
    for (const user of [player, other]) {
      await invite(request, tournamentId, user.username);
      await lobbyPost(request, `${tournamentId}/join`, user);
    }
    await lobbyPost(request, `${tournamentId}/waitlist`, third);

    await openLobby(page, third, tournamentId);
    await card(page, "Waitlist").getByRole("button", { name: "Leave Waitlist" }).click();
    await expect(row(page, "Waitlist", third.username)).toHaveCount(0);
    // The waitlist stays open, so they can join it again
    await expect(
      card(page, "Waitlist").getByRole("button", { name: "Join Waitlist" }),
    ).toBeVisible();
  });

  test("lets a host invite a player from the lobby", async ({ page, request }) => {
    const { tournamentId } = await createTournament(request);
    await openLobby(page, host, tournamentId);

    await page.getByLabel("Invite by username").fill(player.username);
    await page
      .getByRole("region", { name: "Invite players" })
      .getByRole("button", { name: "Invite", exact: true })
      .first()
      .click();
    await expect(page.getByRole("button", { name: /^Uninvite / })).toBeVisible();
    await page.getByRole("button", { name: "Send invites" }).click();
    await expect(page.getByText("Invites were sent in your chats.")).toBeVisible({
      timeout: 15_000,
    });

    // The player is listed as invited, and can now join with the link
    await expect(page.getByRole("heading", { name: "Invited", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Uninvite / })).toHaveCount(0);
    const res = await request.post(`/api/tournament/${tournamentId}/invited`, {
      data: { auth: player, payload: {} },
    });
    expect(await res.json()).toEqual({ hasInvite: true });
  });
});
