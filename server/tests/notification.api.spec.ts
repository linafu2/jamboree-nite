import { beforeEach, describe, expect, it } from "vitest";
import supertest from "supertest";
import type {
  NotificationInfo,
  TournamentCreatePayload,
  TournamentInfo,
  TournamentInviteAudience,
  TournamentInviteInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { setSocketServer } from "../src/realtime.ts";
import { type GameServer } from "../src/types.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createGroupChat } from "../src/services/conversation.service.ts";

const auth0 = { username: "user0", password: "pwd0000" }; // host
const auth1 = { username: "user1", password: "pwd1111" }; // cohost
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };
const auth4 = { username: "user4", password: "pwd4444" };

/** Every socket event sent during a test, and the room it went to */
let emitted: { room: string; event: string; payload: unknown }[];

/** The notifications sent during a test (lobbies also get `tournamentUpdated` events) */
const notificationsSent = () => emitted.filter(({ event }) => event === "notificationNew");

beforeEach(() => {
  emitted = [];
  setSocketServer({
    to: (room: string) => ({
      emit: (event: string, payload: unknown) => emitted.push({ room, event, payload }),
    }),
  } as unknown as GameServer);
});

/** Sends a request to an API route */
function post(path: string, auth: object, payload: object) {
  return supertest(app).post(`/api/${path}`).send({ auth, payload });
}

/** The id of a seeded user */
async function idOf(username: string): Promise<string> {
  return (await getUserByUsername(username))!.userId;
}

