import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import {
  ACHIEVEMENT_CATALOG,
  type AchievementProgressInfo,
  type ActivityInfo,
  type ProfileInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { ActivityRepo, ProfileRepo } from "../src/repository.ts";
import { activityKey } from "../src/services/activity.service.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";

let response: Response;
const DAY_MS = 24 * 60 * 60 * 1000;
const auth0 = { username: "user0", password: "pwd0000" };
const auth1 = { username: "user1", password: "pwd1111" };
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };

/** The ids of the unlocked achievements in a profile, sorted */
function unlockedIds({ achievements }: ProfileInfo): string[] {
  return achievements
    .filter(({ progress }) => progress.unlockedAt !== null)
    .map(({ definition }) => definition.id)
    .sort();
}

/** The progress object for each achievement in a profile, by id */
function progressById({ achievements }: ProfileInfo): { [id: string]: AchievementProgressInfo } {
  return Object.fromEntries(
    achievements.map(({ definition, progress }) => [definition.id, progress]),
  );
}

/** Whether a date is within a minute of the given number of days ago */
function isDaysAgo(date: Date | string | null, days: number): boolean {
  if (date === null) return false;
  return Math.abs(new Date(date).getTime() - (Date.now() - days * DAY_MS)) < 60 * 1000;
}

/** A player's profile page, as anyone sees it */
async function profileOf(username: string): Promise<ProfileInfo> {
  response = await supertest(app).get(`/api/profile/${username}`);
  expect(response.status).toBe(200);
  return response.body as ProfileInfo;
}

