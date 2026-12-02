import { expect, test as base } from "@playwright/test";
import {
  BOARD_GAME_LANDING_DELAY_MS,
  BOARD_GAME_MOVEMENT_STEP_MS,
  BOARD_GAME_ROLL_ANIMATION_MS,
  BOARD_GAME_STAR_PURCHASE_ANIMATION_MS,
} from "@gamenite/shared";

base("directions appear at entry and activity log opens on demand", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("landing-gain");
  });

  const directions = page.getByRole("dialog", { name: "How to play" });
  await expect(directions).toBeVisible();
  await expect(directions).toHaveCSS("background-color", "rgb(255, 253, 245)");
  // The board behind the directions is dimmed
  await expect(directions.locator("..")).toHaveCSS("background-color", "rgba(0, 0, 0, 0.35)");
  await expect(directions.locator("li")).toHaveText([
    "Roll a 10-sided dice, then choose to move forward or backward.",
    "Blue spaces give 3 coins. Red spaces take 3 coins.",
    "One space has a star. Land on it, and spend 20 coins to get the star.",
    "After each round, play a random minigame (Digging Dash, Fishing Frenzy, Lumber Tumble). Winners earn 10 coins.",
    "Most stars wins!",
  ]);
  const directionsBounds = await directions.evaluate((element) => {
    const bounds = element.parentElement!.getBoundingClientRect();
    return { top: bounds.top, left: bounds.left, width: bounds.width, height: bounds.height };
  });
  const viewport = page.viewportSize()!;
  expect(directionsBounds).toEqual({
    top: 0,
    left: 0,
    width: viewport.width,
    height: viewport.height,
  });
  await expect(page.getByRole("button", { name: "Directions" })).toHaveCount(0);
  await page.getByRole("button", { name: "Start playing" }).click();
  await expect(directions).toHaveCount(0);

  const activityButton = page.getByRole("button", { name: "Activity log" });
  await expect(activityButton.locator("svg")).toHaveCount(1);
  const centerBounds = await page.locator(".jamboreeBoardCenter").boundingBox();
  const activityButtonBounds = await activityButton.boundingBox();
  expect(centerBounds).not.toBeNull();
  expect(activityButtonBounds).not.toBeNull();
  expect(activityButtonBounds!.x).toBeGreaterThanOrEqual(centerBounds!.x);
  expect(activityButtonBounds!.y).toBeGreaterThanOrEqual(centerBounds!.y);
  expect(activityButtonBounds!.x + activityButtonBounds!.width).toBeLessThanOrEqual(
    centerBounds!.x + centerBounds!.width,
  );
  expect(activityButtonBounds!.y + activityButtonBounds!.height).toBeLessThanOrEqual(
    centerBounds!.y + centerBounds!.height,
  );
  const topInset = activityButtonBounds!.y - centerBounds!.y;
  const rightInset =
    centerBounds!.x + centerBounds!.width - activityButtonBounds!.x - activityButtonBounds!.width;
  expect(Math.abs(topInset - rightInset)).toBeLessThan(3);
  await expect(activityButton).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("dialog", { name: "Activity log" })).toHaveCount(0);

  await activityButton.click();
  const activityLog = page.getByRole("dialog", { name: "Activity log" });
  await expect(activityLog).toBeVisible();
  await expect(activityLog.getByRole("listitem")).toHaveCount(4);
  const logBounds = await activityLog.boundingBox();
  expect(logBounds).not.toBeNull();
  const logLeftInset = logBounds!.x - centerBounds!.x;
  const logRightInset = centerBounds!.x + centerBounds!.width - logBounds!.x - logBounds!.width;
  expect(Math.abs(logLeftInset - logRightInset)).toBeLessThan(3);
  const logBottomInset = centerBounds!.y + centerBounds!.height - logBounds!.y - logBounds!.height;
  expect(Math.abs(logBottomInset - topInset)).toBeLessThan(3);
  await expect(activityLog).toContainText("Player 1 rolled 2.");
  await expect(activityLog).toContainText("Player 1 moved from space 24 to space 2.");
  await expect(activityLog).toContainText("Player 1 gained 3 coins (blue space).");
  await expect(activityLog).toContainText("Player 1 tied Fishing Frenzy and earned 10 coins.");
  await expect(activityLog).not.toContainText("lost Fishing Frenzy");
  await expect(activityLog).not.toContainText("gained 10 coins (minigame)");

  await expect(activityLog.getByRole("button")).toHaveCount(0);
  await activityButton.click();
  await expect(activityLog).toHaveCount(0);
  await expect(activityButton).toBeFocused();
  await activityButton.click();
  await expect(page.getByRole("dialog", { name: "Activity log" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(activityLog).toHaveCount(0);
});

base("board width is capped on wide screens and fits narrow screens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("turn");
  });

  const board = page.getByRole("grid", { name: "24-space board" });
  const playArea = page.locator(".jamboreePlayArea");
  const wideBoard = await board.boundingBox();
  const widePlayArea = await playArea.boundingBox();
  expect(wideBoard).not.toBeNull();
  expect(widePlayArea).not.toBeNull();
  const rootFontSize = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).fontSize),
  );
  // The board grows to 76rem, but no wider than 1.4 times the game's height, so its spaces keep
  // their shape
  const gameHeight = (await page.locator(".jamboreeGame").boundingBox())!.height;
  expect(wideBoard!.width).toBeCloseTo(
    Math.min(widePlayArea!.width, 76 * rootFontSize, 1.4 * gameHeight),
    0,
  );
  expect(wideBoard!.width).toBeLessThan(widePlayArea!.width);
  expect(wideBoard!.x - widePlayArea!.x).toBeCloseTo(
    (widePlayArea!.width - wideBoard!.width) / 2,
    0,
  );

  await page.setViewportSize({ width: 600, height: 900 });
  const narrowBoard = await board.boundingBox();
  const narrowPlayArea = await playArea.boundingBox();
  expect(narrowBoard).not.toBeNull();
  expect(narrowPlayArea).not.toBeNull();
  expect(narrowBoard!.width).toBeCloseTo(narrowPlayArea!.width, 0);
});

