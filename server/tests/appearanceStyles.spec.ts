import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROFILE_BANNERS, PROFILE_DECORATIONS, PROFILE_THEMES } from "@gamenite/shared";

/** The text of one of the client's stylesheets for profile appearance */
function stylesheet(name: string): string {
  return readFileSync(`${import.meta.dirname}/../../client/src/components/${name}`, "utf-8");
}

const PROFILE_CSS = stylesheet("Profile.css");
const THEMES_CSS = stylesheet("ProfileThemes.css");
const APPEARANCE_CSS = stylesheet("Appearance.css");

/** The variables that make up a theme, which the shared rules in ProfileThemes.css use */
const THEME_VARIABLES = [
  "--profile-accent",
  "--profile-accent-2",
  "--profile-tint",
  "--profile-bg",
  "--profile-surface",
  "--profile-text",
  "--profile-muted",
  "--profile-link",
  "--profile-line",
  "--profile-border",
  "--profile-radius",
  "--profile-shadow",
  "--profile-font",
  "--profile-button",
  "--profile-button-text",
  "--profile-heading-shadow",
  "--profile-heading-spacing",
  "--profile-heading-case",
  "--profile-avatar-radius",
];

/** The text of the first block that starts with a selector, up to its closing brace */
function blockOf(css: string, selector: string): string | null {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) return null;
  return css.slice(start, css.indexOf("\n}", start));
}

describe("the styles for every appearance option", () => {
  it("gives every theme every variable the shared rules need, and turns the rules on for it", () => {
    expect(PROFILE_THEMES.length).toBe(6);
    for (const theme of PROFILE_THEMES) {
      const block = blockOf(THEMES_CSS, `[data-profile-theme="${theme}"]`);
      expect(block, `${theme} has no styles`).not.toBeNull();
      for (const variable of THEME_VARIABLES) {
        expect(block, `${theme} does not set ${variable}`).toContain(`${variable}:`);
      }
      // The shared rules only apply to the themes that are listed in the `:is(...)` list
      expect(THEMES_CSS, `${theme} is not in the list of themes`).toMatch(
        new RegExp(`:is\\([^)]*\\[data-profile-theme="${theme}"\\]`),
      );
    }
  });

  it("has no styles left over for a theme that does not exist", () => {
    const styled = [...THEMES_CSS.matchAll(/^\[data-profile-theme="([a-z0-9]+)"\] \{/gm)].map(
      (match) => match[1],
    );
    expect(styled.sort()).toStrictEqual([...PROFILE_THEMES].sort());
    expect(PROFILE_CSS).not.toMatch(/\[data-profile-theme="[a-z0-9]+"\] \{/);
  });

  it("makes every theme different from the others", () => {
    // Two themes with the same background, font, or border would look alike
    for (const variable of [
      "--profile-bg",
      "--profile-font",
      "--profile-border",
      "--profile-accent",
    ]) {
      const values = PROFILE_THEMES.map((theme) => {
        const block = blockOf(THEMES_CSS, `[data-profile-theme="${theme}"]`) ?? "";
        return block.split(`${variable}:`)[1]?.split(";")[0].replace(/\s+/g, " ").trim();
      });
      expect(new Set(values).size, variable).toBe(PROFILE_THEMES.length);
    }
  });

  it("has a style for every banner", () => {
    for (const banner of PROFILE_BANNERS) {
      expect(APPEARANCE_CSS, banner).toContain(`[data-profile-banner="${banner}"]`);
    }
  });

  it("has a style and an animation for every decoration", () => {
    for (const decoration of PROFILE_DECORATIONS) {
      expect(APPEARANCE_CSS, decoration).toContain(`.decoration-${decoration}`);
    }
    expect(APPEARANCE_CSS.match(/animation:/g)?.length ?? 0).toBeGreaterThanOrEqual(
      PROFILE_DECORATIONS.length,
    );
  });

  it("keeps still for players who ask for less motion", () => {
    expect(APPEARANCE_CSS).toContain("prefers-reduced-motion: reduce");
    expect(THEMES_CSS).toContain("prefers-reduced-motion: reduce");
  });
});
