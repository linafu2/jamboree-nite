import { beforeEach, describe, expect, it } from "vitest";
import { findInviteId, inviteLink } from "../../../client/src/util/inviteLinks.ts";
import type { TournamentCreatePayload } from "@gamenite/shared";
import { resetEverythingToDefaults } from "../../src/initRepository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { createChat } from "../../src/services/chat.service.ts";
import {
  addGroupMember,
  createGroupChat,
  createPrivateChat,
  leaveGroup,
  removeGroupMember,
} from "../../src/services/conversation.service.ts";
import { createTournament } from "../../src/services/tournament.service.ts";
import {
  checkTournamentInvite,
  createTournamentInvite,
  joinWithTournamentInvite,
} from "../../src/services/tournamentInvite.service.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Looks up a seeded user */
const user = async (username: string) => (await getUserByUsername(username))!;

/** A tournament hosted by user0, a week from now */
async function hostTournament(overrides: Partial<TournamentCreatePayload> = {}) {
  const payload: TournamentCreatePayload = {
    tournamentName: "Friday Night",
    description: "Friday Night",
    rules: "",
    invited: [],
    roundRobin: false,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity: 10,
    date: new Date(Date.now() + 7 * DAY_MS).toISOString(),
    ...overrides,
  };
  return createTournament(await user("user0"), payload, new Date());
}

/** A group chat owned by user0 with the given members */
async function groupWith(usernames: string[]): Promise<string> {
  const ids = await Promise.all(usernames.map(async (name) => (await user(name)).userId));
  return createGroupChat((await user("user0")).userId, "Study group", ids);
}

/** The status of a player in a tournament, if they're in it */
function statusOf(
  tournament: { participants: { user: { username: string }; status: string }[] },
  username: string,
) {
  return tournament.participants.find(({ user: u }) => u.username === username)?.status;
}

beforeEach(async () => {
  await resetEverythingToDefaults();
});

describe("tournament invites in group chats", () => {
  it("lets every member of the group join", async () => {
    const tournament = await hostTournament();
    const chatId = await groupWith(["user1", "user2"]);
    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "group", chatId },
      new Date(),
    );

    const afterUser1 = await joinWithTournamentInvite(
      invite.inviteId,
      await user("user1"),
      new Date(),
    );
    const afterUser2 = await joinWithTournamentInvite(
      invite.inviteId,
      await user("user2"),
      new Date(),
    );
    expect(statusOf(afterUser1, "user1")).toBe("accepted");
    expect(statusOf(afterUser2, "user2")).toBe("accepted");
  });

  it("does not work for players outside the group", async () => {
    const tournament = await hostTournament();
    const chatId = await groupWith(["user1"]);
    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "group", chatId },
      new Date(),
    );

    await expect(
      checkTournamentInvite(invite.inviteId, await user("user3"), new Date()),
    ).rejects.toThrow("This invite link isn't for you");
  });

  it("works for a member added after the link was sent", async () => {
    const tournament = await hostTournament();
    const chatId = await groupWith(["user1"]);
    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "group", chatId },
      new Date(),
    );
    await addGroupMember(chatId, (await user("user0")).userId, (await user("user3")).userId);

    await expect(
      checkTournamentInvite(invite.inviteId, await user("user3"), new Date()),
    ).resolves.toMatchObject({ tournamentId: tournament.tournamentId });
  });

  it("stops working for a member who leaves or is removed", async () => {
    const tournament = await hostTournament();
    const chatId = await groupWith(["user1", "user2"]);
    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "group", chatId },
      new Date(),
    );
    await leaveGroup(chatId, (await user("user1")).userId);
    await removeGroupMember(chatId, (await user("user0")).userId, (await user("user2")).userId);

    for (const name of ["user1", "user2"]) {
      await expect(
        checkTournamentInvite(invite.inviteId, await user(name), new Date()),
      ).rejects.toThrow("This invite link isn't for you");
    }
  });

  it("only works once for each member", async () => {
    const tournament = await hostTournament();
    const chatId = await groupWith(["user1"]);
    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "group", chatId },
      new Date(),
    );
    await joinWithTournamentInvite(invite.inviteId, await user("user1"), new Date());

    await expect(
      joinWithTournamentInvite(invite.inviteId, await user("user1"), new Date()),
    ).rejects.toThrow("You have already used this invite link");
  });

  it("waitlists members once the tournament is full", async () => {
    const tournament = await hostTournament({ capacity: 2 });
    const chatId = await groupWith(["user1", "user2", "user3"]);
    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "group", chatId },
      new Date(),
    );

    await joinWithTournamentInvite(invite.inviteId, await user("user1"), new Date());
    await joinWithTournamentInvite(invite.inviteId, await user("user2"), new Date());
    const final = await joinWithTournamentInvite(invite.inviteId, await user("user3"), new Date());
    expect(statusOf(final, "user3")).toBe("waitlist");
  });

  it("cannot be sent to a public chat, such as a game chat", async () => {
    const tournament = await hostTournament();
    const { chatId } = await createChat(new Date());
    await expect(
      createTournamentInvite(
        await user("user0"),
        tournament.tournamentId,
        { kind: "group", chatId },
        new Date(),
      ),
    ).rejects.toThrow("Invite links can only be sent to group chats");
  });
});