/** Creates a tournament hosted by user0, with user1 as cohost */
async function hostTournament(): Promise<string> {
  const payload: TournamentCreatePayload = {
    tournamentName: "Jamboree Night",
    description: "Weekly Jamboree",
    rules: "",
    coHost: "user1",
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

/** Sends an invite, as the given host or cohost */
function sendInvite(auth: object, tournamentId: string, audience: TournamentInviteAudience) {
  return post("tournament/invite/create", auth, { tournamentId, audience });
}

/** A user's notifications, through the API */
async function notificationsOf(auth: object): Promise<NotificationInfo[]> {
  const res = await post("notification/list", auth, {});
  expect(res.status).toBe(200);
  return res.body as NotificationInfo[];
}

describe("Invite notifications", () => {
  it("notifies only the invited user when one user is invited", async () => {
    const tournamentId = await hostTournament();
    const res = await sendInvite(auth0, tournamentId, { kind: "user", username: "user2" });
    expect(res.status).toBe(200);
    const invite = res.body as TournamentInviteInfo;

    const [notification, ...others] = await notificationsOf(auth2);
    expect(others).toHaveLength(0);
    expect(notification).toMatchObject({
      kind: "tournamentInvite",
      sentBy: { username: "user0" },
      tournamentId,
      inviteId: invite.inviteId,
      link: "/chats/user0",
      tournamentName: "Jamboree Night",
    });
    for (const auth of [auth0, auth1, auth3, auth4]) {
      expect(await notificationsOf(auth)).toEqual([]);
    }

    // Sent live only to the invited user's pages
    expect(notificationsSent()).toEqual([
      {
        room: `user:${await idOf("user2")}`,
        event: "notificationNew",
        payload: expect.objectContaining({ notificationId: notification.notificationId }),
      },
    ]);
  });

  it("notifies every group member except the sender, host, and cohost", async () => {
    const tournamentId = await hostTournament();
    const members = await Promise.all(["user1", "user2", "user3"].map(idOf));
    const chatId = await createGroupChat(await idOf("user0"), "Squad", members);

    // The cohost sends it, so neither organizer is notified
    const res = await sendInvite(auth1, tournamentId, { kind: "group", chatId });
    expect(res.status).toBe(200);

    for (const auth of [auth2, auth3]) {
      const notifications = await notificationsOf(auth);
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({
        sentBy: { username: "user1" },
        link: `/chats/group/${chatId}`,
      });
    }
    for (const auth of [auth0, auth1, auth4]) {
      expect(await notificationsOf(auth)).toEqual([]);
    }
    expect(
      notificationsSent()
        .map(({ room }) => room)
        .sort(),
    ).toEqual([`user:${await idOf("user2")}`, `user:${await idOf("user3")}`].sort());
  });

  it("makes no notifications when the invite fails, and leaves the error as it was", async () => {
    const tournamentId = await hostTournament();
    const res = await sendInvite(auth2, tournamentId, { kind: "user", username: "user3" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Only the host or cohost can make invite links" });
    expect(await notificationsOf(auth3)).toEqual([]);
    expect(notificationsSent()).toEqual([]);
  });

  it("still sends the invite when no socket server is listening", async () => {
    setSocketServer(null as unknown as GameServer);
    const tournamentId = await hostTournament();
    const res = await sendInvite(auth0, tournamentId, { kind: "user", username: "user2" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tournamentId, audience: { kind: "user" } });
    expect(await notificationsOf(auth2)).toHaveLength(1);
  });

  it("lists notifications newest first", async () => {
    const first = await hostTournament();
    const second = await hostTournament();
    await sendInvite(auth0, first, { kind: "user", username: "user2" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await sendInvite(auth0, second, { kind: "user", username: "user2" });

    const notifications = await notificationsOf(auth2);
    expect(notifications.map(({ tournamentId }) => tournamentId)).toEqual([second, first]);
  });
});

describe("POST /api/notification/delete", () => {
  it("deletes the user's own notification", async () => {
    const tournamentId = await hostTournament();
    await sendInvite(auth0, tournamentId, { kind: "user", username: "user2" });
    const [{ notificationId }] = await notificationsOf(auth2);

    const res = await post("notification/delete", auth2, { notificationId });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expect(await notificationsOf(auth2)).toEqual([]);
  });

  it("does not let anyone else delete it", async () => {
    const tournamentId = await hostTournament();
    await sendInvite(auth0, tournamentId, { kind: "user", username: "user2" });
    const [{ notificationId }] = await notificationsOf(auth2);

    for (const auth of [auth0, auth3]) {
      const res = await post("notification/delete", auth, { notificationId });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Notification not found" });
    }
    expect(await notificationsOf(auth2)).toHaveLength(1);
  });

  it("rejects bad credentials, unknown ids, and malformed requests", async () => {
    const tournamentId = await hostTournament();
    await sendInvite(auth0, tournamentId, { kind: "user", username: "user2" });
    const [{ notificationId }] = await notificationsOf(auth2);

    const badAuth = await post(
      "notification/delete",
      { username: "user2", password: "wrong" },
      { notificationId },
    );
    expect(badAuth.status).toBe(403);
    expect((await post("notification/delete", auth2, { notificationId: "nope" })).status).toBe(404);
    expect((await post("notification/delete", auth2, {})).status).toBe(400);
    expect(await notificationsOf(auth2)).toHaveLength(1);
  });
});

describe("POST /api/notification/clear", () => {
  it("deletes all of the user's notifications and nobody else's", async () => {
    const tournamentId = await hostTournament();
    const members = await Promise.all(["user2", "user3"].map(idOf));
    const chatId = await createGroupChat(await idOf("user0"), "Squad", members);
    await sendInvite(auth0, tournamentId, { kind: "user", username: "user2" });
    await sendInvite(auth0, tournamentId, { kind: "group", chatId });
    expect(await notificationsOf(auth2)).toHaveLength(2);

    const res = await post("notification/clear", auth2, {});
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expect(await notificationsOf(auth2)).toEqual([]);
    expect(await notificationsOf(auth3)).toHaveLength(1);
  });

  it("rejects bad credentials", async () => {
    const res = await post("notification/clear", { username: "user2", password: "wrong" }, {});
    expect(res.status).toBe(403);
  });
});

describe("POST /api/notification/list", () => {
  it("rejects bad credentials and malformed requests", async () => {
    expect(
      (await post("notification/list", { username: "user2", password: "wrong" }, {})).status,
    ).toBe(403);
    expect((await supertest(app).post("/api/notification/list").send({})).status).toBe(400);
  });
});