describe("GET /api/profile/:username", () => {
  it("should 404 for nonexistent users", async () => {
    response = await supertest(app).get(`/api/profile/${randomUUID().toString()}`);
    expect(response.status).toBe(404);
    expect(response.body).toStrictEqual({ error: "User not found" });
  });

  it("should return who the profile belongs to and their bio", async () => {
    response = await supertest(app).get("/api/profile/user0");
    expect(response.status).toBe(200);
    expect(response.body.user).toStrictEqual({
      username: "user0",
      display: "The Knight Of Games",
      createdAt: expect.anything(),
    });
    expect(response.body.details.bio).toBe("Nim enthusiast and proud knight of games.");
    expect(response.body.details.avatar).toBeUndefined();
  });

  it("should calculate statistics from the seeded matches", async () => {
    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.statistics).toMatchObject({
      overall: { played: 11, wins: 9, losses: 2, draws: 0 },
      byGame: {
        nim: { played: 9, wins: 8, losses: 1, draws: 0 },
        guess: { played: 2, wins: 1, losses: 1, draws: 0 },
      },
      currentWinStreak: 4,
      bestWinStreak: 4,
    });
    expect(isDaysAgo((response.body as ProfileInfo).statistics.lastActivityAt, 9)).toBe(true);

    response = await supertest(app).get("/api/profile/user1");
    expect(response.body.statistics).toMatchObject({
      overall: { played: 7, wins: 1, losses: 5, draws: 1 },
      currentWinStreak: 0,
      bestWinStreak: 1,
    });
  });

  it("should list the five most recent activities, newest first, with opponents", async () => {
    response = await supertest(app).get("/api/profile/user0");
    const recent = response.body.recentActivity as ActivityInfo[];
    expect(
      recent.map((a) => `${a.type}:${a.outcome}:${a.opponents.map((o) => o.display)}`),
    ).toStrictEqual([
      "nim:win:Sénior Dos",
      "nim:win:Yāo",
      "guess:win:Sénior Dos",
      "nim:win:Yāo",
      "nim:loss:Sénior Dos",
    ]);
    const times = recent.map((a) => new Date(a.completedAt).getTime());
    expect(times).toStrictEqual([...times].sort((a, b) => b - a));
    expect(recent[0].metrics).toStrictEqual({ moves: 15, durationSeconds: 225 });
  });

  it("should only include the user's own activities", async () => {
    const user1 = (await getUserByUsername("user1"))!.userId;
    response = await supertest(app).get("/api/profile/user1");
    expect(response.body.recentActivity).toHaveLength(5);
    for (const activity of response.body.recentActivity as ActivityInfo[]) {
      expect(activity.activityId.endsWith(`:${user1}`)).toBe(true);
      expect(activity.opponents.map((o) => o.username)).not.toContain("user1");
    }
  });

  it("should include every catalog achievement in catalog order", async () => {
    response = await supertest(app).get("/api/profile/user0");
    expect((response.body as ProfileInfo).achievements.map((a) => a.definition.id)).toStrictEqual(
      ACHIEVEMENT_CATALOG.map(({ id }) => id),
    );
  });

  it("should unlock the right achievements for the seeded data", async () => {
    response = await supertest(app).get("/api/profile/user0");
    expect(unlockedIds(response.body as ProfileInfo)).toStrictEqual([
      "first-win",
      "hot-streak",
      "social-butterfly",
    ]);

    response = await supertest(app).get("/api/profile/user1");
    expect(unlockedIds(response.body as ProfileInfo)).toStrictEqual(["first-win"]);

    response = await supertest(app).get("/api/profile/user2");
    expect(unlockedIds(response.body as ProfileInfo)).toStrictEqual(["first-win", "winner"]);
  });

  it("should show partial progress on locked achievements", async () => {
    response = await supertest(app).get("/api/profile/user0");
    const progress0 = progressById(response.body as ProfileInfo);
    expect(progress0["veteran"]).toMatchObject({ progress: 11, unlockedAt: null });
    expect(progress0["winner"]).toMatchObject({ progress: 0, unlockedAt: null });
    expect(progress0["customizer"]).toMatchObject({ progress: 0, unlockedAt: null });

    response = await supertest(app).get("/api/profile/user1");
    const progress1 = progressById(response.body as ProfileInfo);
    expect(progress1["hot-streak"]).toMatchObject({ progress: 1, unlockedAt: null });
    expect(progress1["veteran"]).toMatchObject({ progress: 7, unlockedAt: null });
    expect(progress1["social-butterfly"]).toMatchObject({ progress: 2, unlockedAt: null });
  });

  it("should unlock each achievement when its target was first reached", async () => {
    response = await supertest(app).get("/api/profile/user0");
    const progress = progressById(response.body as ProfileInfo);
    expect(isDaysAgo(progress["first-win"].unlockedAt, 20)).toBe(true);
    // The third win in a row, even though the best streak later grew to four
    expect(isDaysAgo(progress["hot-streak"].unlockedAt, 15)).toBe(true);
    expect(isDaysAgo(progress["social-butterfly"].unlockedAt, 8)).toBe(true);
  });

  it("should show an empty profile for a user who has never played or edited their profile", async () => {
    response = await supertest(app).get("/api/profile/user3");
    expect(response.status).toBe(200);
    expect(response.body.details).toStrictEqual({
      bio: "",
      customization: { badges: [], showcase: [], decorations: [] },
    });
    expect(response.body.statistics).toStrictEqual({
      overall: { played: 0, wins: 0, losses: 0, draws: 0 },
      byGame: {},
      currentWinStreak: 0,
      bestWinStreak: 0,
      xp: 0,
      lastActivityAt: null,
    });
    expect(response.body.recentActivity).toStrictEqual([]);
    expect(unlockedIds(response.body as ProfileInfo)).toStrictEqual([]);
    expect(progressById(response.body as ProfileInfo)["first-win"]).toMatchObject({ progress: 0 });
  });

  it("should update statistics, the activity feed, and achievements when an activity is recorded", async () => {
    const user3 = (await getUserByUsername("user3"))!.userId;
    const user1 = (await getUserByUsername("user1"))!.userId;
    const completedAt = new Date(Date.now() - 60 * 1000).toISOString();
    await ActivityRepo.set(activityKey("new-match", user3), {
      userId: user3,
      gameId: "new-match",
      type: "guess",
      outcome: "win",
      metrics: { guesses: 3 },
      opponents: [user1],
      startedAt: completedAt,
      completedAt,
    });

    response = await supertest(app).get("/api/profile/user3");
    expect(response.body.statistics).toMatchObject({
      overall: { played: 1, wins: 1, losses: 0, draws: 0 },
      byGame: { guess: { played: 1, wins: 1, losses: 0, draws: 0 } },
      currentWinStreak: 1,
      bestWinStreak: 1,
      lastActivityAt: completedAt,
    });
    expect(response.body.recentActivity).toHaveLength(1);
    expect(response.body.recentActivity[0]).toMatchObject({
      type: "guess",
      outcome: "win",
      opponents: [{ username: "user1" }],
    });
    expect(unlockedIds(response.body as ProfileInfo)).toStrictEqual(["first-win"]);
    expect(progressById(response.body as ProfileInfo)["hot-streak"]).toMatchObject({
      progress: 1,
      unlockedAt: null,
    });
    expect(progressById(response.body as ProfileInfo)["veteran"]).toMatchObject({ progress: 1 });
  });

  it("should not count a game twice if it is recorded twice", async () => {
    const user0 = (await getUserByUsername("user0"))!.userId;
    const key = activityKey("seed-match-12", user0);
    const record = (await ActivityRepo.find(key))!;
    await ActivityRepo.set(key, record);

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.statistics.overall).toStrictEqual({
      played: 11,
      wins: 9,
      losses: 2,
      draws: 0,
    });
  });
});