describe("tournament invites in direct chats", () => {
  it("lets the invited friend join, replacing their invited status", async () => {
    // user0 invites user1 when creating the tournament, then sends them a link
    const tournament = await hostTournament({ invited: ["user1"] });
    expect(statusOf(tournament, "user1")).toBe("invited");

    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "user", username: "user1" },
      new Date(),
    );
    const joined = await joinWithTournamentInvite(invite.inviteId, await user("user1"), new Date());

    expect(statusOf(joined, "user1")).toBe("accepted");
    expect(joined.participants.filter(({ user: u }) => u.username === "user1")).toHaveLength(1);
  });

  it("does not work for anyone else", async () => {
    const tournament = await hostTournament();
    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "user", username: "user1" },
      new Date(),
    );

    await expect(
      checkTournamentInvite(invite.inviteId, await user("user2"), new Date()),
    ).rejects.toThrow("This invite link isn't for you");
  });

  it("works with a direct chat's id as a chat invite, for its two members only", async () => {
    const tournament = await hostTournament();
    const chatId = await createPrivateChat(
      (await user("user0")).userId,
      (await user("user1")).userId,
    );
    const invite = await createTournamentInvite(
      await user("user0"),
      tournament.tournamentId,
      { kind: "group", chatId },
      new Date(),
    );

    await expect(
      checkTournamentInvite(invite.inviteId, await user("user1"), new Date()),
    ).resolves.toMatchObject({ tournamentId: tournament.tournamentId });
    await expect(
      checkTournamentInvite(invite.inviteId, await user("user2"), new Date()),
    ).rejects.toThrow("This invite link isn't for you");
  });
});

describe("findInviteId", () => {
  it("finds the id in a full link", () => {
    expect(findInviteId("https://example.com/tournament/invite/abc-123")).toBe("abc-123");
  });

  it("finds the id in a message with other text around it", () => {
    expect(
      findInviteId(
        "🏆 You're invited to Friday Night! http://localhost:4530/tournament/invite/abc-123",
      ),
    ).toBe("abc-123");
  });

  it("finds the id in a link from any site", () => {
    expect(findInviteId("https://my-app.onrender.com/tournament/invite/xyz_9")).toBe("xyz_9");
  });

  it("returns null for messages without an invite link", () => {
    expect(findInviteId("gg, see you at the tournament")).toBeNull();
    expect(findInviteId("https://example.com/profile/user1")).toBeNull();
    expect(findInviteId("/tournament/invite/")).toBeNull();
  });
});

describe("inviteLink", () => {
  it("builds a link on this site that findInviteId can read back", () => {
    const link = inviteLink("https://example.com", "abc-123");
    expect(link).toBe("https://example.com/tournament/invite/abc-123");
    expect(findInviteId(link)).toBe("abc-123");
  });
});