const test = base.extend({
  page: async ({ page }, runWithPage) => {
    await page.addLocatorHandler(page.getByRole("dialog", { name: "How to play" }), async () => {
      await page.getByRole("button", { name: "Start playing" }).click();
    });
    await runWithPage(page);
  },
});

test("activity log control is hidden during minigames and results", async ({ page }) => {
  for (const phase of ["minigame", "minigame-results"] as const) {
    await page.goto("/login");
    await page.evaluate(async (currentPhase) => {
      const path = "/tests/e2e/fixtures/board-controls.tsx";
      const fixture: typeof import("./fixtures/board-controls") = await import(
        /* @vite-ignore */ path
      );
      fixture.mount(currentPhase);
    }, phase);
    await expect(page.locator(".jamboreeActivityButton")).toHaveCount(0);
  }
});

for (const [phase, name] of [
  ["next-turn", "Player 2"],
  ["bot-turn", "Bot 2"],
] as const) {
  test(`waiting for ${name} does not highlight on hover`, async ({ page }) => {
    await page.goto("/login");
    await page.evaluate(async (currentPhase) => {
      const path = "/tests/e2e/fixtures/board-controls.tsx";
      const fixture: typeof import("./fixtures/board-controls") = await import(
        /* @vite-ignore */ path
      );
      fixture.mount(currentPhase);
    }, phase);
    const waiting = page.getByRole("button", { name: `Waiting for ${name}` });
    await expect(waiting).toBeDisabled();
    const color = await waiting.evaluate((element) => getComputedStyle(element).backgroundColor);
    await waiting.hover({ force: true });
    await expect(waiting).toHaveCSS("background-color", color);
    expect(await waiting.evaluate((element) => element.matches(":hover"))).toBe(false);
    const box = await waiting.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page.locator("body")).not.toHaveAttribute("data-fixture-last-move");
  });
}

