import { randomUUID } from "node:crypto";
import type { GameKey } from "@gamenite/shared";
import { getUserByUsername } from "./services/auth.service.ts";
import {
  AchievementProgressRepo,
  ActivityRepo,
  AuthRepo,
  ChatRepo,
  CommentRepo,
  ConversationRepo,
  FriendRequestRepo,
  GameRepo,
  MessageRepo,
  NotificationRepo,
  ProfileRepo,
  ThreadRepo,
  TournamentInviteRepo,
  TournamentWaitlistChatRepo,
  TournamentChatRepo,
  TournamentRepo,
  UserRepo,
  PresenceRepo,
  XpAwardRepo,
} from "./repository.ts";
import type { GameRecord, ThreadRecord } from "./models.ts";
import { recordAchievementProgress } from "./services/achievement.service.ts";
import { activityKey } from "./services/activity.service.ts";
import { createChat } from "./services/chat.service.ts";
import { createUser, updateUser } from "./services/user.service.ts";
import { acceptFriendRequest, sendFriendRequest } from "./services/friend.service.ts";
import { awardAllMissingXp } from "./services/xpSync.service.ts";

/** Reset stored games with example data. */
async function resetStoredGames() {
  const user0id = (await getUserByUsername("user0"))!.userId;
  const user1id = (await getUserByUsername("user1"))!.userId;
  const user2id = (await getUserByUsername("user2"))!.userId;
  const user3id = (await getUserByUsername("user3"))!.userId;

  const recently = new Date(new Date().getTime() - 6 * 60 * 60 * 1000);
  const storedGames: { [key: string]: GameRecord } = {
    [randomUUID().toString()]: {
      type: "nim",
      state: { remaining: 0, nextPlayer: 1 },
      done: true,
      chat: (await createChat(new Date("2025-04-21"))).chatId,
      players: [user2id, user3id],
      createdAt: new Date("2025-04-21").toISOString(),
      createdBy: user2id,
    },
    [randomUUID().toString()]: {
      type: "guess",
      state: { secret: 43, guesses: [null, 2, 99, null] },
      done: false,
      chat: (await createChat(recently)).chatId,
      players: [user1id, user0id, user3id, user2id],
      createdAt: recently.toISOString(),
      createdBy: user1id,
    },
    [randomUUID().toString()]: {
      type: "nim",
      done: false,
      chat: (await createChat(new Date())).chatId,
      players: [user1id],
      createdAt: new Date().toISOString(),
      createdBy: user1id,
    },
  };

  await Promise.all(Object.entries(storedGames).map(([id, entry]) => GameRepo.set(id, entry)));
}

/** Reset stored threads with example data */
async function resetStoredThreads() {
  const user0id = (await getUserByUsername("user0"))!.userId;
  const user1id = (await getUserByUsername("user1"))!.userId;
  const user2id = (await getUserByUsername("user2"))!.userId;
  const user3id = (await getUserByUsername("user3"))!.userId;

  const storedThreads: { [key: string]: ThreadRecord } = {
    abadcafeabadcafeabadcafe: {
      createdBy: user1id,
      createdAt: new Date().toISOString(),
      title: "Nim?",
      text: "Is anyone around that wants to play Nim? I'll be here for the next hour or so.",
      comments: [],
    },
    deadbeefdeadbeefdeadbeef: {
      createdBy: user1id,
      createdAt: new Date("2025-04-02").toISOString(),
      title: "Hello game knights",
      text: "I'm a big Nim buff and am excited to join this community.",
      comments: [],
    },
    [randomUUID().toString()]: {
      createdBy: user3id,
      createdAt: new Date(new Date().getTime() - 6 * 24 * 60 * 60 * 1000).toISOString(),
      title: "Other games?",
      text: "Nim is great, but I'm hoping some new strategy games will get introduced soon.",
      comments: [],
    },
    [randomUUID().toString()]: {
      createdBy: user2id,
      createdAt: new Date("2025-04-04").toISOString(),
      title: "Strategy guide?",
      text: "I'm pretty confused about the right strategy for Nim, is there anyone around who can help explain this?",
      comments: [],
    },
    [randomUUID().toString()]: {
      createdBy: user0id,
      createdAt: new Date(new Date().getTime() - 1.5 * 24 * 60 * 60 * 1000).toISOString(),
      title: "New game: multiplayer number guesser!",
      text: "Strategy.town now has an exciting new game: guess! Try it out today: multiple people can join this exciting game, and guess a number between 1 and 100!",
      comments: [],
    },
  };
  await Promise.all(Object.entries(storedThreads).map(([id, entry]) => ThreadRepo.set(id, entry)));
}

/** Reset stored users with example data */
async function resetStoredUsers() {
  await createUser("user0", "pwd0000", new Date());
  await createUser("user1", "pwd1111", new Date());
  await createUser("user2", "pwd2222", new Date());
  await createUser("user3", "pwd3333", new Date());
  await createUser("user4", "pwd4444", new Date());
  await createUser("user5", "pwd5555", new Date());

  await updateUser("user0", { display: "The Knight Of Games" });
  await updateUser("user1", { display: "Yāo" });
  await updateUser("user2", { display: "Sénior Dos" });
  await updateUser("user3", { display: "Frau Drei" });
  await updateUser("user4", { display: "John" });
  await updateUser("user5", { display: "Sam" });
}

/**
 * Seeded matches between the example users, oldest first. They give the
 * profile's statistics, recent activity, and achievements something to show:
 * user0 has plenty of wins, user1 has lost a lot, user2 is in between, and
 * user3 has never played.
 */
