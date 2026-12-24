import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const theme of ["dark", "light"] as const) {
  for (const width of [375, 768, 1280, 1920]) {
    test(`${theme} hero at ${width}px: accessible, stable, no overflow`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.addInitScript(
        (theme) => localStorage.setItem("theme", theme),
        theme,
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        // Vercel injects this endpoint only on its hosting platform.
        // Record the pre-existing local-preview issue without hiding hero errors.
        if (
          `${message.location().url} ${message.text()}`.includes(
            "/_vercel/insights/script.js",
          )
        ) {
          testInfo.annotations.push({
            type: "existing-preview-error",
            description: message.text(),
          });
          return;
        }
        if (message.type() === "error" || /hydration/i.test(message.text()))
          errors.push(message.text());
      });
      await page.goto("/");
      const hero = page.locator(".gitvision-hero");
      await expect(hero).toHaveCount(1);
      await expect(hero.getByRole("heading", { level: 1 })).toHaveText(
        "Understand any codebase at the speed of thought",
      );
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);

      const violations = await new AxeBuilder({ page })
        .include(".gitvision-hero")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(violations.violations).toEqual([]);

      await hero.screenshot({
        path: testInfo.outputPath(`hero-${theme}-${width}.png`),
        animations: "disabled",
      });

      const input = hero.getByLabel("Start with a repository");
      await input.click();
      await expect(input).toBeFocused();
      expect(
        await input.evaluate(
          (element) => getComputedStyle(element).outlineWidth,
        ),
      ).toBe("0px");
      expect(
        await hero
          .locator(".hero-search")
          .evaluate((element) => getComputedStyle(element).boxShadow),
      ).not.toBe("none");

      for (const control of await hero.locator("a, button, input").all()) {
        const bounds = await control.boundingBox();
        if (bounds) expect(bounds.height).toBeGreaterThanOrEqual(44);
      }
      expect(errors).toEqual([]);
    });
  }
}

test("keyboard shortcut, validation, and CTA destinations", async ({
  page,
}) => {
  await page.goto("/");
  const hero = page.locator(".gitvision-hero");
  await expect(hero).toHaveCount(1);
  const input = hero.getByLabel("Start with a repository");
  await page.keyboard.press("/");
  await expect(input).toBeFocused();
  await input.fill("https://gitlab.com/owner/repo");
  await input.press("Enter");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(
    hero.getByText("Enter a GitHub repository URL or owner/repo."),
  ).toBeVisible();
  await expect(
    hero.getByRole("link", { name: "Get started for free" }),
  ).toHaveAttribute("href", "/sign-up");
  await expect(
    hero.getByRole("link", { name: "See how it works" }),
  ).toHaveAttribute("href", "#features");
  await expect(
    hero.getByRole("link", { name: /GitVision 2.0/ }),
  ).toHaveAttribute("href", "#features");
});

test("button press feedback overrides hover lift", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const hero = page.locator(".gitvision-hero");
  const primary = hero.getByRole("link", { name: "Get started for free" });
  const secondary = hero.getByRole("link", { name: "See how it works" });

  // Prevent navigation while testing real :hover + :active mouse press
  await page.evaluate(() => {
    document
      .querySelectorAll(
        ".gitvision-hero a.hero-btn-primary, .gitvision-hero a.hero-btn-secondary",
      )
      .forEach((el) =>
        el.addEventListener("click", (e) => e.preventDefault(), {
          capture: true,
        }),
      );
  });

  await primary.hover();
  await expect
    .poll(() => primary.evaluate((el) => getComputedStyle(el).transform))
    .toBe("matrix(1, 0, 0, 1, 0, -1)");
  await page.mouse.down();
  await expect
    .poll(() => primary.evaluate((el) => getComputedStyle(el).transform))
    .toBe("matrix(0.97, 0, 0, 0.97, 0, 1)");
  const activeShadow = await primary.evaluate(
    (el) => getComputedStyle(el).boxShadow,
  );
  expect(activeShadow).toContain("inset");
  expect(activeShadow).toContain("rgba(0, 0, 0, 0.38)");
  await page.mouse.up();

  await secondary.hover();
  await expect
    .poll(() => secondary.evaluate((el) => getComputedStyle(el).transform))
    .toBe("matrix(1, 0, 0, 1, 0, -1)");
  await page.mouse.down();
  await expect
    .poll(() => secondary.evaluate((el) => getComputedStyle(el).transform))
    .toBe("matrix(0.97, 0, 0, 0.97, 0, 1)");
  await page.mouse.up();

  // Sheen resets cleanly offscreen without rewinding after hover ends
  await page.mouse.move(10, 10);
  await expect(primary.locator(".hero-btn-sheen")).toHaveCSS("opacity", "0");

  // Typing into the empty search input immediately yields white text on the enabled blue button
  const searchInput = hero.getByLabel("Start with a repository");
  const submitBtn = hero.getByRole("button", { name: "Analyze repository" });
  await searchInput.fill("v");
  expect(await submitBtn.evaluate((el) => getComputedStyle(el).color)).toBe(
    "rgb(255, 255, 255)",
  );
});