test("roll reveals a rolling die and softer destination highlights", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("turn");
  });

  const roll = page.getByRole("button", { name: "Roll Dice" });
  await expect(page.locator(".jamboreeStarLocation")).toHaveCount(1);
  await expect(roll).toHaveCSS("background-color", "rgb(204, 230, 191)");
  await expect(roll).toHaveCSS("border-color", "rgb(121, 167, 122)");
  await roll.hover();
  await expect(roll).toHaveCSS("background-color", "rgb(181, 213, 165)");
  await roll.click();
  await expect(page.locator(".jamboreeStarLocation")).toHaveCount(0);
  const rollingDie = page.locator(".jamboreeRollingDie");
  await expect(rollingDie).toBeVisible();
  await expect(rollingDie).toHaveCSS("background-color", "rgb(255, 243, 204)");
  await expect(rollingDie).toHaveCSS("animation-name", "jamboreeDiceRoll");
  await expect(rollingDie).toHaveCSS("animation-duration", "0.85s");
  await expect(page.locator(".jamboreeDie")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Forward to space/ })).toHaveCount(0);
  const die = page.locator(".jamboreeDie");
  await expect(die).toHaveText("6");
  await expect(die).toHaveCSS("background-color", "rgb(255, 243, 204)");
  await expect(page.getByText("Choose travel direction.", { exact: false })).toBeVisible();
  await expect(page.locator(".jamboreeRollResult")).toContainText("Player 1 rolled 6");
  const dieBox = await die.boundingBox();
  const promptBox = await page.getByText("Choose travel direction.", { exact: true }).boundingBox();
  expect(dieBox).not.toBeNull();
  expect(promptBox).not.toBeNull();
  expect(promptBox!.y).toBeGreaterThanOrEqual(dieBox!.y + dieBox!.height);
  await expect(page.locator(".jamboreeStarLocation")).toHaveCount(0);
  await expect(page.locator(".is-forward-option")).toHaveCount(1);
  await expect(page.locator(".is-backward-option")).toHaveCount(1);
  for (const direction of ["forward", "backward"]) {
    const space = page.locator(`.is-${direction}-option`);
    await expect(space).toHaveCSS("outline-color", "rgb(255, 255, 255)");
    await expect(space).toHaveCSS("box-shadow", /rgb\(255, 255, 255\)/);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".is-forward-option")).toHaveCSS("filter", "brightness(1.05)");
});

test("the rolling die face is centered and cycles through its faces", async ({ page }) => {
  const now = new Date("2025-01-01T00:00:00Z");
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log into JamboreeNite" })).toBeVisible();
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("turn");
  });
  await page.getByRole("button", { name: "Roll Dice" }).click();
  const die = page.locator(".jamboreeRollingDie");
  await expect(die).toBeVisible();
  await die.evaluate((element) => {
    (element as HTMLElement).style.animation = "none";
  });
  const geometry = await die.evaluate((element) => {
    const outer = element.getBoundingClientRect();
    const face = element.querySelector("svg")!.getBoundingClientRect();
    return {
      horizontal: face.left + face.width / 2 - (outer.left + outer.width / 2),
      vertical: face.top + face.height / 2 - (outer.top + outer.height / 2),
    };
  });
  expect(Math.abs(geometry.horizontal)).toBeLessThan(0.5);
  expect(Math.abs(geometry.vertical)).toBeLessThan(0.5);
  const facesSeen = new Set<number>();
  for (let i = 0; i < 6; i += 1) {
    const visible = await die.locator("g").evaluateAll(
      (groups, time) => {
        for (const group of groups) {
          const animation = group.getAnimations()[0];
          animation.pause();
          animation.currentTime = time;
        }
        return groups.flatMap((group, index) =>
          Number(getComputedStyle(group).opacity) > 0 ? [index] : [],
        );
      },
      75 + i * 150,
    );
    expect(visible).toHaveLength(1);
    facesSeen.add(visible[0]);
  }
  expect(facesSeen.size).toBe(6);
});

test("the die rolls for the full reveal duration", async ({ page }) => {
  const now = new Date("2025-01-01T00:00:00Z");
  await page.clock.install({ time: new Date(now.getTime() - 60_000) });
  await page.clock.pauseAt(now);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log into JamboreeNite" })).toBeVisible();
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("turn");
  });
  await page.getByRole("button", { name: "Roll Dice" }).click();
  await expect(page.locator(".jamboreeRollingDie")).toBeVisible();
  await page.clock.runFor(BOARD_GAME_ROLL_ANIMATION_MS - 100);
  await expect(page.locator(".jamboreeRollingDie")).toBeVisible();
  await page.clock.runFor(100);
  await expect(page.locator(".jamboreeDie")).toHaveText("6");
});

