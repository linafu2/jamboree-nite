import { afterEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type {
  NotificationInfo,
  TournamentCreatePayload,
  TournamentInfo,
  TournamentInviteInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { ChatRepo, NotificationRepo, TournamentRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createGroupChat } from "../src/services/conversation.service.ts";
import { createInviteNotifications } from "../src/services/notification.service.ts";

const auth0 = { username: "user0", password: "pwd0000" }; // host
const auth2 = { username: "user2", password: "pwd2222" };

afterEach(() => {
  vi.restoreAllMocks();
});

/** Sends a request to an API route */
function post(path: string, auth: object | undefined, payload: object) {
  return supertest(app).post(`/api/${path}`).send({ auth, payload });
}

/** The id of a seeded user */
async function idOf(username: string): Promise<string> {
  return (await getUserByUsername(username))!.userId;
}

/** Creates a tournament hosted by user0 */
async function hostTournament(): Promise<string> {
  const payload: TournamentCreatePayload = {
    tournamentName: "Jamboree Night",
    description: "Weekly Jamboree",
    rules: "",
    invited: [],
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity: 8,
    date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
  return ((await post("tournament/create", auth0, payload)).body as TournamentInfo).tournamentId;
}

/** A user's notifications, through the API */
async function notificationsOf(auth: object): Promise<NotificationInfo[]> {
  const res = await post("notification/list", auth, {});
  expect(res.status).toBe(200);
  return res.body as NotificationInfo[];
}

describe("POST /api/notification/clear", () => {
  it("rejects a request without credentials and leaves notifications alone", async () => {
    const tournamentId = await hostTournament();
    await post("tournament/invite/create", auth0, {
      tournamentId,
      audience: { kind: "user", username: "user2" },
    });
    expect(await notificationsOf(auth2)).toHaveLength(1);

    const res = await supertest(app).post("/api/notification/clear").send({});
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Poorly-formed request" });
    expect(await notificationsOf(auth2)).toHaveLength(1);
  });
});

describe("POST /api/notification/delete", () => {
  it("answers 404 with a generic message when the failure is not an Error", async () => {
    vi.spyOn(NotificationRepo, "find").mockRejectedValueOnce("storage exploded");
    const res = await post("notification/delete", auth2, { notificationId: "anything" });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Request failed" });
  });
});

describe("Notifications whose source has disappeared", () => {
  it("names a deleted tournament generically", async () => {
    const tournamentId = await hostTournament();
    await post("tournament/invite/create", auth0, {
      tournamentId,
      audience: { kind: "user", username: "user2" },
    });
    expect(await notificationsOf(auth2)).toMatchObject([{ tournamentName: "Jamboree Night" }]);

    await TournamentRepo.delete(tournamentId);
    const [notification] = await notificationsOf(auth2);
    expect(notification).toMatchObject({
      tournamentId,
      tournamentName: "a tournament",
      kind: "tournamentInvite",
    });
  });

  it("notifies nobody for an invite to a group chat that no longer exists", async () => {
    const tournamentId = await hostTournament();
    const chatId = await createGroupChat(await idOf("user0"), "Squad", [
      await idOf("user2"),
      await idOf("user3"),
    ]);
    const res = await post("tournament/invite/create", auth0, {
      tournamentId,
      audience: { kind: "group", chatId },
    });
    expect(res.status).toBe(200);
    const { inviteId } = res.body as TournamentInviteInfo;
    expect(await notificationsOf(auth2)).toHaveLength(1);

    await ChatRepo.delete(chatId);
    const sender = { ...(await getUserByUsername("user0"))! };
    const created = await createInviteNotifications(sender, inviteId, new Date());
    expect(created).toEqual([]);
    // Only the notification from before the chat vanished is left
    expect(await notificationsOf(auth2)).toHaveLength(1);
  });
});
