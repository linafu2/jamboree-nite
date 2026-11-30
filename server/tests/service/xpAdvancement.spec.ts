import { describe, expect, it } from "vitest";
import { achievementXpTable, gameXp } from "@gamenite/shared";
import type { UserWithId } from "../../src/types.ts";
import { GameRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  acceptFriendRequest,
  deleteFriend,
  sendFriendRequest,
} from "../../src/services/friend.service.ts";
import { createGame, joinGame, startGame, updateGame } from "../../src/services/game.service.ts";
import { updateProfile } from "../../src/services/profile.service.ts";
import { getLevel, getTotalXp, getXpAwards } from "../../src/services/xp.service.ts";

async function user(username: string): Promise<UserWithId> {
  const found = await getUserByUsername(username);
  if (!found) throw new Error(`Missing test user ${username}`);
  return found;
}

/** Plays a Nim game in which `winner` wins, by making `loser` take the last object */
async function playNim(loser: UserWithId, winner: UserWithId) {
  const game = await createGame(loser, "nim", new Date());
  await joinGame(game.gameId, winner);
  await startGame(game.gameId, loser);
  for (let move = 0; move < 7; move++) {
    await updateGame(game.gameId, move % 2 === 0 ? loser : winner, 3);
  }
}

/** Plays a Number Guesser game in which both players guess equally close, so it is a draw */
async function playGuessDraw(first: UserWithId, second: UserWithId) {
  const game = await createGame(first, "guess", new Date());
  await joinGame(game.gameId, second);
  await startGame(game.gameId, first);
  const stored = await GameRepo.get(game.gameId);
  await GameRepo.set(game.gameId, { ...stored, state: { secret: 50, guesses: [null, null] } });
  await updateGame(game.gameId, first, 45);
  await updateGame(game.gameId, second, 55);
}

describe("Advancing through the levels by playing", () => {
  it("adds up wins and the achievements they unlock, one level at a time", async () => {
    const [loser, winner] = [await user("user4"), await user("user3")];
    const totals: number[] = [];
    const levels: number[] = [];
    for (let win = 0; win < 3; win++) {
      await playNim(loser, winner);
      totals.push(await getTotalXp(winner.userId));
      levels.push((await getLevel(winner.userId)).level);
    }

    // Win 1: the game and First Win. Win 2: the game. Win 3: the game and Hot Streak.
    expect(totals).toStrictEqual([
      gameXp.win + achievementXpTable["first-win"],
      2 * gameXp.win + achievementXpTable["first-win"],
      3 * gameXp.win + achievementXpTable["first-win"] + achievementXpTable["hot-streak"],
    ]);
    expect(totals).toStrictEqual([100, 150, 300]);
    expect(levels).toStrictEqual([2, 2, 3]);
    expect(await getLevel(winner.userId)).toMatchObject({
      xp: 300,
      level: 3,
      xpIntoLevel: 75,
      xpToNextLevel: 75,
    });
  });

  it("gives a loser a little XP for every game but never a level from one game", async () => {
    const [loser, winner] = [await user("user4"), await user("user3")];
    await playNim(loser, winner);
    expect(await getTotalXp(loser.userId)).toBe(gameXp.loss);
    expect(await getLevel(loser.userId)).toMatchObject({ level: 1, xpIntoLevel: gameXp.loss });
  });

  it("gives both players the draw amount, and no achievement", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    await playGuessDraw(first, second);
    expect(await getTotalXp(first.userId)).toBe(gameXp.draw);
    expect(await getTotalXp(second.userId)).toBe(gameXp.draw);
    expect((await getXpAwards(first.userId)).map(({ source }) => source)).toStrictEqual(["game"]);
  });

  it("never lowers a player's XP, however they do afterwards", async () => {
    const [loser, winner] = [await user("user4"), await user("user3")];
    await playNim(loser, winner);
    const before = await getTotalXp(loser.userId);
    await playNim(winner, loser); // now they win
    await playNim(loser, winner);
    expect(await getTotalXp(loser.userId)).toBeGreaterThan(before);
  });
});

describe("XP for the achievements that other features report", () => {
  it("pays Customizer for the first theme change only", async () => {
    const { userId, username } = await user("user3");
    await updateProfile(username, { bio: "no theme yet" });
    expect(await getTotalXp(userId)).toBe(0);

    await updateProfile(username, { theme: "neon" });
    expect(await getTotalXp(userId)).toBe(achievementXpTable.customizer);
    await updateProfile(username, { theme: "kawaii" });
    await updateProfile(username, { theme: null });
    await updateProfile(username, { theme: "neon" });
    expect(await getTotalXp(userId)).toBe(achievementXpTable.customizer);
  });

  it("pays Social Butterfly when the fifth friend is made, and not again after losing one", async () => {
    // user2 starts with one friend, user0
    const me = await user("user2");
    const others = await Promise.all(["user1", "user3", "user4", "user5"].map(user));
    const befriend = async (other: UserWithId) => {
      await acceptFriendRequest(await sendFriendRequest(me.userId, other.userId), other.userId);
    };
    const butterfly = async () =>
      (await getXpAwards(me.userId)).filter(({ sourceId }) => sourceId === "social-butterfly");
    const before = await getTotalXp(me.userId);

    for (const other of others.slice(0, 3)) await befriend(other);
    expect(await butterfly()).toHaveLength(0);
    await befriend(others[3]);
    expect(await butterfly()).toHaveLength(1);
    expect(await getTotalXp(me.userId)).toBe(before + achievementXpTable["social-butterfly"]);

    await deleteFriend(me.userId, others[3].userId);
    await befriend(others[3]);
    expect(await butterfly()).toHaveLength(1);
    expect(await getTotalXp(me.userId)).toBe(before + achievementXpTable["social-butterfly"]);
  });
});