for (const phase of ["star-choice", "minigame-results"] as const) {
  test(`continue is green during ${phase}`, async ({ page }) => {
    await page.goto("/login");
    await page.evaluate(async (currentPhase) => {
      const path = "/tests/e2e/fixtures/board-controls.tsx";
      const fixture: typeof import("./fixtures/board-controls") = await import(
        /* @vite-ignore */ path
      );
      fixture.mount(currentPhase);
    }, phase);
    await expect(page.getByRole("button", { name: "Continue", exact: true })).toHaveCSS(
      "background-color",
      "rgb(204, 230, 191)",
    );
    if (phase === "star-choice") {
      await expect(page.locator(".jamboreeStarLocation")).toHaveCount(0);
      await expect(page.getByText("Player 1 landed on the star!")).toBeVisible();
      await expect(page.getByText("Spend 20 coins to gain a star?")).toBeVisible();
      await expect(page.locator(".jamboreeRollResult")).toHaveCount(0);
      await expect(page.getByText("Roll to move 1-10 spaces.")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Buy Star (20 coins)" })).toHaveCSS(
        "background-color",
        "rgb(241, 189, 66)",
      );
    }
  });
}

test("other players see what the star purchase choice is about", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("star-choice", "blue", "blue", 0, 1);
  });
  await expect(
    page.getByText("Waiting for Player 1 to choose whether to purchase a star."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Buy Star|Continue/ })).toHaveCount(0);
});

for (const phase of ["star-choice", "bot-star-purchase"] as const) {
  for (const reducedMotion of [false, true]) {
    test(`${phase} shows the purchased star before the next turn${reducedMotion ? " with reduced motion" : ""}`, async ({
      page,
    }) => {
      const now = new Date("2025-01-01T00:00:00Z");
      await page.clock.install({ time: now });
      await page.clock.pauseAt(now);
      if (reducedMotion) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/login");
      await page.evaluate(async (currentPhase) => {
        const path = "/tests/e2e/fixtures/board-controls.tsx";
        const fixture: typeof import("./fixtures/board-controls") = await import(
          /* @vite-ignore */ path
        );
        fixture.mount(currentPhase);
      }, phase);
      if (phase === "star-choice") await page.getByRole("button", { name: /Buy Star/ }).click();
      const star = page.getByRole("img", { name: "Star purchased" });
      await expect(star).toBeVisible();
      await expect(star).toHaveCSS("animation-name", reducedMotion ? "none" : "jamboreeBigStar");
      const message = phase === "star-choice" ? "Player 1 got a star!" : "Bot 2 got a star!";
      await expect(page.locator(".jamboreeBoardCenter h3")).toHaveText(message);
      await expect(page.locator(".jamboreeTurn")).toHaveText(message);
      await expect(page.getByRole("button", { name: /Buy Star|Continue/ })).toHaveCount(0);
      await expect(page.locator(".jamboreeScoreStat.has-star-animation")).toHaveCount(1);
      await page.clock.runFor(BOARD_GAME_STAR_PURCHASE_ANIMATION_MS - 1);
      await expect(star).toHaveCount(1);
      await page.clock.runFor(1);
      await expect(star).toHaveCount(0);
      await expect(page.locator(".jamboreeScoreStat.has-star-animation")).toHaveCount(0);
      await expect(page.locator(".jamboreeTurn")).toContainText(
        phase === "star-choice" ? "Player 2 is up" : "Bot 3 is up",
      );
    });
  }
}

for (const phase of ["minigame", "minigame-results"] as const) {
  test(`minigame corners match the board during ${phase}`, async ({ page }) => {
    await page.goto("/login");
    await page.evaluate(async (currentPhase) => {
      const path = "/tests/e2e/fixtures/board-controls.tsx";
      const fixture: typeof import("./fixtures/board-controls") = await import(
        /* @vite-ignore */ path
      );
      fixture.mount(currentPhase);
    }, phase);
    const boardRadius = await page
      .locator(".jamboreeBoard")
      .evaluate((element) => getComputedStyle(element).borderRadius);
    await expect(page.locator(".jamboreeMiniGame")).toHaveCSS("border-radius", boardRadius);
  });
}

