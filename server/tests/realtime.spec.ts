import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  MessageInfo,
  NotificationInfo,
  TournamentGamePreview,
  TournamentInfo,
  TournamentLeaderboard,
} from "@gamenite/shared";
import type { GameServer } from "../src/types.ts";
import {
  notifyConversationChange,
  sendChatMessage,
  sendNotifications,
  sendTournamentGameUpdate,
  sendTournamentLeaderboardUpdate,
  sendTournamentUpdate,
  setSocketServer,
  tournamentRoom,
} from "../src/realtime.ts";

const SENT: { room: string; event: string; payload: unknown }[] = [];
const LEFT: { room: string; chatId: string }[] = [];

/** A socket server that only records what it is asked to do */
const fakeIo = {
  to: (room: string) => ({
    emit: (event: string, payload: unknown) => SENT.push({ room, event, payload }),
  }),
  in: (room: string) => ({
    socketsLeave: (chatId: string) => LEFT.push({ room, chatId }),
  }),
} as unknown as GameServer;

const message = { messageId: "m1", text: "hi" } as MessageInfo;
const notification = { notificationId: "n1" } as NotificationInfo;
const tournament = { tournamentId: "t1" } as TournamentInfo;
const game = { gameId: "g1" } as unknown as TournamentGamePreview;
const leaderboard = { tournamentId: "t1" } as TournamentLeaderboard;

describe("Before the socket server starts", () => {
  it("sends nothing, and doesn't fail", () => {
    expect(() => {
      notifyConversationChange("c1", ["a"], ["b"]);
      sendNotifications([{ userId: "a", notification }]);
      sendTournamentUpdate(tournament);
      sendTournamentGameUpdate("t1", game);
      sendTournamentLeaderboardUpdate(leaderboard);
      sendChatMessage("c1", message, ["a"]);
    }).not.toThrow();
    expect(SENT).toStrictEqual([]);
    expect(LEFT).toStrictEqual([]);
  });
});

describe("With a socket server", () => {
  beforeAll(() => {
    setSocketServer(fakeIo);
  });

  beforeEach(() => {
    SENT.length = 0;
    LEFT.length = 0;
  });

  it("tells every member and removed player to reload, and removes players from the chat", () => {
    notifyConversationChange("c1", ["a"], ["b"]);
    expect(LEFT).toStrictEqual([{ room: "user:b", chatId: "c1" }]);
    expect(SENT).toStrictEqual([
      { room: "user:a", event: "conversationUpdated", payload: { chatId: "c1" } },
      { room: "user:b", event: "conversationUpdated", payload: { chatId: "c1" } },
    ]);
  });

  it("removes nobody when no one was removed", () => {
    notifyConversationChange("c1", ["a"]);
    expect(LEFT).toStrictEqual([]);
    expect(SENT).toHaveLength(1);
  });

  it("sends each notification to its user", () => {
    sendNotifications([{ userId: "a", notification }]);
    expect(SENT).toStrictEqual([
      { room: "user:a", event: "notificationNew", payload: notification },
    ]);
  });

  it("sends tournament updates to the tournament's room", () => {
    expect(tournamentRoom("t1")).toBe("tournament:t1");
    sendTournamentUpdate(tournament);
    sendTournamentGameUpdate("t1", game);
    sendTournamentLeaderboardUpdate(leaderboard);
    expect(SENT).toStrictEqual([
      { room: "tournament:t1", event: "tournamentUpdated", payload: tournament },
      {
        room: "tournament:t1",
        event: "tournamentGameUpdated",
        payload: { tournamentId: "t1", game },
      },
      { room: "tournament:t1", event: "tournamentLeaderboardUpdated", payload: leaderboard },
    ]);
  });

  it("sends a chat message to the chat, and a list update to each member", () => {
    sendChatMessage("c1", message, ["a", "b"]);
    expect(SENT).toStrictEqual([
      { room: "c1", event: "chatNewMessage", payload: { chatId: "c1", message } },
      { room: "user:a", event: "conversationUpdated", payload: { chatId: "c1" } },
      { room: "user:b", event: "conversationUpdated", payload: { chatId: "c1" } },
    ]);
  });
});
