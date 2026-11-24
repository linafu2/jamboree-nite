import { describe, expect, it, vi } from "vitest";
import { ProfileRepo } from "../../src/repository.ts";
import {
  getRecordedProgress,
  recordAchievementProgress,
} from "../../src/services/achievement.service.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  findLockedBadge,
  findLockedDecoration,
  findLockedShowcase,
  findLockedTitle,
  getProfileDetails,
  getProfileInfo,
  updateProfile,
} from "../../src/services/profile.service.ts";

const defaultCustomization = { badges: [], showcase: [], decorations: [] };

/** The id of one of the example users, who all start with no saved profile except user0 and user1 */
async function idOf(username: string): Promise<string> {
  const user = await getUserByUsername(username);
  if (!user) throw new Error(`Missing test user ${username}`);
  return user.userId;
}

describe("Saving a profile", () => {
  it("stores exactly what was saved, with nothing undefined", async () => {
    const userId = await idOf("user3");
    await updateProfile("user3", {
      bio: "hello",
      avatar: "https://example.com/a.png",
      theme: "neon",
    });

    expect(await ProfileRepo.get(userId)).toStrictEqual({
      bio: "hello",
      avatar: "https://example.com/a.png",
      customization: { ...defaultCustomization, theme: "neon" },
    });
  });

  it("does not store an avatar or theme that was removed", async () => {
    const userId = await idOf("user3");
    await updateProfile("user3", { avatar: "https://example.com/a.png", theme: "kawaii" });
    await updateProfile("user3", { avatar: null, theme: null });

    expect(await ProfileRepo.get(userId)).toStrictEqual({
      bio: "",
      customization: defaultCustomization,
    });
  });

  it("keeps what was saved when the profile is read again", async () => {
    await updateProfile("user3", { bio: "kept", theme: "sketchbook" });

    const profile = await getProfileInfo("user3");
    expect(profile?.details).toStrictEqual({
      bio: "kept",
      customization: { ...defaultCustomization, theme: "sketchbook" },
    });
  });
});

describe("Saving a profile twice at once", () => {
  it("keeps both changes when they touch different fields", async () => {
    await Promise.all([
      updateProfile("user3", { bio: "new bio" }),
      updateProfile("user3", { avatar: "https://example.com/a.png" }),
      updateProfile("user3", { theme: "arcade" }),
    ]);

    expect(await getProfileDetails(await idOf("user3"))).toStrictEqual({
      bio: "new bio",
      avatar: "https://example.com/a.png",
      customization: { ...defaultCustomization, theme: "arcade" },
    });
  });

  it("applies changes to the same field in the order they were made", async () => {
    await Promise.all([
      updateProfile("user3", { bio: "first" }),
      updateProfile("user3", { bio: "second" }),
      updateProfile("user3", { bio: "third" }),
    ]);

    expect((await getProfileDetails(await idOf("user3"))).bio).toBe("third");
  });

  it("counts a theme change once, even if it is asked for twice at the same time", async () => {
    const userId = await idOf("user3");
    await Promise.all([
      updateProfile("user3", { theme: "neon" }),
      updateProfile("user3", { theme: "neon" }),
    ]);

    const customizer = (await getRecordedProgress(userId)).find(
      ({ achievementId }) => achievementId === "customizer",
    );
    expect(customizer?.progress).toBe(1);
  });

  it("does not make saves by different users wait for each other", async () => {
    await Promise.all([
      updateProfile("user3", { bio: "three" }),
      updateProfile("user4", { bio: "four" }),
    ]);

    expect((await getProfileDetails(await idOf("user3"))).bio).toBe("three");
    expect((await getProfileDetails(await idOf("user4"))).bio).toBe("four");
  });

  it("goes on with later saves after one fails", async () => {
    const userId = await idOf("user3");
    const failing = vi.spyOn(ProfileRepo, "set").mockRejectedValueOnce(new Error("disk is full"));

    const [first, second] = await Promise.allSettled([
      updateProfile("user3", { bio: "lost" }),
      updateProfile("user3", { bio: "saved" }),
    ]);
    failing.mockRestore();

    expect(first).toMatchObject({ status: "rejected" });
    expect(second).toMatchObject({ status: "fulfilled" });
    expect((await getProfileDetails(userId)).bio).toBe("saved");
  });

  it("still rejects a user that does not exist", async () => {
    await expect(updateProfile("nobody", { bio: "hi" })).rejects.toThrow("No user nobody");
  });
});