test("reduced motion reveals the roll without playing the animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("turn");
  });
  await page.getByRole("button", { name: "Roll Dice" }).click();
  await expect(page.locator(".jamboreeDie")).toHaveText("6");
  await expect(page.getByRole("button", { name: /Forward to space/ })).toBeVisible();
});

test("viewers see bot roll and direction options but cannot choose", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("bot-roll");
  });
  await expect(page.getByRole("status", { name: "Bot 2 is rolling the die" })).toBeVisible();
  await expect(page.locator(".jamboreeDie")).toHaveText("6");
  await expect(page.getByRole("button", { name: /Forward to space/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Backward to space/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Forward to space/ })).toHaveCSS(
    "background-color",
    "rgb(169, 203, 223)",
  );
  await expect(page.getByRole("button", { name: /Backward to space/ })).toHaveCSS(
    "background-color",
    "rgb(169, 203, 223)",
  );
  await expect(page.getByText("Waiting for Bot 2 to choose travel direction.")).toBeVisible();
  await expect(page.locator(".jamboreeRollResult")).toHaveText(/Bot 2 rolled\s*6/);
  await expect(page.getByText("Choose travel direction.", { exact: true })).toHaveCount(0);
  await expect(page.locator(".is-forward-option")).toHaveCount(1);
  await expect(page.locator(".is-backward-option")).toHaveCount(1);
});

for (const phase of ["bot-roll", "human-roll"] as const) {
  test(`another player's ${phase} direction buttons do not respond to clicks`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    await page.evaluate(async (currentPhase) => {
      const path = "/tests/e2e/fixtures/board-controls.tsx";
      const fixture: typeof import("./fixtures/board-controls") = await import(
        /* @vite-ignore */ path
      );
      fixture.mount(currentPhase);
    }, phase);
    const name = phase === "bot-roll" ? "Bot 2" : "Player 2";
    await expect(page.locator(".jamboreeRollResult")).toHaveText(new RegExp(`${name} rolled\\s*6`));
    await expect(page.getByText(`Waiting for ${name} to choose travel direction.`)).toBeVisible();
    await expect(page.getByText("Choose travel direction.", { exact: true })).toHaveCount(0);
    for (const direction of ["Forward", "Backward"]) {
      const button = page.getByRole("button", { name: new RegExp(`${direction} to space`) });
      await expect(button).toBeDisabled();
      await expect(button).toHaveCSS("cursor", "not-allowed");
      const color = await button.evaluate((element) => getComputedStyle(element).backgroundColor);
      await button.hover({ force: true });
      await expect(button).toHaveCSS("background-color", color);
      await page.mouse.down();
      await expect(button).toHaveCSS("transform", "none");
      await page.mouse.up();
      await button.dispatchEvent("click");
      await expect(page.locator("body")).not.toHaveAttribute("data-fixture-last-move");
    }
  });
}

for (const [forwardKind, backwardKind] of [
  ["blue", "red"],
  ["red", "blue"],
  ["blue", "blue"],
  ["red", "red"],
] as const) {
  for (const phase of ["turn", "bot-roll"] as const) {
    test(`${phase} direction colors match ${forwardKind} and ${backwardKind} destinations`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/login");
      await page.evaluate(
        async ({ currentPhase, forward, backward }) => {
          const path = "/tests/e2e/fixtures/board-controls.tsx";
          const fixture: typeof import("./fixtures/board-controls") = await import(
            /* @vite-ignore */ path
          );
          fixture.mount(currentPhase, forward, backward);
        },
        { currentPhase: phase, forward: forwardKind, backward: backwardKind },
      );
      if (phase === "turn") await page.getByRole("button", { name: "Roll Dice" }).click();
      await page.mouse.move(0, 0);
      for (const [direction, kind] of [
        ["Forward", forwardKind],
        ["Backward", backwardKind],
      ] as const) {
        const button = page.getByRole("button", { name: new RegExp(`${direction} to space`) });
        await expect(button).toHaveCSS(
          "background-color",
          kind === "blue" ? "rgb(169, 203, 223)" : "rgb(239, 190, 184)",
        );
        await expect(button).toHaveAttribute(
          "title",
          kind === "blue" ? "Blue space: gain 3 coins" : "Red space: lose 3 coins",
        );
        if (phase === "bot-roll") {
          await expect(button).toBeDisabled();
          await button.hover({ force: true });
          await expect(button).toHaveCSS(
            "background-color",
            kind === "blue" ? "rgb(169, 203, 223)" : "rgb(239, 190, 184)",
          );
        } else {
          await expect(button).toBeEnabled();
        }
      }
    });
  }
}

