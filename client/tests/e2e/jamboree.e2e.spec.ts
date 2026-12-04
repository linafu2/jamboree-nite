import { expect, test, type Page } from "@playwright/test";

async function signUpUser(page: Page, username: string) {
  const password = `pwd-for-${username}`;
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
}

async function continueIfAtStar(page: Page) {
  const continueButton = page.getByRole("button", { name: "Continue", exact: true });
  if (await continueButton.isVisible()) await continueButton.click();
}

async function expectMinigameFits(page: Page, selector: string) {
  const layout = await page.locator(".jamboreeMiniGame").evaluate((container, contentSelector) => {
    const bounds = container.getBoundingClientRect();
    const elements = [
      container.querySelector(".jamboreeMiniGameHeader")!,
      container.querySelector(contentSelector)!,
      ...container.querySelectorAll(`${contentSelector} button, ${contentSelector} li`),
      ...container.querySelectorAll(`${contentSelector} svg`),
    ];
    return {
      title: container.getAttribute("aria-label"),
      width: bounds.width,
      scrollHeight: container.scrollHeight,
      clientHeight: container.clientHeight,
      scrollWidth: container.scrollWidth,
      clientWidth: container.clientWidth,
      clipped: elements
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.top < bounds.top - 1 ||
            rect.bottom > bounds.bottom + 1 ||
            rect.left < bounds.left - 1 ||
            rect.right > bounds.right + 1
          );
        })
        .map((element) => element.className || element.tagName),
    };
  }, selector);
  expect(layout.scrollHeight, JSON.stringify(layout)).toBeLessThanOrEqual(layout.clientHeight);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
  expect(layout.clipped).toEqual([]);
}

test("character images follow selections on the board and in all minigames", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const fixturePath = "/tests/e2e/fixtures/characterColors.tsx";
    const fixture: typeof import("./fixtures/characterColors") = await import(
      /* @vite-ignore */ fixturePath
    );
    fixture.mount();
  });
  const colors = ["rgb(121, 80, 51)", "rgb(173, 69, 120)", "rgb(168, 50, 40)", "rgb(38, 124, 54)"];
  const labels = ["Toad", "Princess Peach", "Mario", "Luigi"];
  const images = ["toad.png", "princesspeach.png", "mario.png", "luigi.png"];
  const board = page.getByRole("grid", { name: "24-space board" });
  await expect(board.locator(".jamboreePlayerMarker")).toHaveCount(4);
  const scoreboard = page.getByLabel("Player scores");
  for (let index = 0; index < 4; index += 1) {
    const piece = board.locator(".jamboreePlayerMarker").nth(index);
    const card = scoreboard.locator(".jamboreeScore").nth(index);
    await expect(piece).toBeVisible();
    await expect(piece).toHaveAttribute("src", `/character-images/${images[index]}`);
    await expect
      .poll(() => piece.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await expect(piece).toHaveCSS("background-color", colors[index]);
    await expect(card.locator(".jamboreePlayerMarker")).toHaveCSS(
      "background-color",
      colors[index],
    );
    await expect(card.locator(".jamboreeScoreCharacter")).toHaveText(labels[index]);
    await expect(card.locator(".jamboreeCoinIcon")).toHaveCSS("color", "rgb(211, 145, 26)");
    await expect(card.locator(".jamboreeStarIcon")).toHaveCSS("color", "rgb(187, 130, 21)");
    for (const kind of ["digging", "fishing", "lumber-tumble"]) {
      const scene = page.locator(`[data-scene="${kind}"]`);
      await expect(scene.locator(".jamboreeSceneCharacter image").nth(index)).toHaveAttribute(
        "href",
        `/character-images/${images[index]}`,
      );
      if (kind === "fishing") {
        await expect(scene.locator(`[data-cast-player="${index + 1}"] circle`)).toHaveCSS(
          "fill",
          colors[index],
        );
        await expect(scene.locator(`[data-cast-player="${index + 1}"] image`)).toHaveAttribute(
          "href",
          `/character-images/${images[index]}`,
        );
      }
    }
  }
  const fishingScene = page.locator('[data-scene="fishing"] .jamboreeScene');
  await expect(fishingScene.locator(".jamboreeFishingRod")).toHaveCount(4);
  expect(
    await fishingScene.evaluate((scene) => {
      const lastRod = scene.querySelectorAll(".jamboreeFishingRod")[3];
      const firstCharacter = scene.querySelector(".jamboreeSceneCharacter");
      return !!(
        lastRod &&
        firstCharacter &&
        lastRod.compareDocumentPosition(firstCharacter) & Node.DOCUMENT_POSITION_FOLLOWING
      );
    }),
  ).toBe(true);
});