describe("Reading a stored profile that is damaged", () => {
  it("reads a profile without customization, like one from an older version, as the default", async () => {
    const userId = await idOf("user3");
    await ProfileRepo.set(userId, { bio: "legacy" } as never);

    expect(await getProfileDetails(userId)).toStrictEqual({
      bio: "legacy",
      customization: defaultCustomization,
    });
  });

  it("replaces fields of the wrong type with their defaults", async () => {
    const userId = await idOf("user3");
    await ProfileRepo.set(userId, {
      bio: 7,
      avatar: 3,
      customization: { badges: "x" },
    } as never);

    expect(await getProfileDetails(userId)).toStrictEqual({
      bio: "",
      customization: defaultCustomization,
    });
  });

  it("does not show an avatar that is not a web link", async () => {
    const userId = await idOf("user3");
    await ProfileRepo.set(userId, {
      bio: "hi",
      avatar: "javascript:alert(1)",
      customization: defaultCustomization,
    });

    expect(await getProfileDetails(userId)).toStrictEqual({
      bio: "hi",
      customization: defaultCustomization,
    });
  });

  it("keeps the parts that are fine", async () => {
    const userId = await idOf("user3");
    await ProfileRepo.set(userId, {
      bio: "fine",
      avatar: "https://example.com/a.png",
      customization: { ...defaultCustomization, theme: "kawaii", title: "Champ" },
    });

    expect(await getProfileDetails(userId)).toStrictEqual({
      bio: "fine",
      avatar: "https://example.com/a.png",
      customization: { ...defaultCustomization, theme: "kawaii", title: "Champ" },
    });
  });

  it("still builds the whole profile page", async () => {
    await ProfileRepo.set(await idOf("user3"), { bio: "legacy" } as never);

    const profile = await getProfileInfo("user3");
    expect(profile?.details.customization).toStrictEqual(defaultCustomization);
    expect(profile?.statistics.overall.played).toBe(0);
  });
});

describe("Saving a profile's banner and decorations", () => {
  it("stores the banner and decorations, in the order they were chosen", async () => {
    const userId = await idOf("user3");
    await updateProfile("user3", { banner: "stars", decorations: ["sparkles", "confetti"] });

    expect(await ProfileRepo.get(userId)).toStrictEqual({
      bio: "",
      customization: {
        ...defaultCustomization,
        banner: "stars",
        decorations: ["sparkles", "confetti"],
      },
    });
  });

  it("does not store a banner that was removed, and removes every decoration with an empty list", async () => {
    const userId = await idOf("user3");
    await updateProfile("user3", { banner: "waves", decorations: ["snowfall"] });
    await updateProfile("user3", { banner: null, decorations: [] });

    expect(await ProfileRepo.get(userId)).toStrictEqual({
      bio: "",
      customization: defaultCustomization,
    });
  });

  it("replaces the whole list of decorations rather than adding to it", async () => {
    await updateProfile("user3", { decorations: ["confetti", "sparkles"] });
    const details = await updateProfile("user3", { decorations: ["bubbles"] });

    expect(details.customization.decorations).toStrictEqual(["bubbles"]);
  });

  it("keeps the banner and decorations when other things change, and the other way around", async () => {
    await updateProfile("user3", {
      theme: "kawaii",
      banner: "pines",
      decorations: ["snowfall"],
      bio: "first",
    });

    const afterBio = await updateProfile("user3", { bio: "second" });
    expect(afterBio.customization).toStrictEqual({
      ...defaultCustomization,
      theme: "kawaii",
      banner: "pines",
      decorations: ["snowfall"],
    });

    const afterBanner = await updateProfile("user3", { banner: "dunes" });
    expect(afterBanner).toStrictEqual({
      bio: "second",
      customization: {
        ...defaultCustomization,
        theme: "kawaii",
        banner: "dunes",
        decorations: ["snowfall"],
      },
    });
  });

  it("shows the banner and the decorations that have been unlocked on the profile page", async () => {
    // Social Butterfly, which rewards the Hearts decoration
    await recordAchievementProgress(await idOf("user3"), "social-butterfly", 5);
    await updateProfile("user3", { banner: "stars", decorations: ["hearts"] });

    const profile = await getProfileInfo("user3");
    expect(profile?.details.customization).toMatchObject({
      banner: "stars",
      decorations: ["hearts"],
    });
    expect(profile?.eligible.decorations).toStrictEqual(["hearts"]);
  });

  it("does not count a banner or decoration change toward Customizer, only a theme change", async () => {
    const userId = await idOf("user3");
    await updateProfile("user3", { banner: "stars", decorations: ["confetti", "sparkles"] });
    const progress = async () =>
      (await getRecordedProgress(userId)).find(
        ({ achievementId }) => achievementId === "customizer",
      )?.progress;
    expect(await progress()).toBeUndefined();

    await updateProfile("user3", { theme: "neon", banner: "waves" });
    expect(await progress()).toBe(1);
  });

  it("keeps both changes when a banner and decorations are saved at the same time", async () => {
    await Promise.all([
      updateProfile("user3", { banner: "dunes" }),
      updateProfile("user3", { decorations: ["bubbles", "sparkles"] }),
    ]);

    expect((await getProfileDetails(await idOf("user3"))).customization).toStrictEqual({
      ...defaultCustomization,
      banner: "dunes",
      decorations: ["bubbles", "sparkles"],
    });
  });

  it("keeps a banner but hides decorations that have not been unlocked", async () => {
    // Banners are open to everyone, but each decoration has to be earned
    await updateProfile("user4", { banner: "stars", decorations: ["confetti"] });

    const profile = await getProfileInfo("user4");
    expect(profile?.eligible).toStrictEqual({
      titles: [],
      badges: [],
      showcase: [],
      decorations: [],
    });
    expect(profile?.details.customization.banner).toBe("stars");
    expect(profile?.details.customization.decorations).toStrictEqual([]);
  });
});