describe("POST /api/profile/:username", () => {
  it("should return 400 on ill-formed payloads", async () => {
    const bad = [
      4,
      { bio: "x".repeat(301) },
      { bio: 5 },
      { avatar: "javascript:alert(1)" },
      { avatar: "not a link" },
      { avatar: 3 },
      { theme: "plaid" },
      { theme: 3 },
    ];
    for (const payload of bad) {
      response = await supertest(app).post("/api/profile/user0").send({ auth: auth0, payload });
      expect(response.status, JSON.stringify(payload)).toBe(400);
    }
    response = await supertest(app)
      .post("/api/profile/user0")
      .send({ payload: { bio: "hi" } });
    expect(response.status).toBe(400);
  });

  it("should reject invalid authorization", async () => {
    response = await supertest(app)
      .post("/api/profile/user0")
      .send({ auth: { ...auth0, password: "wrong" }, payload: { bio: "hacked" } });
    expect(response.status).toBe(403);
  });

  it("requires the authorization to match the route", async () => {
    response = await supertest(app)
      .post("/api/profile/user0")
      .send({ auth: auth1, payload: { bio: "hacked" } });
    expect(response.status).toBe(403);

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.details.bio).toBe("Nim enthusiast and proud knight of games.");
  });

  it("should change the bio and keep it for later requests", async () => {
    response = await supertest(app)
      .post("/api/profile/user0")
      .send({ auth: auth0, payload: { bio: "A brand new bio" } });
    expect(response.status).toBe(200);
    expect(response.body.bio).toBe("A brand new bio");

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.details.bio).toBe("A brand new bio");
  });

  it("should set an avatar, keep it when only the bio changes, and remove it with null", async () => {
    const avatar = "https://example.com/me.png";
    response = await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { avatar } });
    expect(response.body.avatar).toBe(avatar);

    response = await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { bio: "Hello" } });
    expect(response.body).toMatchObject({ bio: "Hello", avatar });

    response = await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { avatar: null } });
    expect(response.body.avatar).toBeUndefined();
    expect(response.body.bio).toBe("Hello");

    response = await supertest(app).get("/api/profile/user3");
    expect(response.body.details.avatar).toBeUndefined();
  });

  it("should not change anyone else's profile or the user's statistics", async () => {
    response = await supertest(app)
      .post("/api/profile/user0")
      .send({ auth: auth0, payload: { bio: "Changed", avatar: "https://example.com/a.png" } });

    response = await supertest(app).get("/api/profile/user1");
    expect(response.body.details.bio).toBe("Always up for a round of Number Guesser.");
    expect(response.body.details.avatar).toBeUndefined();

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.statistics.overall.played).toBe(11);
    expect(unlockedIds(response.body as ProfileInfo)).toHaveLength(3);
  });

  it("should set a theme, keep it when other things change, and go back to the default with null", async () => {
    response = await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { theme: "neon" } });
    expect(response.status).toBe(200);
    expect(response.body.customization.theme).toBe("neon");

    response = await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { bio: "Hello" } });
    expect(response.body).toMatchObject({ bio: "Hello", customization: { theme: "neon" } });

    response = await supertest(app).get("/api/profile/user3");
    expect(response.body.details.customization.theme).toBe("neon");

    response = await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { theme: null } });
    expect(response.body.customization.theme).toBeUndefined();
    expect(response.body.bio).toBe("Hello");
  });

  it("should unlock Customizer the first time the theme is changed", async () => {
    response = await supertest(app).get("/api/profile/user3");
    expect(progressById(response.body as ProfileInfo)["customizer"]).toMatchObject({
      progress: 0,
      unlockedAt: null,
    });

    await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { theme: "kawaii" } });

    response = await supertest(app).get("/api/profile/user3");
    const customizer = progressById(response.body as ProfileInfo)["customizer"];
    expect(customizer.progress).toBe(1);
    expect(isDaysAgo(customizer.unlockedAt, 0)).toBe(true);
    expect(unlockedIds(response.body as ProfileInfo)).toStrictEqual(["customizer"]);
  });

  it("should unlock Customizer only once, keeping the first unlock time", async () => {
    await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { theme: "kawaii" } });
    response = await supertest(app).get("/api/profile/user3");
    const first = progressById(response.body as ProfileInfo)["customizer"].unlockedAt;

    await supertest(app)
      .post("/api/profile/user3")
      .send({ auth: auth3, payload: { theme: "sketchbook" } });
    response = await supertest(app).get("/api/profile/user3");
    expect(progressById(response.body as ProfileInfo)["customizer"]).toMatchObject({
      progress: 2,
      unlockedAt: first,
    });
  });

  it("should only count real theme changes toward Customizer", async () => {
    const theme = (payload: object) =>
      supertest(app).post("/api/profile/user3").send({ auth: auth3, payload });
    const customizerProgress = async () => {
      response = await supertest(app).get("/api/profile/user3");
      return progressById(response.body as ProfileInfo)["customizer"].progress;
    };

    // Choosing the default theme when already on it is not a change
    await theme({ theme: null });
    expect(await customizerProgress()).toBe(0);

    await theme({ theme: "arcade" });
    expect(await customizerProgress()).toBe(1);

    // Neither is saving the same theme again, or editing other things
    await theme({ theme: "arcade", bio: "Same theme" });
    await theme({ bio: "Only the bio", avatar: "https://example.com/a.png" });
    expect(await customizerProgress()).toBe(1);
  });

  it("should keep the bio when the display name is changed through the user api", async () => {
    await supertest(app)
      .post("/api/profile/user0")
      .send({ auth: auth0, payload: { bio: "Still here" } });
    response = await supertest(app)
      .post("/api/user/user0")
      .send({ auth: auth0, payload: { display: "Sir Games" } });
    expect(response.status).toBe(200);

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.user.display).toBe("Sir Games");
    expect(response.body.details.bio).toBe("Still here");
  });
});