test("each minigame scene fits and responds to its controls", async ({ page }) => {
  const kinds = ["digging", "fishing", "lumber-tumble"] as const;
  for (const kind of kinds) {
    await page.goto("/login");
    await page.evaluate(async (gameKind) => {
      const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
      const fixture: typeof import("./fixtures/minigame") = await import(
        /* @vite-ignore */ fixturePath
      );
      fixture.mount(gameKind);
    }, kind);
    const scene = page.locator(".jamboreeScene");
    await expect(scene).toBeVisible();
    if (kind === "lumber-tumble") {
      await expect(page.locator(".jamboreeMiniGamePlay button")).toHaveCount(0);
      await expect(scene.locator(".jamboreeLumberPlayer")).toHaveCount(4);
      await expect(scene.locator(".jamboreeLumberPlayer.is-out")).toHaveCount(1);
      const character = scene.locator('[data-player="1"]');
      await page.keyboard.press("ArrowRight");
      await expect(character).toHaveAttribute("data-x", "65");
      await page.keyboard.press("ArrowDown");
      await expect(character).toHaveAttribute("data-position", "25");
      await page.keyboard.press("ArrowLeft");
      await expect(character).toHaveAttribute("data-x", "60");
      await page.keyboard.press("ArrowUp");
      await expect(character).toHaveAttribute("data-position", "20");
      const log = scene.locator(".jamboreeRollingLog");
      const logX = async () => {
        const transform = await log.getAttribute("transform");
        return Number(transform?.match(/^translate\(([\d.]+)/)?.[1]);
      };
      const position = await logX();
      const rolling = log.locator(".jamboreeLogBark");
      const rotation = await rolling.evaluate((element) => getComputedStyle(element).transform);
      await expect.poll(logX).toBeLessThan(position);
      await expect
        .poll(() => rolling.evaluate((element) => getComputedStyle(element).transform))
        .not.toBe(rotation);
      await expect(rolling.locator("path")).toHaveCount(8);
      await page.locator(".jamboreeMiniGamePlay").evaluate((element) => {
        const touch = (y: number) =>
          new Touch({ identifier: 1, target: element, clientX: 100, clientY: y });
        element.dispatchEvent(
          new TouchEvent("touchstart", { bubbles: true, changedTouches: [touch(150)] }),
        );
        element.dispatchEvent(
          new TouchEvent("touchend", { bubbles: true, changedTouches: [touch(80)] }),
        );
      });
      await expect(character).toHaveAttribute("data-position", "10");
      await page.locator(".jamboreeMiniGamePlay").evaluate((element) => {
        const touch = (x: number) =>
          new Touch({ identifier: 2, target: element, clientX: x, clientY: 100 });
        element.dispatchEvent(
          new TouchEvent("touchstart", { bubbles: true, changedTouches: [touch(100)] }),
        );
        element.dispatchEvent(
          new TouchEvent("touchend", { bubbles: true, changedTouches: [touch(160)] }),
        );
      });
      await expect(character).toHaveAttribute("data-x", "70");
    } else if (kind === "fishing") {
      await expect(page.locator(".jamboreeMiniGamePlay button")).toHaveCount(0);
      await expect(scene.locator('[data-cast-player="2"]')).toBeVisible();
      await expect(scene.locator('[data-catch-player="3"]')).toBeVisible();
      await expect(scene.locator('.jamboreeFishShadow[data-fish="1"]')).not.toHaveClass(
        /is-biting/,
      );
      await expect(scene.getByText("BITE!", { exact: true })).toHaveCount(0);
      const shadow = scene.locator('.jamboreeFishShadow[data-fish="0"]');
      await shadow.click();
      await expect(shadow).toHaveCSS("outline-style", "none");
      await expect(shadow.locator(":scope > ellipse")).toHaveCSS("stroke", "none");
      await expect(page.getByText("Wait for the bite...")).toBeVisible();
      await expect(page.getByText("Your fish is biting! Tap the water now!")).toBeVisible();
      await expect(shadow).toHaveClass(/is-biting/);
      await expect(shadow.locator(".jamboreeFishWiggle")).toHaveCSS(
        "animation-name",
        "jamboreeWiggle",
      );
      await page.locator(".jamboreeFishingWater rect").click({ position: { x: 10, y: 10 } });
      await expect(page.getByText("Caught! Tap another shadow.")).toBeVisible();
      const caught = page.locator('.jamboreeFishCaught[data-catch-player="1"]');
      await expect(caught).toHaveAttribute("data-outcome", "success");
      await expect(caught.locator("text")).toHaveCSS("fill", "rgb(23, 111, 50)");
      await expect(caught.locator("ellipse")).toHaveCount(1);
      await expect(page.getByLabel("Player minigame scores").locator("strong").first()).toHaveText(
        "1",
      );
    } else {
      await expect(page.locator(".jamboreeMiniGamePlay button")).toHaveCount(0);
      await scene.click();
      await expect(page.getByLabel("Player minigame scores").locator("strong").first()).toHaveText(
        "1",
      );
    }
    for (const viewport of [
      { width: 900, height: 600 },
      { width: 280, height: 400 },
      { width: 200, height: 320 },
    ]) {
      await page.setViewportSize(viewport);
      await expectMinigameFits(page, ".jamboreeMiniGamePlay");
      expect((await scene.boundingBox())!.height).toBeGreaterThan(20);
    }
  }
});

test("instructions fit narrow minigame panels", async ({ page }) => {
  for (const kind of ["digging", "fishing", "lumber-tumble"] as const) {
    await page.setViewportSize({ width: 156, height: 400 });
    await page.goto("/login");
    await page.evaluate(async (gameKind) => {
      const path = "/tests/e2e/fixtures/minigame.tsx";
      const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
      fixture.mount(gameKind, false, false, 0);
    }, kind);
    await expect(page.getByRole("heading", { name: "How to play" })).toBeVisible();
    await expectMinigameFits(page, ".jamboreeMiniGamePlay");
  }
});

test("introduces each minigame with its level", async ({ page }) => {
  for (const [kind, name, level] of [
    ["digging", "Digging Dash", 1],
    ["fishing", "Fishing Frenzy", 2],
    ["lumber-tumble", "Lumber Tumble", 3],
  ] as const) {
    await page.goto("/login");
    await page.evaluate(async (gameKind) => {
      const path = "/tests/e2e/fixtures/minigame.tsx";
      const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
      fixture.mount(gameKind, false, false, 0);
    }, kind);
    const header = page.getByRole("region", { name: `${name} minigame` }).locator("header");
    await expect(header.getByRole("heading", { name })).toBeVisible();
    await expect(header.getByText(`Level ${level}`, { exact: true })).toBeVisible();
  }
});

test("digging clicks advance tunnels without keyboard controls", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(
      /* @vite-ignore */ fixturePath
    );
    fixture.mount("digging");
  });
  const game = page.getByRole("region", { name: "Digging Dash minigame" });
  const tunnels = page.locator(".jamboreeDigTunnel");
  await expect(tunnels).toHaveCount(4);
  const widths = await tunnels
    .locator(".jamboreeDigTunnelDepth")
    .evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute("width"))));
  expect(widths).toEqual([65, 82.5, 135, 275]);
  const characterPositions = await tunnels
    .locator(":scope > g:first-of-type")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("transform")));
  expect(
    characterPositions.map((transform) => Number(transform?.match(/^translate\(([\d.]+)/)?.[1])),
  ).toEqual([63, 80.5, 133, 273]);
  const firstCharacter = tunnels.first().locator("g").first();
  const position = await firstCharacter.getAttribute("transform");
  await page.locator(".jamboreeMiniGameHeader h3").click();
  await expect(game.getByLabel("Player minigame scores").locator("strong").first()).toHaveText("1");
  await expect(tunnels.first().locator(".jamboreeDigTunnelDepth")).toHaveAttribute("width", "68.5");
  await expect(firstCharacter).not.toHaveAttribute("transform", position!);
  await game.getByLabel("Player minigame scores").click();
  await expect(game).not.toHaveAttribute("aria-keyshortcuts");
  for (const key of ["Space", "Enter", "ArrowLeft", "ArrowRight", "a"]) {
    await page.keyboard.press(key);
    await expect(game.getByLabel("Player minigame scores").locator("strong").first()).toHaveText(
      "2",
    );
  }
  for (let click = 0; click < 58; click += 1) await page.locator(".jamboreeMiniGamePrompt").click();
  await expect(game.getByLabel("Player minigame scores").locator("strong").first()).toHaveText(
    "60",
  );
  await expect(tunnels.first().locator(".jamboreeDigTunnelDepth")).toHaveAttribute("width", "275");
});
test("digging distances immediately match scores for humans and bots, including high scores", async ({
  page,
}) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging");
  });
  await expect(page.locator("body")).toHaveAttribute("data-fixture-dig-ready", "true");
  const scores = page.getByLabel("Player minigame scores").locator("strong");
  const human = page.locator('.jamboreeDigTunnel[data-player="1"] .jamboreeDigTunnelDepth');
  const bot = page.locator('.jamboreeDigTunnel[data-player="2"] .jamboreeDigTunnelDepth');
  const advance = async (player: number, count: number) => {
    await page.evaluate(
      ({ player, count }) => {
        for (let index = 0; index < count; index += 1) {
          window.dispatchEvent(new CustomEvent("fixture-dig-score", { detail: player }));
        }
      },
      { player, count },
    );
  };
  await advance(0, 20);
  await advance(1, 15);
  await expect(scores.nth(0)).toHaveText("20");
  await expect(scores.nth(1)).toHaveText("20");
  await expect(human).toHaveAttribute("width", "135");
  await expect(bot).toHaveAttribute("width", "135");
  await advance(0, 70);
  await advance(1, 70);
  await expect(scores.nth(0)).toHaveText("90");
  await expect(scores.nth(1)).toHaveText("90");
  await expect(human).toHaveAttribute("width", "318.5");
  await expect(bot).toHaveAttribute("width", "318.5");
  await advance(0, 30);
  await expect(scores.nth(0)).toHaveText("120");
  const higherScoreWidth = Number(await human.getAttribute("width"));
  expect(higherScoreWidth).toBeGreaterThan(318.5);
  expect(higherScoreWidth).toBeLessThan(362);
});