const SEEDED_MATCHES: {
  type: GameKey;
  daysAgo: number;
  players: string[];
  winner: string | null;
}[] = [
  { type: "nim", daysAgo: 20, players: ["user0", "user1"], winner: "user0" },
  { type: "nim", daysAgo: 19, players: ["user0", "user2"], winner: "user0" },
  { type: "guess", daysAgo: 18, players: ["user0", "user1"], winner: "user1" },
  { type: "nim", daysAgo: 17, players: ["user0", "user1"], winner: "user0" },
  { type: "nim", daysAgo: 16, players: ["user0", "user2"], winner: "user0" },
  { type: "nim", daysAgo: 15, players: ["user0", "user1"], winner: "user0" },
  { type: "guess", daysAgo: 14, players: ["user1", "user2"], winner: null },
  { type: "nim", daysAgo: 13, players: ["user0", "user2"], winner: "user2" },
  { type: "nim", daysAgo: 12, players: ["user0", "user1"], winner: "user0" },
  { type: "guess", daysAgo: 11, players: ["user0", "user2"], winner: "user0" },
  { type: "nim", daysAgo: 10, players: ["user0", "user1"], winner: "user0" },
  { type: "nim", daysAgo: 9, players: ["user0", "user2"], winner: "user0" },
];

/** Reset stored activities with the seeded matches. */
async function resetStoredActivities() {
  const now = new Date().getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  for (const [i, { type, daysAgo, players, winner }] of SEEDED_MATCHES.entries()) {
    const gameId = `seed-match-${String(i + 1).padStart(2, "0")}`;
    const completedAt = new Date(now - daysAgo * dayMs);
    const ids = await Promise.all(
      players.map(async (name) => (await getUserByUsername(name))!.userId),
    );
    for (const [p, username] of players.entries()) {
      await ActivityRepo.set(activityKey(gameId, ids[p]), {
        userId: ids[p],
        gameId,
        type,
        outcome: winner === null ? "draw" : winner === username ? "win" : "loss",
        metrics: { moves: 4 + i, durationSeconds: 60 + 15 * i },
        opponents: ids.filter((_, o) => o !== p),
        startedAt: new Date(completedAt.getTime() - 10 * 60 * 1000).toISOString(),
        completedAt: completedAt.toISOString(),
      });
    }
  }
}

/** Reset stored profiles with example data */
async function resetStoredProfiles() {
  const user0id = (await getUserByUsername("user0"))!.userId;
  const user1id = (await getUserByUsername("user1"))!.userId;
  const customization = { badges: [], showcase: [], decorations: [] };
  await ProfileRepo.set(user0id, {
    bio: "Nim enthusiast and proud knight of games.",
    customization,
  });
  await ProfileRepo.set(user1id, {
    bio: "Always up for a round of Number Guesser.",
    customization,
  });
}

/**
 * Reset the progress that other features report, with example data: user0 has
 * made 5 friends, user1 has made 2, and user2 has won a tournament. (The
 * friends and tournaments features will record this themselves)
 */
async function resetStoredAchievementProgress() {
  const dayMs = 24 * 60 * 60 * 1000;
  const daysAgo = (days: number) => new Date(new Date().getTime() - days * dayMs);
  const user0id = (await getUserByUsername("user0"))!.userId;
  const user1id = (await getUserByUsername("user1"))!.userId;
  const user2id = (await getUserByUsername("user2"))!.userId;
  await recordAchievementProgress(user0id, "social-butterfly", 5, daysAgo(8));
  await recordAchievementProgress(user1id, "social-butterfly", 2, daysAgo(8));
  await recordAchievementProgress(user2id, "winner", 1, daysAgo(5));
}

/**
 * Reset stored friendships with example data that matches the seeded
 * achievement progress: user0 has 5 friends and user1 has 2.
 */
async function resetStoredFriendRequests() {
  const id = async (username: string) => (await getUserByUsername(username))!.userId;
  const befriend = async (from: string, to: string) => {
    const key = await sendFriendRequest(await id(from), await id(to));
    await acceptFriendRequest(key, await id(to));
  };

  await befriend("user0", "user1");
  await befriend("user0", "user2");
  await befriend("user0", "user3");
  await befriend("user0", "user4");
  await befriend("user0", "user5");
  await befriend("user1", "user4");

  await sendFriendRequest(await id("user3"), await id("user1")); // user1 incoming request
  await sendFriendRequest(await id("user1"), await id("user5")); // user1 outgoing request
}

export async function resetEverythingToDefaults() {
  await AchievementProgressRepo.clear();
  await ActivityRepo.clear();
  await AuthRepo.clear();
  await ChatRepo.clear();
  await CommentRepo.clear();
  await ConversationRepo.clear();
  await FriendRequestRepo.clear();
  await GameRepo.clear();
  await MessageRepo.clear();
  await NotificationRepo.clear();
  await ProfileRepo.clear();
  await ThreadRepo.clear();
  await TournamentRepo.clear();
  await TournamentChatRepo.clear();
  await TournamentInviteRepo.clear();
  await TournamentWaitlistChatRepo.clear();
  await UserRepo.clear();
  await PresenceRepo.clear();
  await XpAwardRepo.clear();

  await resetStoredUsers();
  await resetStoredThreads();
  await resetStoredGames();
  await resetStoredActivities();
  await resetStoredProfiles();
  await resetStoredAchievementProgress();
  await resetStoredFriendRequests();
  // The seeded games and achievements earn XP like real ones do
  await awardAllMissingXp();
}