describe("POST /api/profile/:username appearance", () => {
  // user0 has First Win (Confetti), Hot Streak (Sparkles), and Social Butterfly (Hearts), so those
  // three decorations are unlocked. user3 has no achievements, so every decoration is locked
  const post = (payload: object, auth = auth0) =>
    supertest(app).post(`/api/profile/${auth.username}`).send({ auth, payload });

  it("should set a theme, banner, and decorations in one request, and show them on the profile", async () => {
    response = await post({
      theme: "sketchbook",
      banner: "stars",
      decorations: ["confetti", "hearts"],
    });
    expect(response.status).toBe(200);
    expect(response.body.customization).toMatchObject({
      theme: "sketchbook",
      banner: "stars",
      decorations: ["confetti", "hearts"],
    });

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.details.customization).toMatchObject({
      theme: "sketchbook",
      banner: "stars",
      decorations: ["confetti", "hearts"],
    });
  });

  it("should keep each part when another changes, and remove one with null or an empty list", async () => {
    await post({ theme: "neon", banner: "waves", decorations: ["sparkles"] });

    response = await post({ banner: null });
    expect(response.body.customization.banner).toBeUndefined();
    expect(response.body.customization).toMatchObject({
      theme: "neon",
      decorations: ["sparkles"],
    });

    response = await post({ decorations: [] });
    expect(response.body.customization.decorations).toStrictEqual([]);
    expect(response.body.customization.theme).toBe("neon");
  });

  it("should return 400, and say why, for choices that do not exist", async () => {
    response = await post({ banner: "rainbow" });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Unknown banner");

    response = await post({ decorations: ["fireworks"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Unknown decoration");

    response = await post({ decorations: ["confetti", "sparkles", "hearts"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Choose at most 2 decorations");

    for (const payload of [{ banner: 3 }, { decorations: "confetti" }, { decorations: null }]) {
      response = await post(payload);
      expect(response.status, JSON.stringify(payload)).toBe(400);
    }
  });

  it("should save nothing when part of the update is rejected", async () => {
    response = await post({ bio: "Should not stick", banner: "stars", decorations: ["nope"] });
    expect(response.status).toBe(400);

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.details.bio).toBe("Nim enthusiast and proud knight of games.");
    expect(response.body.details.customization.banner).toBeUndefined();
  });

  it("should not let a player change someone else's appearance", async () => {
    response = await supertest(app)
      .post("/api/profile/user0")
      .send({ auth: auth3, payload: { banner: "stars" } });
    expect(response.status).toBe(403);

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.details.customization.banner).toBeUndefined();
  });

  it("should not unlock Customizer for a banner or decorations, only for a theme", async () => {
    await post({ banner: "pines", decorations: ["sparkles"] });
    response = await supertest(app).get("/api/profile/user0");
    expect(progressById(response.body as ProfileInfo)["customizer"].progress).toBe(0);

    await post({ theme: "kawaii" });
    response = await supertest(app).get("/api/profile/user0");
    expect(progressById(response.body as ProfileInfo)["customizer"].progress).toBe(1);
  });
});

describe("Decorations have to be unlocked", () => {
  const post = (payload: object, auth = auth3) =>
    supertest(app).post(`/api/profile/${auth.username}`).send({ auth, payload });

  it("should list the decorations a player has unlocked on their profile", async () => {
    response = await supertest(app).get("/api/profile/user3");
    expect(response.body.eligible.decorations).toStrictEqual([]);

    response = await supertest(app).get("/api/profile/user0");
    expect([...response.body.eligible.decorations].sort()).toStrictEqual([
      "confetti",
      "hearts",
      "sparkles",
    ]);
  });

  it("should refuse a decoration that is still locked, and say which achievement unlocks it", async () => {
    response = await post({ decorations: ["confetti"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe(
      "The Confetti decoration is locked. Unlock it with the First Win achievement.",
    );

    const locked: [string, string][] = [
      ["sparkles", "Hot Streak"],
      ["snowfall", "Veteran"],
      ["hearts", "Social Butterfly"],
      ["bubbles", "Winner"],
      ["petals", "Customizer"],
    ];
    for (const [decoration, achievement] of locked) {
      response = await post({ decorations: [decoration] });
      expect(response.status, decoration).toBe(400);
      expect(response.body.error, decoration).toContain(`${achievement} achievement`);
    }
  });

  it("should refuse the whole update when only one of the decorations is locked", async () => {
    response = await supertest(app)
      .post("/api/profile/user0")
      .send({
        auth: auth0,
        payload: { bio: "Should not stick", decorations: ["confetti", "snowfall"] },
      });
    expect(response.status).toBe(400);
    expect(response.body.error).toContain("Snowfall decoration is locked");

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.details.bio).toBe("Nim enthusiast and proud knight of games.");
    expect(response.body.details.customization.decorations).toStrictEqual([]);
  });

  it("should allow removing decorations, and a banner or theme, with nothing unlocked", async () => {
    response = await post({ decorations: [], banner: "stars", theme: "arcade" });
    expect(response.status).toBe(200);
  });

  it("should unlock a decoration as soon as its achievement is unlocked", async () => {
    response = await post({ decorations: ["petals"] });
    expect(response.status).toBe(400);

    // Changing the theme for the first time unlocks Customizer, which rewards Petals
    response = await post({ theme: "neon" });
    expect(response.status).toBe(200);

    response = await post({ decorations: ["petals"] });
    expect(response.status).toBe(200);
    expect(response.body.customization.decorations).toStrictEqual(["petals"]);
  });

  it("should not show a saved decoration that is not unlocked", async () => {
    // Saved directly, like a profile from before decorations had to be earned
    await ProfileRepo.set((await getUserByUsername("user3"))!.userId, {
      bio: "",
      customization: { badges: [], showcase: [], decorations: ["confetti", "snowfall"] },
    });

    response = await supertest(app).get("/api/profile/user3");
    expect(response.body.details.customization.decorations).toStrictEqual([]);
  });
});

describe("The achievement showcase", () => {
  // user0 has unlocked First Win, Hot Streak, and Social Butterfly. user3 has unlocked nothing
  const post = (payload: object, auth = auth0) =>
    supertest(app).post(`/api/profile/${auth.username}`).send({ auth, payload });

  it("should save the chosen achievements in order and show them on the profile", async () => {
    response = await post({ showcase: ["social-butterfly", "first-win", "hot-streak"] });
    expect(response.status).toBe(200);
    expect(response.body.customization.showcase).toStrictEqual([
      "social-butterfly",
      "first-win",
      "hot-streak",
    ]);

    // Anyone who looks at the profile sees the same showcase
    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.details.customization.showcase).toStrictEqual([
      "social-butterfly",
      "first-win",
      "hot-streak",
    ]);
  });

  it("should change the order, shorten the showcase, and clear it", async () => {
    await post({ showcase: ["first-win", "hot-streak"] });

    response = await post({ showcase: ["hot-streak", "first-win"] });
    expect(response.body.customization.showcase).toStrictEqual(["hot-streak", "first-win"]);

    response = await post({ showcase: ["first-win"] });
    expect(response.body.customization.showcase).toStrictEqual(["first-win"]);

    response = await post({ showcase: [] });
    expect(response.body.customization.showcase).toStrictEqual([]);
  });

  it("should keep the showcase when something else is saved", async () => {
    await post({ showcase: ["first-win"] });
    response = await post({ bio: "A new bio", banner: "stars" });
    expect(response.body).toMatchObject({
      bio: "A new bio",
      customization: { showcase: ["first-win"], banner: "stars" },
    });
  });

  it("should refuse an achievement that is still locked, and name it", async () => {
    response = await post({ showcase: ["veteran"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("You haven't unlocked the Veteran achievement yet.");

    response = await post({ showcase: ["first-win"] }, auth3);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("You haven't unlocked the First Win achievement yet.");
  });

  it("should refuse the whole update when only one of the achievements is locked", async () => {
    response = await post({ bio: "Should not stick", showcase: ["first-win", "winner"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toContain("Winner achievement");

    response = await supertest(app).get("/api/profile/user0");
    expect(response.body.details.bio).toBe("Nim enthusiast and proud knight of games.");
    expect(response.body.details.customization.showcase).toStrictEqual([]);
  });

  it("should return 400, and say why, for achievements that do not exist or too many", async () => {
    response = await post({ showcase: ["legend"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Unknown achievement");

    response = await post({ showcase: ["first-win", "hot-streak", "social-butterfly", "winner"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Choose at most 3 achievements to showcase");

    for (const payload of [{ showcase: "first-win" }, { showcase: null }, { showcase: [3] }]) {
      response = await post(payload);
      expect(response.status, JSON.stringify(payload)).toBe(400);
    }
  });

  it("should not let a player change someone else's showcase", async () => {
    response = await supertest(app)
      .post("/api/profile/user0")
      .send({ auth: auth3, payload: { showcase: [] } });
    expect(response.status).toBe(403);
  });

  it("should unlock an achievement for the showcase as soon as it is earned", async () => {
    response = await post({ showcase: ["customizer"] }, auth3);
    expect(response.status).toBe(400);

    await post({ theme: "neon" }, auth3);
    response = await post({ showcase: ["customizer"] }, auth3);
    expect(response.status).toBe(200);
    expect(response.body.customization.showcase).toStrictEqual(["customizer"]);
  });

  it("should not show a saved achievement that is not unlocked", async () => {
    await ProfileRepo.set((await getUserByUsername("user3"))!.userId, {
      bio: "",
      customization: { badges: [], decorations: [], showcase: ["first-win", "winner"] },
    });

    response = await supertest(app).get("/api/profile/user3");
    expect(response.body.details.customization.showcase).toStrictEqual([]);
  });
});

describe("Choosing a title", () => {
  // user2 has unlocked the Winner title. user0 and user3 have unlocked no titles
  const post = (payload: unknown, auth = auth0) =>
    supertest(app).post(`/api/profile/${auth.username}`).send({ auth, payload });

  it("should list the titles a player has unlocked", async () => {
    expect((await profileOf("user2")).eligible.titles).toContain("Winner");
    expect((await profileOf("user0")).eligible.titles).toStrictEqual([]);
    expect((await profileOf("user3")).eligible.titles).toStrictEqual([]);
  });

  it("should save an unlocked title and show it to everyone", async () => {
    response = await post({ title: "Winner" }, auth2);
    expect(response.status).toBe(200);
    expect(response.body.customization.title).toBe("Winner");
    expect((await profileOf("user2")).details.customization.title).toBe("Winner");
  });

  it("should remove the title when it is set to null", async () => {
    await post({ title: "Winner" }, auth2);
    response = await post({ title: null }, auth2);
    expect(response.status).toBe(200);
    expect(response.body.customization).not.toHaveProperty("title");
    expect((await profileOf("user2")).details.customization).not.toHaveProperty("title");
  });

  it("should refuse a locked title, and say which achievement unlocks it", async () => {
    response = await post({ title: "Veteran" }, auth2);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe(
      "The Veteran title is locked. Unlock it with the Veteran achievement.",
    );

    response = await post({ title: "Winner" }, auth3);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe(
      "The Winner title is locked. Unlock it with the Winner achievement.",
    );
  });

  it("should return 400 for titles that don't exist or aren't text", async () => {
    for (const title of ["Legend", ""]) {
      response = await post({ title });
      expect(response.status, title).toBe(400);
      expect(response.body.error).toBe("Unknown title");
    }
    response = await post({ title: 3 });
    expect(response.status).toBe(400);
  });

  it("should refuse the whole update when the title is locked", async () => {
    response = await post({ bio: "Should not stick", title: "Winner" });
    expect(response.status).toBe(400);
    expect((await profileOf("user0")).details.bio).toBe(
      "Nim enthusiast and proud knight of games.",
    );
  });
});

describe("Choosing badges", () => {
  // user0 has unlocked the flame and butterfly badges. user3 has unlocked none
  const post = (payload: unknown, auth = auth0) =>
    supertest(app).post(`/api/profile/${auth.username}`).send({ auth, payload });

  it("should list the badges a player has unlocked", async () => {
    expect([...(await profileOf("user0")).eligible.badges].sort()).toStrictEqual([
      "butterfly",
      "flame",
    ]);
    expect((await profileOf("user3")).eligible.badges).toStrictEqual([]);
  });

  it("should save unlocked badges and show them to everyone", async () => {
    response = await post({ badges: ["butterfly", "flame"] });
    expect(response.status).toBe(200);
    expect(response.body.customization.badges).toStrictEqual(["butterfly", "flame"]);
    expect((await profileOf("user0")).details.customization.badges).toStrictEqual([
      "butterfly",
      "flame",
    ]);
  });

  it("should drop repeated badges, and clear them with the empty list", async () => {
    response = await post({ badges: ["flame", "flame"] });
    expect(response.body.customization.badges).toStrictEqual(["flame"]);

    response = await post({ badges: [] });
    expect(response.body.customization.badges).toStrictEqual([]);
  });

  it("should refuse a locked badge, and say which achievement unlocks it", async () => {
    response = await post({ badges: ["flame", "trophy"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe(
      "The Winner badge is locked. Unlock it with the Winner achievement.",
    );

    response = await post({ badges: ["flame"] }, auth3);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe(
      "The Hot Streak badge is locked. Unlock it with the Hot Streak achievement.",
    );
  });

  it("should return 400 for badges that don't exist or aren't a list of text", async () => {
    response = await post({ badges: ["crown"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Unknown badge");

    for (const payload of [{ badges: "flame" }, { badges: null }, { badges: [3] }]) {
      response = await post(payload);
      expect(response.status, JSON.stringify(payload)).toBe(400);
    }
  });
});

describe("Saved titles and badges", () => {
  const post = (payload: unknown, auth = auth0) =>
    supertest(app).post(`/api/profile/${auth.username}`).send({ auth, payload });

  it("should keep the title and badges when something else is saved", async () => {
    await post({ title: "Winner", badges: ["trophy"] }, auth2);
    response = await post({ bio: "A new bio", banner: "stars" }, auth2);
    expect(response.body).toMatchObject({
      bio: "A new bio",
      customization: { title: "Winner", badges: ["trophy"], banner: "stars" },
    });
  });

  it("should not count toward the Customizer achievement", async () => {
    await post({ badges: ["flame"] });
    const customizer = (await profileOf("user0")).achievements.find(
      ({ definition }) => definition.id === "customizer",
    );
    expect(customizer?.progress.unlockedAt).toBeNull();
  });

  it("should not let a player change someone else's title or badges", async () => {
    response = await supertest(app)
      .post("/api/profile/user2")
      .send({ auth: auth0, payload: { title: null, badges: [] } });
    expect(response.status).toBe(403);
  });

  it("should not show a saved title or badge that is not unlocked", async () => {
    await ProfileRepo.set((await getUserByUsername("user3"))!.userId, {
      bio: "",
      customization: {
        title: "Winner",
        badges: ["trophy", "flame"],
        showcase: [],
        decorations: [],
      },
    });

    const { customization } = (await profileOf("user3")).details;
    expect(customization).not.toHaveProperty("title");
    expect(customization.badges).toStrictEqual([]);
  });
});
