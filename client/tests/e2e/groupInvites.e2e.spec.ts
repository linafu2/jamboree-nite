import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { deleteGroup, deleteTournaments, logInUser } from "./testUtils.ts";

// user0 hosts; user2 and user3 are both user0's friends in the seed data
const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const player = { username: "user2", password: "pwd2222" };
const other = { username: "user3", password: "pwd3333" };
const ALL_INVITED = "All members of this group have been invited.";

/** What the current test made, deleted after it finishes */
let createdTournaments: string[] = [];
let createdGroups: string[] = [];

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, host, createdTournaments);
  for (const chatId of createdGroups) await deleteGroup(request, chatId, [player, other, host]);
  createdTournaments = [];
  createdGroups = [];
});

/** A random suffix, so this run's groups and tournaments are easy to find */
const unique = () => Math.floor(Math.random() * 1_000_000_000);

/** Creates a group chat of the host, user2, and user3, through the API */
async function createGroup(request: APIRequestContext): Promise<{ chatId: string; name: string }> {
  const name = `Squad ${unique()}`;
  const res = await request.post("/api/group/create", {
    data: { auth: host, payload: { name, usernames: [player.username, other.username] } },
  });
  expect(res.ok()).toBe(true);
  const { chatId } = (await res.json()) as { chatId: string };
  createdGroups.push(chatId);
  return { chatId, name };
}

/** Creates a tournament hosted by user0 with user1 as cohost, through the API */
async function createTournament(request: APIRequestContext): Promise<string> {
  const res = await request.post("/api/tournament/create", {
    data: {
      auth: host,
      payload: {
        tournamentName: `Groups ${unique()}`,
        description: "Group invite test",
        rules: "",
        coHost: coHost.username,
        invited: [],
        roundRobin: true,
        bracket: false,
        bannedWords: [],
        kickOut: false,
        roundCount: 3,
        gameRoundCount: 10,
        capacity: 8,
        date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    },
  });
  expect(res.ok()).toBe(true);
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  createdTournaments.push(tournamentId);
  return tournamentId;
}

/** Sends a player a direct invite link, through the API */
async function invite(request: APIRequestContext, tournamentId: string, username: string) {
  const res = await request.post("/api/tournament/invite/create", {
    data: { auth: host, payload: { tournamentId, audience: { kind: "user", username } } },
  });
  expect(res.ok()).toBe(true);
}

/** Logs in as the host and goes to a page without reloading the app */
async function openAsHost(page: Page, path: string) {
  await logInUser(page, host.username, host.password);
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** The row for a group in the invite picker's Groups list */
async function groupRow(page: Page, name: string) {
  // Exact, so it doesn't also match "Full leaderboard for Groups …" in the lobby
  await page.getByRole("button", { name: "Groups", exact: true }).click();
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toBeVisible({ timeout: 15_000 });
  return row;
}

test.describe("Inviting a group whose members are all invited", () => {
  test("is blocked on the new tournament form when another group has the same members", async ({
    page,
    request,
  }) => {
    const first = await createGroup(request);
    const second = await createGroup(request);
    await openAsHost(page, "/tournament/new");

    const firstRow = await groupRow(page, first.name);
    const secondRow = page.getByRole("listitem").filter({ hasText: second.name });
    await expect(secondRow.getByRole("button", { name: "Invite" })).not.toHaveAttribute(
      "aria-disabled",
    );
    await firstRow.getByRole("button", { name: "Invite" }).click();
    await expect(firstRow.getByRole("button", { name: "Invited ✓" })).toBeDisabled();

    // The second group has the same members, so it's greyed out and explains why
    const blocked = secondRow.getByRole("button", { name: "Invite" });
    await expect(blocked).toHaveAttribute("aria-disabled", "true");
    await expect(secondRow.getByText(ALL_INVITED)).toHaveCount(0);
    // Playwright won't click an aria-disabled button on its own; a person still can
    await blocked.click({ force: true });
    await expect(secondRow.getByText(ALL_INVITED)).toBeVisible();
    await expect(page.getByText("Invited groups:")).toBeVisible();
    await expect(page.getByRole("button", { name: `Uninvite ${second.name}` })).toHaveCount(0);

    // Uninviting the first group frees the second one again
    await page.getByRole("button", { name: `Uninvite ${first.name}` }).click();
    await expect(secondRow.getByRole("button", { name: "Invite" })).not.toHaveAttribute(
      "aria-disabled",
    );
  });

  test("is blocked in the lobby when every member was already invited", async ({
    page,
    request,
  }) => {
    const group = await createGroup(request);
    const tournamentId = await createTournament(request);
    await invite(request, tournamentId, player.username);
    await invite(request, tournamentId, other.username);
    await openAsHost(page, `/tournament/${tournamentId}`);

    const row = await groupRow(page, group.name);
    const button = row.getByRole("button", { name: "Invite" });
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.click({ force: true });
    await expect(row.getByText(ALL_INVITED)).toBeVisible();
    await expect(page.getByRole("button", { name: "Send invites" })).toBeDisabled();
  });

  test("is blocked from the group chat when every member was already invited", async ({
    page,
    request,
  }) => {
    const group = await createGroup(request);
    const tournamentId = await createTournament(request);
    await invite(request, tournamentId, player.username);
    await invite(request, tournamentId, other.username);
    await openAsHost(page, `/chats/group/${group.chatId}`);

    await page.getByRole("button", { name: "🏆 Invite" }).click({ timeout: 15_000 });
    await page.getByLabel("Tournament to invite to").selectOption(tournamentId);
    const send = page.getByRole("button", { name: "Send invite" });
    await expect(send).toHaveAttribute("aria-disabled", "true");
    await send.click({ force: true });
    await expect(page.getByText(ALL_INVITED)).toBeVisible();
    await expect(page.getByText("Invite sent")).toHaveCount(0);
  });
});
