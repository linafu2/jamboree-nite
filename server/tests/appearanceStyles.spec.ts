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
const APP_CSS = stylesheet("AppThemes.css");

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
  "--profile-read",
  "--profile-win",
  "--profile-loss",
  "--profile-tag",
];

type Rgb = [number, number, number];

/** What one theme sets for a variable, like "#fff" or "rgb(255 255 255 / 0.5)" */
function themeValue(theme: string, variable: string): string {
  const block = blockOf(THEMES_CSS, `[data-profile-theme="${theme}"]`) ?? "";
  return (block.split(`${variable}:`)[1]?.split(";")[0] ?? "").replace(/\s+/g, " ").trim();
}

/** A hex color or an `rgb(r g b / a)` color, drawn over a background. "transparent" is the background */
function colorOf(value: string, over: Rgb): Rgb {
  if (value === "transparent") return over;
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    // #fff means #ffffff
    const full = hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit).join("") : hex[1];
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
  }
  const rgb = value.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/);
  if (!rgb) throw new Error(`Not a plain color: ${value}`);
  const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
  return [1, 2, 3].map((i) =>
    Math.round(Number(rgb[i]) * alpha + over[i - 1] * (1 - alpha)),
  ) as Rgb;
}

/** The WCAG contrast ratio between two colors: 1 is none, 21 is black on white */
function contrast(a: Rgb, b: Rgb): number {
  const lum = ([r, g, bl]: Rgb) => {
    const [lr, lg, lb] = [r, g, bl].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
  };
  const [high, low] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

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

  it("keeps the extras of one theme out of a different theme inside it", () => {
    // The app wears the player's theme, and a profile or the edit preview can wear another one,
    // so no extra may be a plain "anywhere inside this theme" rule
    expect(THEMES_CSS).not.toMatch(/^(:root\s+)?\[data-profile-theme="[a-z]+"\]\s+[^{\s][^{]*\{/m);
    for (const theme of ["neon", "kawaii", "sketchbook", "cottagecore", "academia", "arcade"]) {
      expect(THEMES_CSS, theme).toContain(
        `@scope ([data-profile-theme="${theme}"]) to ([data-profile-theme]:not([data-profile-theme="${theme}"]))`,
      );
    }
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

  it("keeps every piece of text readable on what it sits on", () => {
    const minimum = 4.5; // WCAG AA for ordinary text
    for (const theme of PROFILE_THEMES) {
      const bg = themeValue(theme, "--profile-bg");
      // The page color is the last color of the background, which is always a plain color
      const page = colorOf(bg.match(/#[0-9a-f]{6}(?![\s\S]*#[0-9a-f]{6})/i)?.[0] ?? "", [0, 0, 0]);
      const read = colorOf(themeValue(theme, "--profile-read"), page);
      const surface = colorOf(themeValue(theme, "--profile-surface"), page);

      for (const text of ["text", "muted", "link", "tag", "win", "loss"]) {
        const color = colorOf(themeValue(theme, `--profile-${text}`), page);
        for (const [name, behind] of [
          ["the page", page],
          ["a section", read],
          ["a card", surface],
        ] as const) {
          expect(contrast(color, behind), `${theme}: ${text} on ${name}`).toBeGreaterThanOrEqual(
            minimum,
          );
        }
      }

      // The chips that show how a statistic changed are tinted from the theme's own colors
      const tint = (color: Rgb, share: number): Rgb =>
        color.map((value, i) => Math.round(value * share + surface[i] * (1 - share))) as Rgb;
      for (const [label, color, share] of [
        ["win", colorOf(themeValue(theme, "--profile-win"), page), 0.18],
        ["loss", colorOf(themeValue(theme, "--profile-loss"), page), 0.18],
        ["text", colorOf(themeValue(theme, "--profile-text"), page), 0],
      ] as const) {
        const chip =
          label === "text"
            ? tint(colorOf(themeValue(theme, "--profile-muted"), page), 0.22)
            : tint(color, share);
        expect(contrast(color, chip), `${theme}: the ${label} chip`).toBeGreaterThanOrEqual(
          minimum,
        );
      }

      const buttonText = colorOf(themeValue(theme, "--profile-button-text"), page);
      for (const button of ["button", "accent-2"]) {
        const background = colorOf(themeValue(theme, `--profile-${button}`), page);
        expect(
          contrast(buttonText, background),
          `${theme}: ${button} label`,
        ).toBeGreaterThanOrEqual(minimum);
      }
    }
  });

  it("gives the rest of the app the themes, with the same list of themes", () => {
    // The header, sidebar, and every page in the sidebar get their look from AppThemes.css
    for (const theme of PROFILE_THEMES) {
      expect(APP_CSS, `${theme} is not in the list of themes`).toMatch(
        new RegExp(`:is\\([^)]*\\[data-profile-theme="${theme}"\\]`),
      );
    }
    expect(APP_CSS).not.toMatch(/^\[data-profile-theme/m);
    // Pages sit on a calm surface, and small print is as big as on a profile
    for (const page of ["friendsPage", "chatsPage", "gamePanel", "chatContainer"]) {
      expect(APP_CSS, page).toMatch(new RegExp(`\\.${page}[^{]*\\{[^}]*--profile-read`));
    }
    expect(APP_CSS).toContain("font-size: 0.875rem");
  });

  it("keeps the Jamboree table readable, whatever the theme", () => {
    // The board, scoreboard, and minigames are drawn in their own light colors, so the table they
    // sit on is the same light color in every theme, with the text colors it hands down to them
    const table = blockOf(APP_CSS, "& .jamboreeFrame > *") ?? "";
    expect(table).not.toBe("");
    const value = (variable: string) =>
      (table.split(`${variable}:`)[1]?.split(";")[0] ?? "").trim();
    const surface = colorOf(value("--profile-surface"), [0, 0, 0]);
    for (const text of ["text", "muted", "link"]) {
      const color = colorOf(value(`--profile-${text}`), surface);
      expect(contrast(color, surface), `the table's ${text}`).toBeGreaterThanOrEqual(4.5);
    }
    // The themes' own buttons, headings, and extras are all kept off the table
    expect(THEMES_CSS).toContain(".jamboreeFrame *");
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
