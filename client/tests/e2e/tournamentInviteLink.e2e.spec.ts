import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { deleteTournaments, logInUser } from "./testUtils.ts";

const host = { username: "user0", password: "pwd0000" };
const coPlayer = { username: "user1", password: "pwd1111" };
const player = { username: "user2", password: "pwd2222" };
const other = { username: "user3", password: "pwd3333" };

/** What the current test made, deleted after it finishes */
let createdTournaments: string[] = [];

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, host, createdTournaments);
  createdTournaments = [];
  for (const auth of [host, coPlayer, player, other]) {
    await request.post("/api/notification/clear", { data: { auth, payload: {} } });
  }
});

/** Creates a tournament hosted by user0 a week from now, through the API */
async function createTournament(request: APIRequestContext, capacity: number): Promise<string> {
  const res = await request.post("/api/tournament/create", {
    data: {
      auth: host,
      payload: {
        tournamentName: `Link ${Math.floor(Math.random() * 1_000_000_000)}`,
        description: "Invite link test",
        rules: "",
        invited: [],
        roundRobin: true,
        bracket: false,
        bannedWords: [],
        kickOut: false,
        roundCount: 3,
        gameRoundCount: 10,
        capacity,
        date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    },
  });
  expect(res.ok()).toBe(true);
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  createdTournaments.push(tournamentId);
  return tournamentId;
}

/** Sends a player a direct invite link, through the API, and returns its id */
async function invite(request: APIRequestContext, tournamentId: string, username: string) {
  const res = await request.post("/api/tournament/invite/create", {
    data: { auth: host, payload: { tournamentId, audience: { kind: "user", username } } },
  });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { inviteId: string }).inviteId;
}

/** Goes to a page without reloading the app */
async function open(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

const contestants = (page: Page) => page.getByRole("region", { name: /^Contestants/ });

test.describe("Opening a tournament invite link", () => {
  test("adds the player as a contestant and opens the lobby", async ({ page, request }) => {
    const tournamentId = await createTournament(request, 4);
    const inviteId = await invite(request, tournamentId, player.username);
    await logInUser(page, player.username, player.password);
    await open(page, `/tournament/invite/${inviteId}`);

    await expect(page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
    await expect(page.getByRole("status")).toHaveText("You're in! See you at the tournament.");
    await expect(contestants(page).getByText(`@${player.username}`)).toBeVisible();

    // The server agrees they're a contestant
    const res = await request.get(`/api/tournament/${tournamentId}`);
    const tournament = (await res.json()) as {
      participants: { user: { username: string }; status: string }[];
    };
    expect(
      tournament.participants.find(({ user }) => user.username === player.username)?.status,
    ).toBe("accepted");
  });

  test("puts the player on the waitlist when the tournament is full", async ({ page, request }) => {
    // Two spots, filled by user1 and user3
    const tournamentId = await createTournament(request, 2);
    for (const user of [coPlayer, other]) {
      const first = await invite(request, tournamentId, user.username);
      const join = await request.post("/api/tournament/invite/join", {
        data: { auth: user, payload: { inviteId: first } },
      });
      expect(join.ok(), await join.text()).toBe(true);
    }
    const inviteId = await invite(request, tournamentId, player.username);

    await logInUser(page, player.username, player.password);
    await open(page, `/tournament/invite/${inviteId}`);
    await expect(page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
    await expect(page.getByRole("status")).toHaveText(
      "The tournament is full, so you're on the waitlist.",
    );
  });

  test("opens the lobby again for a player who already used it", async ({ page, request }) => {
    const tournamentId = await createTournament(request, 4);
    const inviteId = await invite(request, tournamentId, player.username);
    await logInUser(page, player.username, player.password);
    await open(page, `/tournament/invite/${inviteId}`);
    await expect(page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });

    await open(page, `/tournament/invite/${inviteId}`);
    await expect(page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
    await expect(contestants(page).getByText(`@${player.username}`)).toBeVisible();
  });

  test("explains why a link for someone else doesn't work", async ({ page, request }) => {
    const tournamentId = await createTournament(request, 4);
    const inviteId = await invite(request, tournamentId, player.username);
    await logInUser(page, other.username, other.password);
    await open(page, `/tournament/invite/${inviteId}`);
    await expect(page.getByText("This invite link isn't for you")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page).toHaveURL(`/tournament/invite/${inviteId}`);
  });
});