describe("Saving an aesthetic appearance", () => {
  it("stores an aesthetic theme with a matching banner and decorations", async () => {
    const details = await updateProfile("user3", {
      theme: "kawaii",
      banner: "clouds",
      decorations: ["hearts", "petals"],
    });

    expect(details.customization).toStrictEqual({
      ...defaultCustomization,
      theme: "kawaii",
      banner: "clouds",
      decorations: ["hearts", "petals"],
    });
  });

  it("counts a change to an aesthetic theme toward Customizer, like any theme", async () => {
    const userId = await idOf("user3");
    await updateProfile("user3", { theme: "neon" });
    await updateProfile("user3", { theme: "arcade" });

    const customizer = (await getRecordedProgress(userId)).find(
      ({ achievementId }) => achievementId === "customizer",
    );
    expect(customizer?.progress).toBe(2);
  });
});

describe("A profile saved with a theme that is no longer offered", () => {
  it("reads as having no theme, and keeps everything else", async () => {
    const userId = await idOf("user3");
    await ProfileRepo.set(userId, {
      bio: "from before",
      customization: { ...defaultCustomization, theme: "ocean", banner: "stars" },
    });

    expect(await getProfileDetails(userId)).toStrictEqual({
      bio: "from before",
      customization: { ...defaultCustomization, banner: "stars" },
    });
    expect((await getProfileInfo("user3"))?.details.customization.theme).toBeUndefined();
  });

  it("lets the player pick a new theme, which counts toward Customizer", async () => {
    const userId = await idOf("user3");
    await ProfileRepo.set(userId, {
      bio: "",
      customization: { ...defaultCustomization, theme: "midnight" },
    });

    const details = await updateProfile("user3", { theme: "cottagecore" });
    expect(details.customization.theme).toBe("cottagecore");
    const customizer = (await getRecordedProgress(userId)).find(
      ({ achievementId }) => achievementId === "customizer",
    );
    expect(customizer?.progress).toBe(1);
  });

  it("drops the old theme the next time the profile is saved", async () => {
    const userId = await idOf("user3");
    await ProfileRepo.set(userId, {
      bio: "",
      customization: { ...defaultCustomization, theme: "forest" },
    });

    await updateProfile("user3", { bio: "new bio" });
    expect(await ProfileRepo.get(userId)).toStrictEqual({
      bio: "new bio",
      customization: defaultCustomization,
    });
  });
});

