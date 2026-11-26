import { describe, expect, it } from "vitest";
import { achievementXpTable, gameXp, levelFromXp } from "@gamenite/shared";
import type { UserWithId } from "../../src/types.ts";
import { ActivityRepo, XpAwardRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  recordAchievementProgress,
  incrementAchievementProgress,
} from "../../src/services/achievement.service.ts";
import {
  createGame,
  joinGame,
  recordUnrecordedGames,
  startGame,
  updateGame,
} from "../../src/services/game.service.ts";
import {
  awardAchievementXp,
  awardGameXp,
  awardTournamentXp,
  awardXp,
  getLevel,
  getTotalXp,
  getXpAwards,
  xpAwardKey,
} from "../../src/services/xp.service.ts";
import {
  awardAllMissingXp,
  awardMissingXp,
  awardUnlockedAchievementXp,
} from "../../src/services/xpSync.service.ts";

async function user(username: string): Promise<UserWithId> {
  const found = await getUserByUsername(username);
  if (!found) throw new Error(`Missing test user ${username}`);
  return found;
}

/** A started Nim game between two users, whose first player is `first` */
async function startedNim(first: UserWithId, second: UserWithId) {
  const game = await createGame(first, "nim", new Date());
  await joinGame(game.gameId, second);
  await startGame(game.gameId, first);
  return game.gameId;
}

/** Plays Nim by always taking three, so that `first` is forced to take the last of 21 objects */
async function playNimToTheEnd(gameId: string, first: UserWithId, second: UserWithId) {
  for (let move = 0; move < 7; move++) {
    await updateGame(gameId, move % 2 === 0 ? first : second, 3);
  }
}

describe("awardXp", () => {
  it("awards once for the same thing, and keeps the first amount", async () => {
    const { userId } = await user("user3");
    expect(await awardXp(userId, "game", "g1", 50)).toBe(true);
    expect(await awardXp(userId, "game", "g1", 50)).toBe(false);
    expect(await awardXp(userId, "game", "g1", 999)).toBe(false);
    expect(await getTotalXp(userId)).toBe(50);
    expect(await XpAwardRepo.find(xpAwardKey("game", "g1", userId))).toMatchObject({
      userId,
      source: "game",
      sourceId: "g1",
      amount: 50,
    });
  });

  it("awards separately for different things and different players", async () => {
    const [a, b] = [await user("user3"), await user("user4")];
    await awardXp(a.userId, "game", "g1", 50);
    await awardXp(a.userId, "game", "g2", 20);
    await awardXp(a.userId, "achievement", "g1", 100); // same id, different kind of thing
    await awardXp(b.userId, "game", "g1", 30);
    expect(await getTotalXp(a.userId)).toBe(170);
    expect(await getTotalXp(b.userId)).toBe(30);
    expect(await getXpAwards(a.userId)).toHaveLength(3);
  });

  it("does not award nothing, a negative amount, or a fraction", async () => {
    const { userId } = await user("user3");
    for (const amount of [0, -5, 2.5, Number.NaN]) {
      expect(await awardXp(userId, "game", `g${amount}`, amount), `${amount}`).toBe(false);
    }
    expect(await getXpAwards(userId)).toStrictEqual([]);
  });

  it("gives a player who has earned nothing 0 XP at level 1", async () => {
    const { userId } = await user("user3");
    expect(await getTotalXp(userId)).toBe(0);
    expect(await getLevel(userId)).toStrictEqual(levelFromXp(0));
  });

  it("works out the level from the awards", async () => {
    const { userId } = await user("user3");
    await awardXp(userId, "game", "g1", 130);
    expect(await getLevel(userId)).toMatchObject({
      xp: 130,
      level: 2,
      xpIntoLevel: 30,
      xpToNextLevel: 95,
    });
  });
});

describe("the catalog's amounts", () => {
  it("pays a game by how it ended", async () => {
    const { userId } = await user("user3");
    await awardGameXp(userId, "win", "win", new Date());
    await awardGameXp(userId, "draw", "draw", new Date());
    await awardGameXp(userId, "loss", "loss", new Date());
    const amounts = Object.fromEntries(
      (await getXpAwards(userId)).map(({ sourceId, amount }) => [sourceId, amount]),
    );
    expect(amounts).toStrictEqual({ win: gameXp.win, draw: gameXp.draw, loss: gameXp.loss });
  });

  it("pays an achievement its own amount, and nothing for one that does not exist", async () => {
    const { userId } = await user("user3");
    expect(await awardAchievementXp(userId, "veteran", new Date())).toBe(true);
    expect(await awardAchievementXp(userId, "no-such-achievement", new Date())).toBe(false);
    expect(await getTotalXp(userId)).toBe(achievementXpTable.veteran);
  });

  it("pays a tournament winner more than another player", async () => {
    const [winner, other] = [await user("user3"), await user("user4")];
    await awardTournamentXp(winner.userId, "t1", true, new Date());
    await awardTournamentXp(other.userId, "t1", false, new Date());
    expect(await getTotalXp(winner.userId)).toBeGreaterThan(await getTotalXp(other.userId));
    expect(await awardTournamentXp(winner.userId, "t1", true, new Date())).toBe(false);
  });
});