for (const [direction, starSpaceIndex] of [
  ["Forward", 6],
  ["Backward", 18],
] as const) {
  for (const kind of ["blue", "red"] as const) {
    for (const phase of ["turn", "bot-roll"] as const) {
      test(`${phase} ${direction} star on ${kind} space has a yellow button`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("/login");
        await page.evaluate(
          async ({ currentPhase, spaceKind, star }) => {
            const path = "/tests/e2e/fixtures/board-controls.tsx";
            const fixture: typeof import("./fixtures/board-controls") = await import(
              /* @vite-ignore */ path
            );
            fixture.mount(currentPhase, spaceKind, spaceKind, star);
          },
          { currentPhase: phase, spaceKind: kind, star: starSpaceIndex },
        );
        if (phase === "turn") await page.getByRole("button", { name: "Roll Dice" }).click();
        await page.mouse.move(0, 0);
        const button = page.getByRole("button", { name: new RegExp(`${direction} to space`) });
        await expect(button).toContainText("★!");
        await expect(button).toHaveCSS("background-color", "rgb(255, 243, 161)");
        await expect(button).toHaveAttribute(
          "title",
          kind === "blue" ? "Blue space: gain 3 coins" : "Red space: lose 3 coins",
        );
        if (phase === "bot-roll") {
          await expect(button).toBeDisabled();
          await button.hover({ force: true });
          await expect(button).toHaveCSS("background-color", "rgb(255, 243, 161)");
        } else {
          await expect(button).toBeEnabled();
          await button.hover();
          await expect(button).toHaveCSS("background-color", "rgb(243, 223, 116)");
        }
        const other = page.getByRole("button", {
          name: new RegExp(`${direction === "Forward" ? "Backward" : "Forward"} to space`),
        });
        await expect(other).toHaveCSS(
          "background-color",
          kind === "blue" ? "rgb(169, 203, 223)" : "rgb(239, 190, 184)",
        );
      });
    }
  }
}

