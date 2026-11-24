import { describe, expect, it } from "vitest";
import supertest from "supertest";
import type { ProfileInfo } from "@gamenite/shared";
import { app } from "../../src/app.ts";
import type { UserWithId } from "../../src/types.ts";
import { ProfileRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { getActivities } from "../../src/services/activity.service.ts";
import { createGame, joinGame, startGame, updateGame } from "../../src/services/game.service.ts";

// One of the examples users. user3, user4, and user5 have never played
async function user(username: string): Promise<UserWithId> {
  const found = await getUserByUsername(username);
  if (!found) throw new Error(`Missing test user ${username}`);
  return found;
}

// What a visitor sees on the player's profile page
async function profileOf(username: string): Promise<ProfileInfo> {
  return (await supertest(app).get(`/api/profile/${username}`)).body as ProfileInfo;
}

// Plays a whole Nim game where `loser` is forced to take the last object
async function playNim(loser: UserWithId, winner: UserWithId) {
  const game = await createGame(loser, "nim", new Date());
  await joinGame(game.gameId, winner);
  await startGame(game.gameId, loser);
  for (let move = 0; move < 7; move++) {
    await updateGame(game.gameId, move % 2 === 0 ? loser : winner, 3);
  }
  return game.gameId;
}

// The names of the achievements a profi;e shows as unlocked
function unlocked(profile: ProfileInfo): string[] {
  return profile.achievements
    .filter(({ progress }) => progress.unlockedAt !== null)
    .map(({ definition }) => definition.id);
}

describe("A finished game updates the whole profile together", () => {
  it("changes statistics, achievements, and eligible items for the winner in one step", async () => {
    const [loser, winner] = [await user("user3"), await user("user4")];
    const before = await profileOf("user4");
    expect(before.statistics.overall.played).toBe(0);
    expect(unlocked(before)).toStrictEqual([]);
    expect(before.eligible).toStrictEqual({
      titles: [],
      badges: [],
      showcase: [],
      decorations: [],
    });

    const gameId = await playNim(loser, winner);

    const after = await profileOf("user4");
    expect(after.statistics.overall).toStrictEqual({ played: 1, wins: 1, losses: 0, draws: 0 });
    expect(after.recentActivity).toMatchObject([{ gameId, outcome: "win" }]);
    expect(unlocked(after)).toStrictEqual(["first-win"]);
    // Winning the first game also earns the Confetti decoration
    expect(after.eligible.decorations).toStrictEqual(["confetti"]);

    // The achievement unlocks at the moment the game finished
    const [activity] = await getActivities(winner.userId);
    const firstWin = after.achievements.find(({ definition }) => definition.id === "first-win");
    expect(firstWin?.progress.unlockedAt).toBe(activity.completedAt.toISOString());
  });

  it("leaves the loser's achievements and eligible items alone", async () => {
    const [loser, winner] = [await user("user3"), await user("user4")];
    await playNim(loser, winner);

    const profile = await profileOf("user3");
    expect(profile.statistics.overall).toStrictEqual({ played: 1, wins: 0, losses: 1, draws: 0 });
    expect(unlocked(profile)).toStrictEqual([]);
    expect(profile.eligible).toStrictEqual({
      titles: [],
      badges: [],
      showcase: [],
      decorations: [],
    });
  });

  it("unlocks the Hot Streak badge only on the third win in a row", async () => {
    const [loser, winner] = [await user("user3"), await user("user4")];
    await playNim(loser, winner);
    await playNim(loser, winner);
    const twoWins = await profileOf("user4");
    expect(unlocked(twoWins)).toStrictEqual(["first-win"]);
    expect(twoWins.eligible.badges).toStrictEqual([]);

    await playNim(loser, winner);
    const threeWins = await profileOf("user4");
    expect(unlocked(threeWins)).toStrictEqual(["first-win", "hot-streak"]);
    expect(threeWins.eligible.badges).toStrictEqual(["flame"]);
    expect(threeWins.statistics).toMatchObject({ currentWinStreak: 3, bestWinStreak: 3 });
  });

  it("keeps the Hot Streak after the streak is broken", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    for (let game = 0; game < 3; game++) await playNim(first, second);
    await playNim(second, first);

    const profile = await profileOf("user4");
    expect(profile.statistics).toMatchObject({ currentWinStreak: 0, bestWinStreak: 3 });
    expect(unlocked(profile)).toContain("hot-streak");
    expect(profile.eligible.badges).toStrictEqual(["flame"]);
  });

  it("unlocks the Veteran title on the 25th game, win or lose", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    for (let game = 0; game < 24; game++) await playNim(first, second);
    expect((await profileOf("user3")).eligible.titles).toStrictEqual([]);

    await playNim(first, second);
    const loser = await profileOf("user3");
    expect(loser.statistics.overall.played).toBe(25);
    expect(unlocked(loser)).toStrictEqual(["veteran"]);
    expect(loser.eligible.titles).toStrictEqual(["Veteran"]);
    expect((await profileOf("user4")).eligible.titles).toStrictEqual(["Veteran"]);
  });
});

describe("A profile only shows the customization a player is eligible for", () => {
  // A player who chose rewards they may not have unlocked
  async function chooseEverything(username: string) {
    const { userId } = await user(username);
    await ProfileRepo.set(userId, {
      bio: "",
      customization: {
        title: "Veteran",
        badges: ["flame", "trophy"],
        showcase: ["first-win", "hot-streak"],
        theme: "neon",
        decorations: ["confetti", "snowfall"],
      },
    });
  }

  it("hides items that are not unlocked yet, and keeps the appearance choices", async () => {
    await chooseEverything("user5");

    const { details, eligible } = await profileOf("user5");
    expect(details.customization).toStrictEqual({
      badges: [],
      showcase: [],
      theme: "neon",
      decorations: [],
    });
    expect(eligible).toStrictEqual({ titles: [], badges: [], showcase: [], decorations: [] });
  });

  it("shows each chosen item as soon as the game that unlocks it finishes", async () => {
    await chooseEverything("user4");
    const [loser, winner] = [await user("user3"), await user("user4")];

    await playNim(loser, winner);
    expect((await profileOf("user4")).details.customization.showcase).toStrictEqual(["first-win"]);

    await playNim(loser, winner);
    await playNim(loser, winner);
    const { details } = await profileOf("user4");
    expect(details.customization.showcase).toStrictEqual(["first-win", "hot-streak"]);
    expect(details.customization.badges).toStrictEqual(["flame"]);
    expect(details.customization.title).toBeUndefined();
    // Confetti came with the first win, but Snowfall needs the Veteran achievement
    expect(details.customization.decorations).toStrictEqual(["confetti"]);
  });
});

describe("The seeded players", () => {
  it("have the same achievements whether their games are seeded or played", async () => {
    // user0 has seeded wins and friends: the same rules apply to them as to a real player
    const profile = await profileOf("user0");
    expect(unlocked(profile)).toStrictEqual(
      expect.arrayContaining(["first-win", "hot-streak", "social-butterfly"]),
    );
    expect(profile.eligible.badges).toStrictEqual(expect.arrayContaining(["flame", "butterfly"]));
    expect(profile.eligible.showcase).toStrictEqual(unlocked(profile));
    // One decoration for each of the three achievements user0 has: First Win, Hot Streak, and
    // Social Butterfly
    expect([...profile.eligible.decorations].sort()).toStrictEqual([
      "confetti",
      "hearts",
      "sparkles",
    ]);
  });
});