describe("Saving each of the themes", () => {
  it("accepts every theme this version offers", async () => {
    for (const theme of [
      "neon",
      "kawaii",
      "sketchbook",
      "arcade",
      "cottagecore",
      "academia",
    ] as const) {
      const details = await updateProfile("user3", { theme });
      expect(details.customization.theme, theme).toBe(theme);
    }
  });
});

describe("Finding a decoration that has not been unlocked", () => {
  it("finds nothing when there is nothing to check", async () => {
    expect(await findLockedDecoration("user3", [])).toBeNull();
  });

  it("finds every decoration locked for a player with no achievements", async () => {
    for (const decoration of ["confetti", "sparkles", "snowfall", "hearts", "bubbles", "petals"]) {
      expect(await findLockedDecoration("user3", [decoration]), decoration).toBe(decoration);
    }
  });

  it("finds the first locked one in a list, and none once they are all unlocked", async () => {
    // user0 has First Win (Confetti), Hot Streak (Sparkles), and Social Butterfly (Hearts)
    expect(await findLockedDecoration("user0", ["confetti", "hearts"])).toBeNull();
    expect(await findLockedDecoration("user0", ["confetti", "bubbles", "snowfall"])).toBe(
      "bubbles",
    );
  });

  it("unlocks a decoration the moment its achievement is unlocked", async () => {
    expect(await findLockedDecoration("user3", ["petals"])).toBe("petals");
    // Changing the theme unlocks Customizer, which rewards Petals
    await updateProfile("user3", { theme: "kawaii" });
    expect(await findLockedDecoration("user3", ["petals"])).toBeNull();
  });

  it("does not know a decoration that does not exist", async () => {
    expect(await findLockedDecoration("user0", ["fireworks"])).toBe("fireworks");
  });

  it("throws for a player who does not exist", async () => {
    await expect(findLockedDecoration("nobody", ["confetti"])).rejects.toThrow("No user nobody");
  });
});

describe("Saving a profile's achievement showcase", () => {
  it("stores the showcase in the order it was chosen", async () => {
    const details = await updateProfile("user0", { showcase: ["social-butterfly", "first-win"] });
    expect(details.customization.showcase).toStrictEqual(["social-butterfly", "first-win"]);
    expect(await ProfileRepo.get(await idOf("user0"))).toMatchObject({
      customization: { showcase: ["social-butterfly", "first-win"] },
    });
  });

  it("replaces the whole showcase, and removes it with an empty list", async () => {
    await updateProfile("user0", { showcase: ["first-win", "hot-streak"] });
    expect(
      (await updateProfile("user0", { showcase: ["hot-streak"] })).customization.showcase,
    ).toStrictEqual(["hot-streak"]);
    expect((await updateProfile("user0", { showcase: [] })).customization.showcase).toStrictEqual(
      [],
    );
  });

  it("keeps the showcase when other things change, and the other way around", async () => {
    await updateProfile("user0", { showcase: ["first-win"], bio: "first" });
    const afterBio = await updateProfile("user0", { bio: "second", theme: "neon" });
    expect(afterBio.customization).toMatchObject({ showcase: ["first-win"], theme: "neon" });

    const afterShowcase = await updateProfile("user0", { showcase: ["hot-streak"] });
    expect(afterShowcase).toMatchObject({
      bio: "second",
      customization: { showcase: ["hot-streak"], theme: "neon" },
    });
  });

  it("shows the showcase on the profile page, in order, with only what is unlocked", async () => {
    // user0 has unlocked First Win, Hot Streak, and Social Butterfly, but not Veteran
    await ProfileRepo.set(await idOf("user0"), {
      bio: "",
      customization: {
        badges: [],
        decorations: [],
        showcase: ["hot-streak", "veteran", "first-win"],
      },
    });
    const profile = await getProfileInfo("user0");
    expect(profile?.details.customization.showcase).toStrictEqual(["hot-streak", "first-win"]);
  });

  it("does not count a showcase change toward Customizer", async () => {
    const userId = await idOf("user0");
    await updateProfile("user0", { showcase: ["first-win"] });
    const customizer = (await getRecordedProgress(userId)).find(
      ({ achievementId }) => achievementId === "customizer",
    );
    expect(customizer?.progress ?? 0).toBe(0);
  });

  it("keeps both changes when a showcase and a banner are saved at the same time", async () => {
    await Promise.all([
      updateProfile("user0", { showcase: ["first-win", "hot-streak"] }),
      updateProfile("user0", { banner: "dunes" }),
    ]);
    expect((await getProfileDetails(await idOf("user0"))).customization).toMatchObject({
      showcase: ["first-win", "hot-streak"],
      banner: "dunes",
    });
  });
});