test("digging tools remain in the scene throughout their smaller swing", async ({ page }) => {
  await page.goto("/login");
  await page.addStyleTag({ content: ".jamboreeSceneDigTool { animation-play-state: paused; }" });
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging");
  });
  const tools = page.locator(".jamboreeSceneDigTool");
  await expect(tools).toHaveCount(4);
  const samples = await tools.evaluateAll((nodes) =>
    nodes.flatMap((node) => {
      if (!(node instanceof SVGElement)) throw new Error("Expected an SVG tool");
      const svg = node.ownerSVGElement!;
      const matrix = svg.getScreenCTM()!;
      const left = matrix.e;
      const top = matrix.f;
      const right = left + 400 * matrix.a;
      const bottom = top + 180 * matrix.d;
      const animation = node.getAnimations()[0];
      return [0, 40, 80, 120, 160].map((time) => {
        animation.currentTime = time;
        const bounds = node.getBoundingClientRect();
        return {
          time,
          rotate: getComputedStyle(node).rotate,
          bounds: [bounds.left, bounds.top, bounds.right, bounds.bottom],
          scene: [left, top, right, bottom],
          inside:
            bounds.left >= left &&
            bounds.right <= right &&
            bounds.top >= top &&
            bounds.bottom <= bottom,
        };
      });
    }),
  );
  expect(samples.filter((sample) => !sample.inside)).toEqual([]);
  expect(samples.filter((sample) => sample.time === 80).map((sample) => sample.rotate)).toEqual([
    "-12deg",
    "-12deg",
    "-12deg",
    "-12deg",
  ]);
});

