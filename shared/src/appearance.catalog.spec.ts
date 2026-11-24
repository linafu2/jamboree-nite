import { describe, expect, it } from "vitest";
import {
  MAX_PROFILE_DECORATIONS,
  PROFILE_BANNERS,
  PROFILE_BANNER_OPTIONS,
  PROFILE_DECORATIONS,
  PROFILE_DECORATION_OPTIONS,
  PROFILE_THEMES,
  PROFILE_THEME_OPTIONS,
} from "./index.ts";

describe("the appearance options", () => {
  it("lists every theme, banner, and decoration once, in the same order as their ids", () => {
    expect(PROFILE_THEME_OPTIONS.map(({ id }) => id)).toStrictEqual([...PROFILE_THEMES]);
    expect(PROFILE_BANNER_OPTIONS.map(({ id }) => id)).toStrictEqual([...PROFILE_BANNERS]);
    expect(PROFILE_DECORATION_OPTIONS.map(({ id }) => id)).toStrictEqual([...PROFILE_DECORATIONS]);
  });

  it("gives every option a name and a description to show", () => {
    const everyOption = [
      ...PROFILE_THEME_OPTIONS,
      ...PROFILE_BANNER_OPTIONS,
      ...PROFILE_DECORATION_OPTIONS,
    ];
    for (const { id, name, description } of everyOption) {
      expect(name.trim(), id).not.toBe("");
      expect(description.trim(), id).not.toBe("");
    }
  });

  it("gives every decoration an icon", () => {
    for (const { id, icon } of PROFILE_DECORATION_OPTIONS) {
      expect(icon.trim(), id).not.toBe("");
    }
  });

  it("names each option in a way that tells it apart from the others in its group", () => {
    for (const options of [
      PROFILE_THEME_OPTIONS,
      PROFILE_BANNER_OPTIONS,
      PROFILE_DECORATION_OPTIONS,
    ]) {
      const names = options.map(({ name }) => name);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("has more decorations than can be shown at once, so the limit means something", () => {
    expect(PROFILE_DECORATIONS.length).toBeGreaterThan(MAX_PROFILE_DECORATIONS);
  });

  it("writes ids in lowercase letters and digits, because they are used in CSS and in saved profiles", () => {
    for (const id of [...PROFILE_THEMES, ...PROFILE_BANNERS, ...PROFILE_DECORATIONS]) {
      expect(id).toMatch(/^[a-z][a-z0-9]*$/);
    }
  });

  it("offers exactly the six aesthetic themes", () => {
    expect([...PROFILE_THEMES]).toStrictEqual([
      "neon",
      "kawaii",
      "sketchbook",
      "arcade",
      "cottagecore",
      "academia",
    ]);
  });
});