describe("Finding a showcase achievement that has not been unlocked", () => {
  it("finds nothing when there is nothing to check", async () => {
    expect(await findLockedShowcase("user3", [])).toBeNull();
  });

  it("finds every achievement locked for a player who has none", async () => {
    for (const id of ["first-win", "hot-streak", "veteran", "social-butterfly", "winner"]) {
      expect(await findLockedShowcase("user3", [id]), id).toBe(id);
    }
  });

  it("finds the first locked one in a list, and none once they are all unlocked", async () => {
    expect(await findLockedShowcase("user0", ["first-win", "social-butterfly"])).toBeNull();
    expect(await findLockedShowcase("user0", ["first-win", "winner", "veteran"])).toBe("winner");
  });

  it("unlocks an achievement for the showcase as soon as it is unlocked", async () => {
    expect(await findLockedShowcase("user3", ["customizer"])).toBe("customizer");
    await updateProfile("user3", { theme: "kawaii" });
    expect(await findLockedShowcase("user3", ["customizer"])).toBeNull();
  });

  it("throws for a player who does not exist", async () => {
    await expect(findLockedShowcase("nobody", ["first-win"])).rejects.toThrow("No user nobody");
  });
});

describe("findLockedTitle", () => {
  // user2 has unlocked the Winner title. user3 has unlocked nothing
  it("finds nothing locked for a title the player has unlocked", async () => {
    expect(await findLockedTitle("user2", "Winner")).toBeNull();
  });

  it("returns a title the player has not unlocked", async () => {
    expect(await findLockedTitle("user2", "Veteran")).toBe("Veteran");
    expect(await findLockedTitle("user3", "Winner")).toBe("Winner");
  });

  it("throws for a player who doesn't exist", async () => {
    await expect(findLockedTitle("nobody", "Winner")).rejects.toThrow("No user nobody");
  });
});

describe("findLockedBadge", () => {
  // user0 has unlocked the flame and butterfly badges. user3 has unlocked none
  it("finds nothing locked when every badge is unlocked, or there are none", async () => {
    expect(await findLockedBadge("user0", ["flame", "butterfly"])).toBeNull();
    expect(await findLockedBadge("user3", [])).toBeNull();
  });

  it("returns the first badge the player has not unlocked", async () => {
    expect(await findLockedBadge("user0", ["flame", "trophy"])).toBe("trophy");
    expect(await findLockedBadge("user3", ["butterfly", "flame"])).toBe("butterfly");
  });
});

describe("Saving a title and badges", () => {
  it("saves them, and reads them back the same way", async () => {
    const details = await updateProfile("user2", { title: "Winner", badges: ["trophy"] });
    expect(details.customization).toMatchObject({ title: "Winner", badges: ["trophy"] });
    expect(await getProfileDetails(await idOf("user2"))).toStrictEqual(details);
  });

  it("leaves them alone when an update doesn't mention them", async () => {
    await updateProfile("user2", { title: "Winner", badges: ["trophy"] });
    const details = await updateProfile("user2", { bio: "Hi" });
    expect(details.customization).toMatchObject({ title: "Winner", badges: ["trophy"] });
  });

  it("removes the title when it is null, and the badges with the empty list", async () => {
    await updateProfile("user2", { title: "Winner", badges: ["trophy"] });
    const details = await updateProfile("user2", { title: null, badges: [] });
    expect(details.customization).not.toHaveProperty("title");
    expect(details.customization.badges).toStrictEqual([]);
  });

  it("keeps the other customization when the title and badges change", async () => {
    await updateProfile("user0", { banner: "stars", showcase: ["first-win"] });
    const details = await updateProfile("user0", { badges: ["flame"] });
    expect(details.customization).toMatchObject({
      banner: "stars",
      showcase: ["first-win"],
      badges: ["flame"],
    });
  });
});