test("headline, search, and stats are visible without JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 1000 },
  });
  const page = await context.newPage();
  await page.goto("http://localhost:3000");
  const hero = page.locator(".gitvision-hero");
  await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(hero.getByLabel("Start with a repository")).toBeVisible();
  await expect(
    hero.getByRole("link", { name: "View on GitHub" }),
  ).toBeVisible();
  await context.close();
});

test("touch devices use usable inputs and no horizontal overflow", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 1000 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto("http://localhost:3000");
  const hero = page.locator(".gitvision-hero");
  const input = hero.getByLabel("Start with a repository");
  await input.tap();
  await expect(input).toBeFocused();
  await input.fill("owner/repo");
  await expect(
    hero.getByRole("button", { name: "Analyze repository" }),
  ).toBeEnabled();
  await expect(page.locator(".landing-cursor")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await context.close();
});

test("cursor trail stays behind landing content and respects reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const canvas = page.locator(".landing-cursor canvas");
  await expect(canvas).toBeAttached();

  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Features" })
    .click();
  await expect(page.locator("#features")).toBeInViewport();

  const footer = page.getByRole("contentinfo");
  for (const foreground of [
    page.locator("#hero-heading"),
    page.locator("#features h3").first(),
    page.locator("#pricing h2").first(),
    page.getByRole("link", { name: "Sign up for free" }),
    footer.getByRole("heading", { level: 3 }).first(),
  ]) {
    await foreground.scrollIntoViewIfNeeded();
    expect(
      await foreground.evaluate((element) => {
        const cursor = document.querySelector<HTMLElement>(".landing-cursor")!;
        const { x, y, width, height } = element.getBoundingClientRect();
        cursor.style.pointerEvents = "auto";
        try {
          const layers = document.elementsFromPoint(
            x + width / 2,
            y + height / 2,
          );
          const foreground = layers.findIndex((layer) =>
            element.contains(layer),
          );
          return foreground >= 0 && layers.indexOf(cursor) > foreground;
        } finally {
          cursor.style.removeProperty("pointer-events");
        }
      }),
    ).toBe(true);
  }

  await footer.scrollIntoViewIfNeeded();
  const footerBox = (await footer.boundingBox())!;
  const y = Math.floor(footerBox.y + footerBox.height / 2);

  await expect
    .poll(async () => {
      await page.mouse.move(200, y);
      await page.mouse.move(600, y, { steps: 12 });
      return canvas.evaluate((element: HTMLCanvasElement, y) => {
        const scale = element.height / element.clientHeight;
        const pixels = element
          .getContext("2d")!
          .getImageData(0, (y - 12) * scale, element.width, 24 * scale);
        return pixels.data.some((value, index) => index % 4 === 3 && value > 0);
      }, y);
    })
    .toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveCount(0);
});

test("hero accent scoping and 1280x800 above-the-fold framing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const hero = page.locator(".gitvision-hero");
  await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(hero.getByRole("heading", { level: 2 })).toHaveCount(0);
  await expect(
    hero.getByRole("button", { name: /facebook\/react|vercel\/next\.js/ }),
  ).toHaveCount(0);
  await expect(hero.getByLabel("Start with a repository")).toBeInViewport();
  await expect(
    hero.getByRole("link", { name: "View on GitHub" }),
  ).toBeInViewport();
  await expect(hero.locator(".hero-accent")).toHaveCount(1);
  const accents = await hero.locator(".hero-accent").allTextContents();
  expect(accents).toEqual(["speed of thought"]);
  expect(await hero.locator("h1 .hero-accent").count()).toBe(1);

  const framing = await hero.evaluate((section) => {
    const accent = section.querySelector(".hero-accent");
    const accentStyles = accent ? getComputedStyle(accent) : null;
    return {
      heroBottom: section.getBoundingClientRect().bottom,
      viewportHeight: window.innerHeight,
      accentAfter: accent
        ? getComputedStyle(accent, "::after").content
        : "none",
      accentAnim: accentStyles?.animationName ?? "none",
    };
  });

  expect(framing.heroBottom).toBe(framing.viewportHeight);
  expect(framing.accentAfter).toBe("none");
  expect(framing.accentAnim).toBe("none");
});