describe("XP from finishing a game", () => {
  it("gives the winner more than the loser, plus the winner's first-win achievement", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedNim(first, second);
    await playNimToTheEnd(gameId, first, second); // `first` takes the last object and loses

    expect(await getTotalXp(first.userId)).toBe(gameXp.loss);
    expect(await getTotalXp(second.userId)).toBe(gameXp.win + achievementXpTable["first-win"]);
    expect((await getXpAwards(second.userId)).map(({ source }) => source).sort()).toStrictEqual([
      "achievement",
      "game",
    ]);
  });

  it("awards nothing while a game is still being played", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedNim(first, second);
    await updateGame(gameId, first, 3);
    expect(await getTotalXp(first.userId)).toBe(0);
    expect(await getTotalXp(second.userId)).toBe(0);
  });

  it("pays an achievement once, even after a second game would also unlock it", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    await playNimToTheEnd(await startedNim(first, second), first, second);
    await playNimToTheEnd(await startedNim(first, second), first, second);

    // The second player won both: two games, but the first-win achievement only once
    expect(await getTotalXp(second.userId)).toBe(2 * gameXp.win + achievementXpTable["first-win"]);
    expect(await getTotalXp(first.userId)).toBe(2 * gameXp.loss);
  });

  it("does not pay a game again when its activities are recorded again", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedNim(first, second);
    await playNimToTheEnd(gameId, first, second);
    const before = await getTotalXp(second.userId);

    // Lose the game's activities, as if recording had failed, then catch up
    await ActivityRepo.clear();
    expect(await recordUnrecordedGames()).toBe(1);

    expect(await getTotalXp(second.userId)).toBe(before);
    expect(await getTotalXp(first.userId)).toBe(gameXp.loss);
  });
});

describe("XP from unlocking achievements that other features report", () => {
  it("awards XP at the moment the achievement unlocks, not before", async () => {
    const { userId } = await user("user3");
    await recordAchievementProgress(userId, "social-butterfly", 4);
    expect(await getTotalXp(userId)).toBe(0);
    await recordAchievementProgress(userId, "social-butterfly", 5);
    expect(await getTotalXp(userId)).toBe(achievementXpTable["social-butterfly"]);
  });

  it("does not award again when progress is reported again or goes down and back up", async () => {
    const { userId } = await user("user3");
    await recordAchievementProgress(userId, "social-butterfly", 5);
    await recordAchievementProgress(userId, "social-butterfly", 6);
    await recordAchievementProgress(userId, "social-butterfly", 4);
    await recordAchievementProgress(userId, "social-butterfly", 5);
    expect(await getTotalXp(userId)).toBe(achievementXpTable["social-butterfly"]);
  });

  it("awards for an achievement that is counted up one event at a time", async () => {
    const { userId } = await user("user3");
    await incrementAchievementProgress(userId, "winner");
    await incrementAchievementProgress(userId, "winner");
    expect(await getTotalXp(userId)).toBe(achievementXpTable.winner);
  });
});

describe("the seeded example data", () => {
  it("gives the example players the XP of what they have done", async () => {
    // user0: 9 wins and 2 losses, and the First Win, Hot Streak and Social Butterfly achievements
    expect(await getTotalXp((await user("user0")).userId)).toBe(
      9 * gameXp.win +
        2 * gameXp.loss +
        achievementXpTable["first-win"] +
        achievementXpTable["hot-streak"] +
        achievementXpTable["social-butterfly"],
    );
    // user2: 1 win, 1 draw and 4 losses, and the First Win and Winner achievements
    expect(await getTotalXp((await user("user2")).userId)).toBe(
      gameXp.win +
        gameXp.draw +
        4 * gameXp.loss +
        achievementXpTable["first-win"] +
        achievementXpTable.winner,
    );
    expect(await getTotalXp((await user("user3")).userId)).toBe(0);
  });
});

describe("catching up on missing XP", () => {
  it("finds nothing to award when everything is already awarded", async () => {
    expect(await awardAllMissingXp()).toBe(0);
    const { userId } = await user("user0");
    expect(await awardMissingXp(userId)).toBe(0);
    expect(await awardUnlockedAchievementXp(userId)).toBe(0);
  });

  it("restores every award that is missing, and then stops", async () => {
    const totals = async () =>
      Object.fromEntries(
        await Promise.all(
          ["user0", "user1", "user2", "user3"].map(
            async (name) => [name, await getTotalXp((await user(name)).userId)] as const,
          ),
        ),
      );
    const before = await totals();

    await XpAwardRepo.clear(); // as if XP had just been added to a server with players
    expect(await totals()).toStrictEqual({ user0: 0, user1: 0, user2: 0, user3: 0 });
    expect(await awardAllMissingXp()).toBeGreaterThan(0);
    expect(await totals()).toStrictEqual(before);
    expect(await awardAllMissingXp()).toBe(0);
    expect(await totals()).toStrictEqual(before);
  });

  it("awards only what is missing, and keeps what a player already has", async () => {
    const { userId } = await user("user0");
    const awards = await getXpAwards(userId);
    const total = await getTotalXp(userId);
    const [dropped] = awards.filter(({ source }) => source === "game");
    await XpAwardRepo.delete(xpAwardKey("game", dropped.sourceId, userId));
    expect(await getTotalXp(userId)).toBe(total - dropped.amount);

    expect(await awardMissingXp(userId)).toBe(1);
    expect(await getTotalXp(userId)).toBe(total);
  });
});