test("digging animations restart only for the player whose score changed", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging");
  });
  const tunnels = page.locator(".jamboreeDigTunnel");
  const tools = tunnels.locator(".jamboreeSceneDigTool");
  await expect(tools).toHaveCount(4);
  await tools.evaluateAll((nodes) =>
    nodes.forEach((node) => node.setAttribute("data-probe", "original")),
  );
  await page.locator(".jamboreeMiniGamePrompt").click();
  await expect(tools.nth(0)).not.toHaveAttribute("data-probe");
  for (const index of [1, 2, 3]) {
    await expect(tools.nth(index)).toHaveAttribute("data-probe", "original");
  }
  await expect(tunnels.nth(1).locator(".jamboreeDigTunnelDepth")).toHaveAttribute("width", "82.5");
  await tools.nth(0).evaluate((node) => node.setAttribute("data-probe", "original"));
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("fixture-dig-score", { detail: 1 })),
  );
  await expect(tools.nth(1)).not.toHaveAttribute("data-probe");
  for (const index of [0, 2, 3]) {
    await expect(tools.nth(index)).toHaveAttribute("data-probe", "original");
  }
  await expect(tunnels.nth(1).locator(".jamboreeDigTunnelDepth")).toHaveAttribute("width", "86");
  await expect(tunnels.nth(0).locator(".jamboreeDigTunnelDepth")).toHaveAttribute("width", "68.5");
});

test("digging bots animate every click when updates contain multiple points", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging");
  });
  const bot = page.locator('.jamboreeDigTunnel[data-player="2"]');
  await expect(bot).toHaveAttribute("data-shown-score", "5");
  await bot.evaluate((element) => {
    const values: string[] = [];
    Object.assign(element, { digValues: values });
    new MutationObserver(() => values.push(element.getAttribute("data-shown-score") ?? "")).observe(
      element,
      { attributes: true, attributeFilter: ["data-shown-score"] },
    );
    for (let i = 0; i < 3; i += 1) {
      window.dispatchEvent(new CustomEvent("fixture-dig-score", { detail: 1 }));
    }
  });
  await expect(bot).toHaveAttribute("data-shown-score", "8");
  expect(
    await bot.evaluate((element) => {
      const values: unknown = Reflect.get(element, "digValues");
      return Array.isArray(values)
        ? values.filter((value): value is string => typeof value === "string")
        : [];
    }),
  ).toEqual(["6", "7", "8"]);
});

test("digging clicks do not score during instructions, after time, in results, or for spectators", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging", false, false, 0);
  });
  await expect(page.getByRole("timer", { name: "Instructions time remaining" })).toContainText(
    "Instructions",
  );
  await page.getByRole("heading", { name: "How to play" }).click();
  await page.clock.fastForward(5000);
  const score = page.getByLabel("Player minigame scores").locator("strong").first();
  await expect(score).toHaveText("0");
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging", false, false, 5000, -1);
  });
  await page.locator(".jamboreeScene").click();
  await expect(page.getByLabel("Player minigame scores").locator("strong").first()).toHaveText("0");
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging", false, false, 20000);
  });
  await expect(page.getByRole("timer", { name: "Minigame time remaining" })).toContainText("0");
  await page.locator(".jamboreeScene").click();
  await expect(page.getByLabel("Player minigame scores").locator("strong").first()).toHaveText("0");
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging", false, true);
  });
  await page.locator(".jamboreeMiniGamePrompt").click();
  await expect(page.getByLabel("Minigame scores").locator("li").first()).toContainText("2 pts");
});

test("lumber held keys stop on release or blur without accumulating delayed moves", async ({
  page,
}) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("lumber-tumble", false, false, 5000, 0, 400);
  });
  const player = page.locator('.jamboreeLumberPlayer[data-player="1"]');
  await expect(player).toBeVisible();
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(300);
  await expect(page.locator("body")).toHaveAttribute("data-fixture-lumber-moves", "1");
  await page.keyboard.up("ArrowRight");
  await expect(player).toHaveAttribute("data-x", "65");
  await page.waitForTimeout(350);
  await expect(player).toHaveAttribute("data-x", "65");
  await expect(page.locator("body")).toHaveAttribute("data-fixture-lumber-moves", "1");

  await page.keyboard.down("ArrowLeft");
  await expect(page.locator("body")).toHaveAttribute("data-fixture-lumber-moves", "2");
  await expect(page.locator("body")).toHaveAttribute("data-fixture-lumber-moves", "3", {
    timeout: 1500,
  });
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.keyboard.up("ArrowLeft");
  await expect(player).toHaveAttribute("data-x", "55");
  await page.waitForTimeout(350);
  await expect(page.locator("body")).toHaveAttribute("data-fixture-lumber-moves", "3");
});

test("an eliminated lumber player cannot move", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(
      /* @vite-ignore */ fixturePath
    );
    fixture.mount("lumber-tumble", true);
  });
  const player = page.locator('.jamboreeLumberPlayer[data-player="1"]');
  await expect(page.getByText("You're out! Watch the remaining players.")).toBeVisible();
  await expect(player).toHaveClass(/is-out/);
  await page.keyboard.press("ArrowRight");
  await expect(player).toHaveAttribute("data-position", "20");
  await expect(player).toHaveAttribute("data-x", "60");
});

test("lumber scene stays the same size when the player is eliminated", async ({ page }) => {
  for (const viewport of [
    { width: 900, height: 600 },
    { width: 280, height: 400 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/login");
    await page.evaluate(async () => {
      const path = "/tests/e2e/fixtures/minigame.tsx";
      const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
      fixture.mount("lumber-tumble");
    });
    await expect(page.locator("body")).toHaveAttribute("data-fixture-lumber-ready", "true");
    const scene = page.locator(".jamboreeScene");
    await expect(scene).toBeVisible();
    const before = await scene.boundingBox();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-lumber-eliminate")));
    await expect(page.getByText("You're out! Watch the remaining players.")).toBeVisible();
    const after = await scene.boundingBox();
    expect(after).toEqual(before);
    await expectMinigameFits(page, ".jamboreeMiniGamePlay");
  }
});

test("rolling log respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("lumber-tumble");
  });
  await expect(page.locator(".jamboreeLogBark")).toHaveCSS("animation-name", "none");
});

