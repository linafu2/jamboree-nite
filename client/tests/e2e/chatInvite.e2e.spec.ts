import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { befriend, deleteTournaments, newPlayer, openDirectChat } from "./testUtils.ts";

type Player = { page: Page; context: BrowserContext; username: string };
let alice: Player;
let bob: Player;
let tournamentIds: string[] = [];

/** A player's credentials, as `newPlayer` made them */
const authOf = (player: Player) => ({
  username: player.username,
  password: "pwd_for_" + player.username,
});

/** Creates a tournament hosted by Alice a week from now, through the API */
async function createTournament(): Promise<string> {
  const res = await alice.page.request.post("/api/tournament/create", {
    data: {
      auth: authOf(alice),
      payload: {
        tournamentName: `Chat invite ${Math.floor(Math.random() * 1_000_000_000)}`,
        description: "Chat invite test",
        rules: "",
        invited: [],
        roundRobin: true,
        bracket: false,
        bannedWords: [],
        kickOut: false,
        roundCount: 3,
        gameRoundCount: 10,
        capacity: 4,
        date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    },
  });
  expect(res.ok()).toBe(true);
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  tournamentIds.push(tournamentId);
  return tournamentId;
}

/** Alice invites Bob from their direct chat, the way a host usually does */
async function inviteBobInChat(tournamentId: string) {
  await openDirectChat(alice.page, bob.username);
  await alice.page.getByRole("button", { name: "🏆 Invite" }).click();
  await alice.page.getByLabel("Tournament to invite to").selectOption(tournamentId);
  await alice.page.getByRole("button", { name: "Send invite" }).click();
  await expect(alice.page.getByText("Invite sent")).toBeVisible();
}

test.beforeEach(async ({ browser }) => {
  alice = await newPlayer(browser);
  bob = await newPlayer(browser);
  await befriend(alice, bob);
});

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, authOf(alice), tournamentIds);
  tournamentIds = [];
  await alice.context.close();
  await bob.context.close();
});

test.describe("A tournament invite sent in a chat", () => {
  test("should show as an invite card in the chat for both players", async () => {
    await inviteBobInChat(await createTournament());
    await expect(
      alice.page.getByRole("link", { name: "View tournament invite →" }).last(),
    ).toBeVisible();

    await openDirectChat(bob.page, alice.username);
    await expect(
      bob.page.getByRole("link", { name: "View tournament invite →" }).last(),
    ).toBeVisible();
  });

  test("should show as a tournament invite in the conversation list, not as a link", async () => {
    await inviteBobInChat(await createTournament());

    await bob.page.getByRole("link", { name: "Home", exact: true }).click();
    await bob.page.getByRole("link", { name: /^Chats/ }).click();
    const item = bob.page
      .getByRole("complementary", { name: "Conversations" })
      .locator(`a[href="/chats/${alice.username}"]`);
    await expect(item).toContainText("🏆 Tournament invite");
    await expect(item).not.toContainText("http");

    // Alice's own list says it was hers
    await alice.page.getByRole("link", { name: "Home", exact: true }).click();
    await alice.page.getByRole("link", { name: /^Chats/ }).click();
    await expect(
      alice.page
        .getByRole("complementary", { name: "Conversations" })
        .locator(`a[href="/chats/${bob.username}"]`),
    ).toContainText("You: 🏆 Tournament invite");
  });

  test("should let the invited player join the tournament from the card", async () => {
    const tournamentId = await createTournament();
    await inviteBobInChat(tournamentId);

    await openDirectChat(bob.page, alice.username);
    await bob.page.getByRole("link", { name: "View tournament invite →" }).last().click();

    await expect(bob.page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
    await expect(bob.page.getByRole("status")).toHaveText("You're in! See you at the tournament.");
    await expect(
      bob.page.getByRole("region", { name: /^Contestants/ }).getByText(`@${bob.username}`),
    ).toBeVisible();
  });
});
