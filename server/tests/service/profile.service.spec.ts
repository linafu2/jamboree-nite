import { describe, expect, it, vi } from "vitest";
import { ProfileRepo } from "../../src/repository.ts";
import { getRecordedProgress } from "../../src/services/achievement.service.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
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
      theme: "ocean",
    });

    expect(await ProfileRepo.get(userId)).toStrictEqual({
      bio: "hello",
      avatar: "https://example.com/a.png",
      customization: { ...defaultCustomization, theme: "ocean" },
    });
  });

  it("does not store an avatar or theme that was removed", async () => {
    const userId = await idOf("user3");
    await updateProfile("user3", { avatar: "https://example.com/a.png", theme: "forest" });
    await updateProfile("user3", { avatar: null, theme: null });

    expect(await ProfileRepo.get(userId)).toStrictEqual({
      bio: "",
      customization: defaultCustomization,
    });
  });

  it("keeps what was saved when the profile is read again", async () => {
    await updateProfile("user3", { bio: "kept", theme: "sunset" });

    const profile = await getProfileInfo("user3");
    expect(profile?.details).toStrictEqual({
      bio: "kept",
      customization: { ...defaultCustomization, theme: "sunset" },
    });
  });
});

describe("Saving a profile twice at once", () => {
  it("keeps both changes when they touch different fields", async () => {
    await Promise.all([
      updateProfile("user3", { bio: "new bio" }),
      updateProfile("user3", { avatar: "https://example.com/a.png" }),
      updateProfile("user3", { theme: "midnight" }),
    ]);

    expect(await getProfileDetails(await idOf("user3"))).toStrictEqual({
      bio: "new bio",
      avatar: "https://example.com/a.png",
      customization: { ...defaultCustomization, theme: "midnight" },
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
      updateProfile("user3", { theme: "ocean" }),
      updateProfile("user3", { theme: "ocean" }),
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
      customization: { ...defaultCustomization, theme: "forest", title: "Champ" },
    });

    expect(await getProfileDetails(userId)).toStrictEqual({
      bio: "fine",
      avatar: "https://example.com/a.png",
      customization: { ...defaultCustomization, theme: "forest", title: "Champ" },
    });
  });

  it("still builds the whole profile page", async () => {
    await ProfileRepo.set(await idOf("user3"), { bio: "legacy" } as never);

    const profile = await getProfileInfo("user3");
    expect(profile?.details.customization).toStrictEqual(defaultCustomization);
    expect(profile?.statistics.overall.played).toBe(0);
  });
});