test("fishing ignores Enter and Space while clicks still cast and reel", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(
      /* @vite-ignore */ fixturePath
    );
    fixture.mount("fishing");
  });
  const shadow = page.locator('.jamboreeFishShadow[data-fish="2"]');
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(page.getByText("Tap a fish shadow, then tap when it wiggles!")).toBeVisible();
  await shadow.click();
  await expect(page.getByText("Wait for the bite...")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(page.getByText("Wait for the bite...")).toBeVisible();
  await shadow.click();
  await expect(page.getByText("Missed! Tap a shadow to try again.")).toBeVisible();
  const missed = page.locator('.jamboreeFishCaught[data-catch-player="1"]');
  await expect(missed).toHaveAttribute("data-outcome", "failure");
  await expect(missed.locator("text")).toHaveCSS("fill", "rgb(173, 41, 36)");
  await expect(missed).toContainText("Miss");
  await expect(page.getByLabel("Player minigame scores").locator("strong").first()).toHaveText("0");
  await shadow.click();
  await expect(page.getByText("Your fish is biting! Tap the water now!")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByText("Your fish is biting! Tap the water now!")).toBeVisible();
  await shadow.click();
  await expect(page.getByLabel("Player minigame scores").locator("strong").first()).toHaveText("4");
});

test("fish shadows swim without point labels and occupied fish cannot be cast on", async ({
  page,
}) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("fishing");
  });
  const shadows = page.locator(".jamboreeFishShadow");
  await expect(shadows).toHaveCount(6);
  await expect(shadows.locator("text")).toHaveCount(0);
  const moving = shadows.nth(0);
  const position = await moving.getAttribute("transform");
  await expect.poll(() => moving.getAttribute("transform")).not.toBe(position);
  const occupied = shadows.nth(1);
  await expect(occupied).toHaveAttribute("data-owner", "2");
  await occupied.click();
  await expect(page.getByText("That fish is already hooked. Try another shadow.")).toBeVisible();
  await expect(page.locator('[data-cast-player="1"]')).toHaveCount(0);
  await shadows.nth(3).click();
  await expect(page.locator('[data-cast-player="1"]')).toBeVisible();
  await expect(shadows.nth(3)).toHaveAttribute("data-owner", "1");
});

test("only your hooked fish turns yellow while other players fish", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("fishing");
  });
  const otherFish = page.locator('.jamboreeFishShadow[data-fish="1"]');
  const ownFish = page.locator('.jamboreeFishShadow[data-fish="0"]');
  await expect(otherFish).toHaveAttribute("data-owner", "2");
  await expect(otherFish).not.toHaveClass(/is-biting/);
  await ownFish.click();
  await expect(ownFish).toHaveClass(/is-biting/);
  await expect(otherFish).not.toHaveClass(/is-biting/);
  await ownFish.click();
  await expect(page.getByText("Caught! Tap another shadow.")).toBeVisible();
});

test("fish stop swimming when reduced motion is requested", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("fishing");
  });
  const shadow = page.locator('.jamboreeFishShadow[data-fish="0"]');
  await expect(shadow).toBeVisible();
  const position = await shadow.getAttribute("transform");
  await expect(page.getByRole("timer")).toContainText("14", { timeout: 3000 });
  await expect(shadow).toHaveAttribute("transform", position!);
});

test("an expired bite displays a miss", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(
      /* @vite-ignore */ fixturePath
    );
    fixture.mount("fishing");
  });
  await page.locator('.jamboreeFishShadow[data-fish="2"]').click();
  await expect(page.getByText("It got away! Tap a shadow to try again.")).toBeVisible();
  const missed = page.locator('.jamboreeFishCaught[data-catch-player="1"]');
  await expect(missed).toHaveAttribute("data-outcome", "failure");
  await expect(missed.locator("text")).toHaveCSS("fill", "rgb(173, 41, 36)");
});

test("lumber play shows survival status instead of points", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(
      /* @vite-ignore */ fixturePath
    );
    fixture.mount("lumber-tumble");
  });
  const statuses = page.getByLabel("Player survival status");
  await expect(statuses.getByText("Alive")).toHaveCount(3);
  await expect(statuses.getByText("Out")).toHaveCount(1);
  await expect(statuses.getByText(/pts/)).toHaveCount(0);
});

for (const kind of ["digging", "fishing", "lumber-tumble"] as const) {
  test(`${kind} instructions fit the small game panel`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await page.evaluate(async (gameKind) => {
      const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
      const fixture: typeof import("./fixtures/minigame") = await import(
        /* @vite-ignore */ fixturePath
      );
      fixture.mount(gameKind, false, false, 0);
      const container = document.body.firstElementChild as HTMLElement;
      container.style.width = "156px";
      container.style.height = "162px";
    }, kind);
    await expect(page.getByRole("heading", { name: "How to play" })).toBeVisible();
    await expectMinigameFits(page, ".jamboreeMiniGamePlay");
  });
}

test("lumber results fit a narrow game panel", async ({ page }) => {
  await page.setViewportSize({ width: 156, height: 400 });
  await page.goto("/login");
  await page.evaluate(async () => {
    const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(
      /* @vite-ignore */ fixturePath
    );
    fixture.mount("lumber-tumble", false, true);
  });
  await expect(page.getByText("+10 coins").first()).toBeVisible();
  await expect(page.getByText(/pts/)).toHaveCount(0);
  await expectMinigameFits(page, ".jamboreeMiniGameResults");
});

test("lumber results award both surviving players", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(
      /* @vite-ignore */ fixturePath
    );
    fixture.mount("lumber-tumble", true, true);
  });
  const results = page.getByRole("list", { name: "Minigame results" });
  await expect(results.locator(".is-winner")).toHaveCount(2);
  await expect(results.getByText("+10 coins")).toHaveCount(2);
  await expect(results.getByText("Out")).toHaveCount(2);
});