for (const [star, forwardLabel, backwardLabel] of [
  [5, "1 space to ★", "11 spaces to ★"],
  [19, "11 spaces to ★", "1 space to ★"],
  [6, "★!", "12 spaces to ★"],
] as const) {
  test(`direction distances use shortest routes to star at space ${star + 1}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    await page.evaluate(async (starSpace) => {
      const path = "/tests/e2e/fixtures/board-controls.tsx";
      const fixture: typeof import("./fixtures/board-controls") = await import(
        /* @vite-ignore */ path
      );
      fixture.mount("turn", "blue", "blue", starSpace);
    }, star);
    await page.getByRole("button", { name: "Roll Dice" }).click();
    await expect(
      page.getByRole("button", { name: /Forward to space/ }).locator("small"),
    ).toHaveText(forwardLabel);
    await expect(
      page.getByRole("button", { name: /Backward to space/ }).locator("small"),
    ).toHaveText(backwardLabel);
    if (star === 5) {
      await expect(page.locator(".is-forward-option")).toHaveAttribute("title", /1 spaces to star/);
    }
  });
}

for (const width of [320, 1280]) {
  test(`direction buttons have matching dimensions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    await page.evaluate(async () => {
      const path = "/tests/e2e/fixtures/board-controls.tsx";
      const fixture: typeof import("./fixtures/board-controls") = await import(
        /* @vite-ignore */ path
      );
      fixture.mount("turn", "blue", "red");
    });
    await page.getByRole("button", { name: "Roll Dice" }).click();
    const forward = await page.getByRole("button", { name: /Forward to space/ }).boundingBox();
    const backward = await page.getByRole("button", { name: /Backward to space/ }).boundingBox();
    expect(forward).not.toBeNull();
    expect(backward).not.toBeNull();
    expect(forward!.width).toBeCloseTo(backward!.width, 1);
    expect(forward!.height).toBeCloseTo(backward!.height, 1);
    if (width === 1280) {
      expect(forward!.y).toBeCloseTo(backward!.y, 1);
      expect(forward!.x + forward!.width).toBeLessThan(backward!.x);
    } else {
      expect(backward!.y).toBeGreaterThan(forward!.y);
    }
    for (const direction of ["Forward", "Backward"]) {
      const button = page.getByRole("button", { name: new RegExp(`${direction} to space`) });
      const label = button.locator(".jamboreeDirectionLabel");
      await expect(label).toHaveText(new RegExp(`^${direction} to\\s*space (7|19)$`), {
        useInnerText: true,
      });
      await expect(label.locator("br")).toHaveCount(1);
      const geometry = await button.evaluate((element) => {
        const label = element.querySelector(".jamboreeDirectionLabel");
        const distance = element.querySelector("small");
        if (!label || !distance) throw new Error("Missing direction text");
        const outer = element.getBoundingClientRect();
        const first = label.getBoundingClientRect();
        const last = distance.getBoundingClientRect();
        return {
          top: first.top - outer.top,
          bottom: outer.bottom - last.bottom,
          gap: last.top - first.bottom,
          lineHeight: Number.parseFloat(getComputedStyle(label).lineHeight),
          fontSize: Number.parseFloat(getComputedStyle(label).fontSize),
        };
      });
      expect(Math.abs(geometry.top - geometry.bottom)).toBeLessThan(2);
      expect(geometry.gap).toBeGreaterThanOrEqual(4);
      expect(geometry.lineHeight / geometry.fontSize).toBeLessThanOrEqual(1.06);
    }
  });
}

test("the active player can still choose a direction", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("turn");
  });
  await page.getByRole("button", { name: "Roll Dice" }).click();
  await page.getByRole("button", { name: /Backward to space/ }).click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-fixture-last-move",
    JSON.stringify({ type: "chooseDirection", direction: -1 }),
  );
});

for (const width of [320, 1280]) {
  for (const direction of ["Forward", "Backward"] as const) {
    test(`choosing ${direction.toLowerCase()} keeps direction buttons in place at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/login");
      await page.evaluate(async () => {
        const path = "/tests/e2e/fixtures/board-controls.tsx";
        const fixture: typeof import("./fixtures/board-controls") = await import(
          /* @vite-ignore */ path
        );
        fixture.mount("turn");
      });
      await page.getByRole("button", { name: "Roll Dice" }).click();
      const buttons = page.locator(".jamboreeDirectionButton");
      await expect(buttons).toHaveCount(2);
      const before = await Promise.all([
        buttons.nth(0).boundingBox(),
        buttons.nth(1).boundingBox(),
      ]);
      await page.getByRole("button", { name: new RegExp(`${direction} to space`) }).click();
      await expect(page.getByText(`Player 1 chose ${direction.toLowerCase()}.`)).toBeVisible();
      const after = await Promise.all([buttons.nth(0).boundingBox(), buttons.nth(1).boundingBox()]);
      expect(after).toEqual(before);
    });
  }
}

test("viewers see the bot's selected direction before it moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("bot-selected");
  });
  await expect(page.getByText("Bot 2 chose forward.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Forward to space/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

for (const direction of ["forward", "backward"] as const) {
  for (const viewer of [0, 1]) {
    test(`player ${viewer + 1} sees the human player's ${direction} choice`, async ({ page }) => {
      await page.goto("/login");
      await page.evaluate(
        async ({ selected, viewerIndex }) => {
          const path = "/tests/e2e/fixtures/board-controls.tsx";
          const fixture: typeof import("./fixtures/board-controls") = await import(
            /* @vite-ignore */ path
          );
          fixture.mount(selected, "blue", "blue", 0, viewerIndex);
        },
        { selected: `human-selected-${direction}` as const, viewerIndex: viewer },
      );
      await expect(page.getByText(`Player 2 chose ${direction}.`)).toBeVisible();
      const selectedButton = page.getByRole("button", {
        name: direction === "forward" ? /Forward to space/ : /Backward to space/,
      });
      await expect(selectedButton).toHaveAttribute("aria-pressed", "true");
      await expect(selectedButton).toBeDisabled();
    });
  }
}

