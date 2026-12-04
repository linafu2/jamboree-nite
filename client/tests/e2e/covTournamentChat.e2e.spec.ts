import { test, expect, type Browser } from "@playwright/test";
import { befriend } from "./testUtils.ts";
import {
  type Made,
  type Player,
  WEEK,
  cleanUp,
  closePlayers,
  createGroup,
  createTournament,
  failRoute,
  open,
  post,
  signUp,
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
async function newUser(browser: Browser) {
  const player = await signUp(browser);
  players.push(player);
  return player;
}

const inviteButton = (player: Player) => player.page.getByRole("button", { name: "🏆 Invite" });
const picker = (player: Player) => player.page.locator(".invitePicker");

test.describe("Inviting to a tournament from a direct chat", () => {
  test("lists the tournaments the player hosts, and posts an invite link", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const friend = await newUser(browser);
    const other = await newUser(browser);
    await befriend(host, friend);
    const chatPath = `/chats/${friend.username}`;
    await open(host.page, chatPath);

    // Nothing to invite to yet
    await inviteButton(host).click();
    await expect(
      picker(host).getByText("You aren't hosting any upcoming tournaments."),
    ).toBeVisible();
    await inviteButton(host).click();
    await expect(picker(host)).toHaveCount(0);

    // The list can fail to load, and loads when asked again
    await host.page.route("**/api/tournament/list", (route) => route.fulfill({ status: 500 }));
    await open(host.page, "/");
    await open(host.page, chatPath);
    await inviteButton(host).click();
    await expect(host.page.getByText("Request failed with status code 500")).toBeVisible();
    await host.page.unroute("**/api/tournament/list");

    // Tournaments the player hosts or cohosts count, and nobody else's
    const plain = await createTournament(request, made, host, WEEK, { description: "" });
    const described = await createTournament(request, made, host, WEEK, {
      description: "Friday finals",
    });
    await createTournament(request, made, host, -0 + 1000 * 60 * 60 * 24 * 30);
    const cohosted = await createTournament(request, made, other, WEEK, {
      description: "Cohosted cup",
      coHost: host.username,
    });
    const hostedByOther = await createTournament(request, made, other, WEEK, {
      description: "Not mine",
    });
    await open(host.page, "/");
    await open(host.page, chatPath);
    await inviteButton(host).click();
    const choose = picker(host).getByLabel("Tournament to invite to");
    await expect(choose.locator("option")).toHaveCount(5);
    await expect(choose).toContainText("Untitled tournament");
    await expect(choose).toContainText("Cohosted cup");
    await expect(choose).not.toContainText("Not mine");
    const send = picker(host).getByRole("button", { name: "Send invite" });
    await expect(send).toBeDisabled();

    // Closing and opening again keeps the list
    await inviteButton(host).click();
    await inviteButton(host).click();
    await expect(choose.locator("option")).toHaveCount(5);

    // Sending needs a working server
    await choose.selectOption(plain.tournamentId);
    await failRoute(host.page, "**/api/tournament/invite/create", "No invites left");
    await send.click();
    await expect(host.page.getByText("No invites left")).toBeVisible();
    await host.page.unroute("**/api/tournament/invite/create");

    // A tournament without a description is "my tournament" in the message
    await send.click();
    await expect(host.page.getByText("Invite sent")).toBeVisible();
    await expect(picker(host)).toHaveCount(0);

    await inviteButton(host).click();
    await picker(host).getByLabel("Tournament to invite to").selectOption(described.tournamentId);
    await picker(host).getByRole("button", { name: "Send invite" }).click();
    await expect(host.page.getByText("Invite sent")).toBeVisible();

    // The friend gets both links, in the chat
    await open(friend.page, `/chats/${host.username}`);
    await expect(friend.page.getByText("Join my tournament!")).toBeVisible({ timeout: 15_000 });
    await expect(friend.page.getByText("Join Friday finals!")).toBeVisible();
    expect(cohosted.tournamentId).not.toBe(hostedByOther.tournamentId);
  });
});

test.describe("Inviting to a tournament from a group chat", () => {
  test("greys out a tournament whose members are all invited already", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const mate = await newUser(browser);
    await befriend(host, mate);
    const group = await createGroup(request, made, host, [mate]);
    const covered = await createTournament(request, made, host, WEEK, {
      description: "Already reached",
    });
    const fresh = await createTournament(request, made, host, WEEK, { description: "Brand new" });
    await post(request, "tournament/invite/create", host.auth, {
      tournamentId: covered.tournamentId,
      audience: { kind: "user", username: mate.username },
    });

    await open(host.page, `/chats/group/${group.chatId}`);
    await inviteButton(host).click();
    const choose = picker(host).getByLabel("Tournament to invite to");
    const send = picker(host).getByRole("button", { name: "Send invite" });
    await choose.selectOption(covered.tournamentId);
    await expect(send).toHaveAttribute("aria-disabled", "true");
    await send.click({ force: true });
    await expect(picker(host).getByRole("status")).toHaveText(
      "All members of this group have been invited.",
    );

    // Choosing another tournament clears the explanation, and the invite goes out
    await choose.selectOption(fresh.tournamentId);
    await expect(picker(host).getByRole("status")).toHaveCount(0);
    await expect(send).not.toHaveAttribute("aria-disabled", "true");
    await send.click();
    await expect(host.page.getByText("Invite sent")).toBeVisible();
    await expect(host.page.getByText("Join Brand new!")).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("Group chat controls when the server says no", () => {
  test("shows why a group could not be created, changed, or left", async ({ browser, request }) => {
    const host = await newUser(browser);
    const friend = await newUser(browser);
    const spare = await newUser(browser);
    await befriend(host, friend);
    await befriend(host, spare);
    const { page } = host;

    // Creating
    await open(page, "/chats/new-group");
    await failRoute(page, "**/api/group/create", "Too many groups");
    await page.getByLabel("Group name").fill(`Doomed ${unique()}`);
    await page.getByLabel(new RegExp(`@${friend.username}`)).check();
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page.locator("p.chatError")).toHaveText("Too many groups");
    await page.unroute("**/api/group/create");
    // Trying again works, and opens the new group
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page).toHaveURL(/\/chats\/group\//);
    const created = new URL(page.url()).pathname.split("/").pop()!;
    made.groups.push({ chatId: created, members: [host.auth, friend.auth] });

    // Changing members, and leaving
    const group = await createGroup(request, made, host, [friend]);
    await open(page, "/");
    await open(page, `/chats/group/${group.chatId}`);
    await page.getByRole("button", { name: /members · / }).click();
    await failRoute(page, "**/api/group/remove", "Can't remove them");
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.locator("p.chatError")).toHaveText("Can't remove them");

    await failRoute(page, "**/api/group/add", "Can't add them");
    await page.getByLabel("Friend to add").selectOption(spare.username);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.locator("p.chatError")).toHaveText("Can't add them");
    await page.unroute("**/api/group/add");
    await page.getByLabel("Friend to add").selectOption(spare.username);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.locator("p.chatError")).toHaveCount(0);

    await failRoute(page, "**/api/group/leave", "Can't leave");
    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Leave" }).click();
    await expect(page).toHaveURL("/chats");
  });
});