for (const noSurvivors of [false, true]) {
  test(`lumber results show ${noSurvivors ? "no winners" : "only survivors as winners"}`, async ({
    page,
  }) => {
    await page.goto("/login");
    await page.evaluate(async (none) => {
      const fixturePath = "/tests/e2e/fixtures/minigame.tsx";
      const fixture: typeof import("./fixtures/minigame") = await import(
        /* @vite-ignore */ fixturePath
      );
      fixture.mount("lumber-tumble", false, true, 5000, 0, 0, none);
    }, noSurvivors);
    const results = page.getByRole("list", { name: "Minigame results" });
    await expect(results.locator(".is-winner")).toHaveCount(noSurvivors ? 0 : 3);
    await expect(results.getByText("+10 coins")).toHaveCount(noSurvivors ? 0 : 3);
    await expect(results.getByText("Out")).toHaveCount(noSurvivors ? 4 : 1);
    await expect(results.getByText(/pts/)).toHaveCount(0);
    if (noSurvivors) await expect(page.getByText("No survivors. Nobody wins.")).toBeVisible();
  });
}

test("four players join a Jamboree lobby and only the host can start", async ({ browser }) => {
  test.setTimeout(90_000);
  const usernamePrefix = `jamboree-e2e-${Math.floor(Math.random() * 1_000_000_000)}`;
  const usernames = Array.from({ length: 4 }, (_, index) => `${usernamePrefix}-${index}`);
  const contexts = await Promise.all(usernames.map(() => browser.newContext()));
  const pages = await Promise.all(contexts.map((context) => context.newPage()));

  try {
    await signUpUser(pages[0], usernames[0]);

    await pages[0].getByRole("button", { name: "Create New Game" }).click();
    await pages[0].waitForURL("/game/new");
    await pages[0].getByLabel("Game selection").selectOption("jamboree");
    await pages[0].getByLabel("Number of rounds").selectOption("5");
    await pages[0].getByRole("button", { name: "Create New Game" }).click();
    await pages[0].waitForURL(/\/game\/(?!new$)[^/]+$/);

    for (const [index, page] of pages.slice(1).entries()) {
      await signUpUser(page, usernames[index + 1]);
      await page
        .getByRole("listitem")
        .filter({ hasText: "Jamboree Board Game" })
        .first()
        .getByRole("link", { name: /^A game of .+/ })
        .click();
    }
    await expect(pages[0].getByText("Rounds: 5")).toBeVisible();
    // The lobby's own status line; the notification toasts are also a status region
    const lobbyStatus = pages[0].locator("p[role='status']");
    await expect(lobbyStatus).toHaveText("Waiting for 3 more players to join.");
    await expect(pages[0].getByRole("button", { name: "Start Game" })).toBeDisabled();
    await expect(
      pages[0].getByRole("group", { name: "Character choices" }).getByRole("button"),
    ).toHaveCount(14);
    await expect(pages[1].getByRole("button", { name: /^Bowser/ })).toBeDisabled();
    await pages[0].getByRole("button", { name: /^Bowser/ }).click();
    await expect(pages[1].getByRole("button", { name: /^Bowser/ })).toHaveText(/Taken/);
    const hostSeat = pages[1].getByRole("list", { name: "Lobby seats" }).getByRole("listitem");
    await expect(hostSeat.first()).toContainText(usernames[0]);
    await expect(hostSeat.first()).toContainText("Host · Bowser");

    for (const [index, page] of pages.slice(1).entries()) {
      await page.getByRole("button", { name: "Join Game" }).click();
      const remainingPlayers = 2 - index;
      if (remainingPlayers > 0) {
        const label = remainingPlayers === 1 ? "player" : "players";
        await expect(lobbyStatus).toHaveText(
          `Waiting for ${remainingPlayers} more ${label} to join.`,
        );
      }
    }

    await expect(lobbyStatus).toHaveText("All 4 seats are filled. Waiting for the host to start.");
    await expect(pages[0].getByRole("button", { name: "Start Game" })).toBeEnabled();
    await expect(pages[1].getByRole("button", { name: "Host starts game" })).toBeDisabled();
    await expect(pages[1].getByRole("button", { name: /^Bowser/ })).toBeDisabled();
    await pages[1].getByRole("button", { name: /^Boo/ }).click();
    await expect(pages[0].getByRole("button", { name: /^Boo/ })).toBeDisabled();
    await pages[0].getByRole("button", { name: /^Toadette/ }).click();
    await expect(pages[1].getByRole("button", { name: /^Bowser/ })).toBeEnabled();
    await pages[1].reload();
    await pages[1].getByLabel("Username").fill(usernames[1]);
    await pages[1].getByLabel("Password", { exact: true }).fill(`pwd-for-${usernames[1]}`);
    await pages[1].getByRole("button", { name: "Log In", exact: true }).click();
    await pages[1].waitForURL("/");
    await pages[1]
      .getByRole("listitem")
      .filter({ hasText: "Jamboree Board Game" })
      .first()
      .getByRole("link", { name: /^A game of .+/ })
      .click();
    await expect(pages[1].getByRole("button", { name: /^Boo/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(pages[1].getByRole("button", { name: /^Toadette/ })).toBeDisabled();

    await pages[0].getByRole("button", { name: "Start Game" }).click();
    await Promise.all(pages.map((page) => expect(page.getByText("Round 1 of 5")).toBeVisible()));
    await Promise.all(
      pages.map((page) => page.getByRole("button", { name: "Start playing" }).click()),
    );
    await expect(pages[0].locator(".jamboreeScoreCharacter").nth(0)).toHaveText("Toadette");
    await expect(pages[0].locator(".jamboreeScoreCharacter").nth(1)).toHaveText("Boo");

    await expect(pages[0].getByRole("button", { name: "Roll Dice" })).toBeEnabled();
    for (const page of pages.slice(1)) {
      await expect(page.getByRole("button", { name: /^Waiting for / })).toBeDisabled();
    }

    await pages[0].getByRole("button", { name: "Roll Dice" }).click();
    await Promise.all(
      pages.map((page) =>
        expect(
          page.getByRole("status", { name: `${usernames[0]} is rolling the die` }),
        ).toBeVisible(),
      ),
    );
    const rollResults = await Promise.all(
      pages.map(async (page) => {
        const result = page.locator(".jamboreeRollResult");
        await expect(result).toBeVisible();
        return result.locator(".jamboreeDie").textContent();
      }),
    );
    expect(new Set(rollResults).size).toBe(1);
    await pages[0].getByRole("button", { name: /Forward to space/ }).click();
    await Promise.all(
      pages.map((page) => expect(page.getByText(`${usernames[0]} chose forward.`)).toBeVisible()),
    );
    await expect(pages[0].locator(".jamboreeTurn")).toContainText(/has a star choice|is up/, {
      timeout: 10_000,
    });
    await continueIfAtStar(pages[0]);
    await expect(pages[0].getByRole("button", { name: /^Waiting for / })).toBeDisabled();
    await expect(pages[1].getByRole("button", { name: "Roll Dice" })).toBeEnabled();
    await pages[1].getByRole("button", { name: "Roll Dice" }).click();
    const secondRollResults = await Promise.all(
      pages.map(async (page) => {
        const result = page.locator(".jamboreeRollResult");
        await expect(result).toContainText(`${usernames[1]} rolled`);
        return result.locator(".jamboreeDie").textContent();
      }),
    );
    expect(new Set(secondRollResults).size).toBe(1);
    await pages[1].getByRole("button", { name: /Forward to space/ }).click();
    await Promise.all(
      pages.map((page) => expect(page.getByText(`${usernames[1]} chose forward.`)).toBeVisible()),
    );
    await expect(pages[1].locator(".jamboreeTurn")).toContainText(/has a star choice|is up/, {
      timeout: 10_000,
    });
    await continueIfAtStar(pages[1]);
    await expect(pages[1].getByRole("button", { name: /^Waiting for / })).toBeDisabled();
    await expect(pages[2].getByRole("button", { name: "Roll Dice" })).toBeEnabled();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("bot rolls and decisions play in order before the minigame", async ({ page }) => {
  test.setTimeout(90_000);
  const username = `jb${Math.floor(Math.random() * 1_000_000_000)}`;
  await signUpUser(page, username);
  await page.getByRole("button", { name: "Create New Game" }).click();
  await page.waitForURL("/game/new");
  await page.getByLabel("Game selection").selectOption("jamboree");
  await page.getByLabel("Number of bots").selectOption("3");
  await page.getByRole("button", { name: "Create New Game" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await page.getByRole("button", { name: "Start playing" }).click();
  await page.getByRole("button", { name: "Roll Dice" }).click();
  await page.getByRole("button", { name: /Forward to space/ }).click();
  await expect(
    page
      .getByRole("button", { name: "Continue", exact: true })
      .or(page.getByRole("status", { name: "Bot 1 is rolling the die" })),
  ).toBeVisible({ timeout: 15_000 });
  await continueIfAtStar(page);
  for (const botNumber of [1, 2, 3]) {
    await expect(
      page.getByRole("status", { name: `Bot ${botNumber} is rolling the die` }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".jamboreeRollResult")).toContainText(`Bot ${botNumber} rolled`);
    await expect(
      page.getByText(new RegExp(`Bot ${botNumber} chose (forward|backward)\\.`)),
    ).toBeVisible({
      timeout: 5000,
    });
  }
  await expect(page.locator(".jamboreeMiniGame")).toBeVisible({ timeout: 15_000 });
});

test("the host can add bots that take server-controlled turns", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  const username = `jb${Math.floor(Math.random() * 1_000_000_000)}`;
  const viewports = [
    { width: 1440, height: 900 },
    { width: 768, height: 850 },
    { width: 390, height: 844 },
  ];

  try {
    await page.setViewportSize(viewports[0]);
    await signUpUser(page, username);
    await page.getByRole("button", { name: "Create New Game" }).click();
    await page.waitForURL("/game/new");
    await page.getByLabel("Game selection").selectOption("jamboree");
    await page.getByLabel("Number of rounds").selectOption("5");
    await page.getByLabel("Number of bots").selectOption("3");
    await page.getByRole("button", { name: "Create New Game" }).click();
    await page.waitForURL(/\/game\/(?!new$)[^/]+$/);

    const lobbySeats = page.getByRole("list", { name: "Lobby seats" });
    for (const botNumber of [1, 2, 3]) {
      await expect(
        lobbySeats.getByRole("listitem").filter({ hasText: `Bot ${botNumber}` }),
      ).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Start Game" })).toBeEnabled();
    await page.getByRole("button", { name: "Mario" }).click();
    await page.getByRole("button", { name: "Start Game" }).click();
    await page.getByRole("button", { name: "Start playing" }).click();
    await expect(page.getByText("Round 1 of 5")).toBeVisible();
    const board = page.getByRole("grid", { name: "24-space board" });
    await expect(board.locator(".jamboreePlayerMarker")).toHaveCount(4);
    const boardScores = page.getByLabel("Player scores");
    await expect(boardScores.locator(".jamboreeScore")).toHaveCount(4);
    await expect(boardScores.locator(".jamboreeScore").first().locator("strong")).toHaveText(
      username,
    );
    await expect(boardScores.locator(".jamboreeScore").nth(1).locator("strong")).toHaveText(
      "Bot 1",
    );
    await expect(boardScores.locator(".jamboreeCoinIcon")).toHaveCount(4);
    await expect(boardScores.locator(".jamboreeStarIcon")).toHaveCount(4);
    await expect(boardScores.locator(".jamboreeCoinIcon").first()).toHaveCSS(
      "color",
      "rgb(211, 145, 26)",
    );
    await expect(boardScores.locator(".jamboreeStarIcon").first()).toHaveCSS(
      "color",
      "rgb(187, 130, 21)",
    );
    const boardCard = boardScores.locator(".jamboreeScore").first();
    const boardCardWidth = (await boardCard.boundingBox())!.width;
    expect(
      await boardCard.locator("strong").evaluate((name) => name.scrollWidth <= name.clientWidth),
    ).toBe(true);

    await page.getByRole("button", { name: "Roll Dice" }).click();
    await page.getByRole("button", { name: /Forward to space/ }).click();
    await expect(
      page
        .getByRole("button", { name: "Continue", exact: true })
        .or(page.getByRole("status", { name: "Bot 1 is rolling the die" })),
    ).toBeVisible({ timeout: 15_000 });
    await continueIfAtStar(page);
    for (const botNumber of [1, 2, 3]) {
      await expect(
        page.getByRole("status", { name: `Bot ${botNumber} is rolling the die` }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(".jamboreeRollResult")).toContainText(`Bot ${botNumber} rolled`);
      await expect(page.getByRole("button", { name: /Forward to space/ })).toBeDisabled();
      await expect(
        page.getByText(new RegExp(`Bot ${botNumber} chose (forward|backward)\\.`)),
      ).toBeVisible({
        timeout: 5000,
      });
    }
    await expect(page.locator(".jamboreeMiniGame")).toBeVisible({ timeout: 15_000 });
    await expect(boardScores.locator(".jamboreeScore")).toHaveCount(4);
    await expect(boardCard.locator("strong")).toHaveText(username);
    expect(Math.abs((await boardCard.boundingBox())!.width - boardCardWidth)).toBeLessThan(1);
    for (let index = 0; index < 4; index += 1) {
      const card = boardScores.locator(".jamboreeScore").nth(index);
      await expect(
        card.locator(`.jamboreePlayerMarker[data-player-number="${index + 1}"]`),
      ).toBeVisible();
      await expect(card.locator(".jamboreeCoinIcon")).toBeVisible();
      await expect(card.locator(".jamboreeStarIcon")).toBeVisible();
      await expect(card.locator(".jamboreeScoreCharacter")).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: "How to play" })).toBeVisible();
    await expect(page.getByText(/(?:Highest score|Survivors) wins? 10 coins/)).toBeVisible();
    await expect(page.getByRole("timer", { name: "Instructions time remaining" })).toBeVisible();
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expectMinigameFits(page, ".jamboreeMiniGamePlay");
    }
    await expect(page.getByRole("timer", { name: "Minigame time remaining" })).toBeVisible({
      timeout: 7_000,
    });
    await expect(
      page.getByLabel(/Player minigame scores|Player survival status/).locator("strong"),
    ).toHaveCount(4);
    await expect(page.locator(".jamboreeScene")).toBeVisible();
    const fishShadow = page.locator(".jamboreeFishShadow").first();
    if (await fishShadow.count()) await fishShadow.click();
    else if (await page.locator(".jamboreeMiniGamePlay-digging").count()) {
      await page.locator(".jamboreeMiniGamePrompt").click();
    } else await page.keyboard.press("ArrowRight");
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expectMinigameFits(page, ".jamboreeMiniGamePlay");
    }
    const results = page.locator(".jamboreeMiniGameResults");
    await expect(results).toBeVisible({ timeout: 18_000 });

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      const layout = await page.locator(".jamboreeMiniGame").evaluate((container) => {
        const rankings = container.querySelector(".jamboreeMiniGameRankings")!;
        const continuation = container.querySelector(".jamboreeMiniGameContinue")!;
        const panel = container.closest(".jamboreeGame")!;
        const scores = panel.querySelector(".jamboreeScoreboard")!;
        return {
          panelHeight: panel.clientHeight,
          containerHeight: container.getBoundingClientRect().height,
          rankingsBottom: rankings.getBoundingClientRect().bottom,
          continueTop: continuation.getBoundingClientRect().top,
          continueBottom: continuation.getBoundingClientRect().bottom,
          scoresTop: scores.getBoundingClientRect().top,
        };
      });
      expect(layout.containerHeight).toBeLessThanOrEqual(layout.panelHeight);
      expect(layout.continueTop).toBeGreaterThanOrEqual(layout.rankingsBottom);
      expect(layout.scoresTop, JSON.stringify({ viewport, layout })).toBeGreaterThanOrEqual(
        layout.continueBottom,
      );
      await expectMinigameFits(page, ".jamboreeMiniGameResults");
      const cards = boardScores.locator(".jamboreeScore");
      for (let index = 0; index < 4; index += 1) {
        const card = cards.nth(index);
        await card.scrollIntoViewIfNeeded();
        const cardBounds = await card.evaluate((element) => {
          const frame = element.closest(".gameFrame")!.getBoundingClientRect();
          const rect = element.getBoundingClientRect();
          return {
            top: rect.top - frame.top,
            bottom: frame.bottom - rect.bottom,
            left: rect.left - frame.left,
            right: frame.right - rect.right,
          };
        });
        expect(
          Math.min(cardBounds.top, cardBounds.bottom, cardBounds.left, cardBounds.right),
          JSON.stringify({ viewport, cardBounds }),
        ).toBeGreaterThanOrEqual(-1);
      }
      await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("Round 2 of 5")).toBeVisible();
    await expect(board.locator(".jamboreePlayerMarker")).toHaveCount(4);
  } finally {
    await context.close();
  }
});