for (const [phase, positions, delta] of [
  ["landing-gain", ["23", "0", "1"], "+3 ●"],
  ["landing-loss", ["1", "0", "23"], "-3 ●"],
] as const) {
  test(`${phase} animates each wrapped movement and coin change`, async ({ page }) => {
    const now = new Date("2025-01-01T00:00:00Z");
    await page.clock.install({ time: new Date(now.getTime() - 60_000) });
    await page.clock.pauseAt(now);
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Log into JamboreeNite" })).toBeVisible();
    await page.evaluate(async (currentPhase) => {
      const path = "/tests/e2e/fixtures/board-controls.tsx";
      const fixture: typeof import("./fixtures/board-controls") = await import(
        /* @vite-ignore */ path
      );
      fixture.mount(currentPhase);
    }, phase);
    await expect(page.locator("body")).toHaveAttribute("data-fixture-ready", "true");
    const marker = page.locator(".jamboreeMovingMarker");
    const result = page.locator(".jamboreeRollResult");
    await expect(result).toHaveText(
      phase === "landing-gain"
        ? "Player 1 rolled 2.\nMoved from space 24 to 2.\nGained 3 coins."
        : "Player 1 rolled 2.\nMoved from space 2 to 24.\nLost 3 coins.",
      { useInnerText: true },
    );
    await expect(result.locator("br")).toHaveCount(2);
    await expect(page.locator(".jamboreeStarLocation")).toHaveCount(0);
    await expect(marker).toHaveAttribute("data-position", positions[0]);
    await page.clock.runFor(BOARD_GAME_MOVEMENT_STEP_MS);
    await expect(marker).toHaveAttribute("data-position", positions[1]);
    await page.clock.runFor(BOARD_GAME_MOVEMENT_STEP_MS);
    await expect(marker).toHaveAttribute("data-position", positions[2]);
    await expect(page.locator(".jamboreeCoinDelta")).toHaveText(delta);
    const delay = await page
      .locator(".jamboreeCoinDelta")
      .evaluate((element) => Number.parseFloat(getComputedStyle(element).animationDelay));
    expect(delay).toBeGreaterThan(0.38);
    expect(delay).toBeLessThanOrEqual((2 * BOARD_GAME_MOVEMENT_STEP_MS) / 1000);
    await expect(page.locator(".jamboreeCoinDelta")).toHaveCSS("animation-duration", "1.5s");
    await page.clock.runFor(BOARD_GAME_LANDING_DELAY_MS);
    await expect(marker).toHaveCount(0);
    const settledMarker = page
      .locator(".jamboreeSpace")
      .nth(Number(positions[2]))
      .locator('.jamboreePlayerMarker[data-player-number="1"]');
    await expect(settledMarker).toHaveCSS("animation-name", "none");
    await expect(settledMarker).toHaveCSS("opacity", "1");
    await expect(page.locator(".jamboreeStarLocation")).toHaveCount(1);
  });
}

test("the previous movement message is not shown on the next turn", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("next-turn");
  });
  await expect(page.getByText(/Moved from space 24 to 2/)).toHaveCount(0);
  await expect(page.locator(".jamboreeCoinDelta")).toHaveCount(0);
});

test("reduced motion places the marker at its destination and shows the coin change", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/board-controls.tsx";
    const fixture: typeof import("./fixtures/board-controls") = await import(
      /* @vite-ignore */ path
    );
    fixture.mount("landing-loss");
  });
  await expect(page.locator(".jamboreeMovingMarker")).toHaveAttribute("data-position", "23");
  await expect(page.locator(".jamboreeCoinDelta")).toBeVisible();
});
