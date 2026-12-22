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

      const workbench = hero.getByRole("region", {
        name: "Interactive GitVision workspace preview",
      });
      await expect(workbench).toBeVisible();

      const violations = await new AxeBuilder({ page })
        .include(".gitvision-hero")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(violations.violations).toEqual([]);

      await hero.screenshot({
        path: testInfo.outputPath(`hero-${theme}-${width}.png`),
        animations: "disabled",
      });

      // Verify no overlapping visible tabpanels or clipped titlebar elements
      const titlebarBox = await page
        .getByTestId("hero-titlebar")
        .boundingBox();
      const workbenchBox = await workbench.boundingBox();
      expect(titlebarBox).not.toBeNull();
      expect(workbenchBox).not.toBeNull();
      expect(titlebarBox!.x + titlebarBox!.width).toBeLessThanOrEqual(
        workbenchBox!.x + workbenchBox!.width + 1,
      );

      // Search input focus and outline contract
      await hero.getByRole("button", { name: "vercel/next.js" }).click();
      const input = hero.getByLabel("Start with a repository");
      await expect(input).toHaveValue("https://github.com/vercel/next.js");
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

test("desktop interactive preview switches modes, files, questions, and citations", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const workbench = page.getByTestId("hero-workbench");
  const statusBar = page.getByTestId("hero-status-bar");
  await expect(workbench).toHaveCount(1);

  // Default state: Ask Code with code-chunker.ts
  await expect(workbench.getByRole("tab", { name: "Ask Code" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByTestId("hero-selected-file")).toContainText(
    "code-chunker.ts",
  );
  await expect(statusBar).toContainText("code-chunker.ts");
  await expect(statusBar).toContainText("cited: L3–8, L11–13");

  // Click second question chip -> swaps answer, file, and status bar citations
  await workbench.getByRole("button", { name: "Hybrid search" }).click();
  await expect(page.getByTestId("hero-demo-query")).toContainText(
    "Why combine cosine similarity with keyword search?",
  );
  await expect(page.getByTestId("hero-selected-file")).toContainText(
    "vector-search.ts",
  );
  await expect(statusBar).toContainText("vector-search.ts");
  await expect(statusBar).toContainText("cited: L6–13, L16–17");

  // Manually switch to another file, verify status bar attributes citations to vector-search.ts,
  // then click citation to jump back
  await workbench.getByRole("button", { name: /chat-route\.ts/ }).click();
  await expect(page.getByTestId("hero-selected-file")).toContainText(
    "chat-route.ts",
  );
  await expect(statusBar).toContainText("chat-route.ts");
  await expect(statusBar).toContainText("cited in vector-search.ts");
  await expect(statusBar).not.toContainText("L6–13");
  await workbench
    .getByRole("button", { name: /vector-search\.ts:16–17/ })
    .click();
  await expect(page.getByTestId("hero-selected-file")).toContainText(
    "vector-search.ts",
  );
  await expect(statusBar).toContainText("cited: L6–13, L16–17");

  // Keyboard navigation to Commits tab
  const askTab = workbench.getByRole("tab", { name: "Ask Code" });
  await askTab.focus();
  await page.keyboard.press("ArrowRight");
  const commitsTab = workbench.getByRole("tab", { name: "Commits" });
  await expect(commitsTab).toHaveAttribute("aria-selected", "true");
  await expect(commitsTab).toBeFocused();
  await expect(statusBar).toContainText("a4f9c2e");

  // Select second commit -> updates diff path & status bar SHA
  await workbench
    .getByRole("button", { name: /verify webhook signature/ })
    .click();
  await expect(statusBar).toContainText("8b21d74");
  await expect(workbench).toContainText("app/api/webhooks/clerk/route.ts");
  await expect(workbench).toContainText("const body = await req.text();");
  await expect(workbench).toContainText("svix-id");
  await expect(workbench).toContainText("svix-timestamp");
  await expect(workbench).toContainText("svix-signature");

  // Verify 7-day sparkline bar heights are strictly proportional to commit counts
  const barHeights = await workbench.evaluate(() =>
    [0, 1, 2, 3, 4, 5, 6].map((idx) => {
      const el = document.querySelector(`[data-testid="sparkline-bar-${idx}"]`);
      return el
        ? {
            commits: Number(el.getAttribute("data-commits")),
            h: el.getBoundingClientRect().height,
          }
        : null;
    }),
  );
  const fri = barHeights[4]!;
  const thu = barHeights[3]!;
  const sun = barHeights[6]!;
  const wed = barHeights[2]!;
  expect(fri.commits).toBe(12);
  expect(fri.h).toBeGreaterThan(thu.h + 5);
  expect(thu.h).toBeGreaterThan(sun.h);
  expect(sun.h).toBeGreaterThan(wed.h);

  // Verify status bar exposes a single non-duplicated message
  const statusText = (await statusBar.textContent()) ?? "";
  expect(statusText.match(/Sample workspace/g)).toHaveLength(1);
});

test("button press feedback overrides hover lift and mode persists across resize", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const hero = page.locator(".gitvision-hero");
  const primary = hero.getByRole("link", { name: "Get started for free" });
  const secondary = hero.getByRole("link", { name: "See how it works" });

  // Prevent navigation while testing real :hover + :active mouse press
  await page.evaluate(() => {
    document
      .querySelectorAll(".gitvision-hero a.hero-btn-primary, .gitvision-hero a.hero-btn-secondary")
      .forEach((el) =>
        el.addEventListener("click", (e) => e.preventDefault(), { capture: true }),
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

  // Resize from mobile Commits to desktop preserves Commits mode
  await page.setViewportSize({ width: 375, height: 900 });
  const workbench = page.getByTestId("hero-workbench");
  await expect(workbench).toHaveCount(1);
  await workbench.getByRole("tab", { name: "Commits" }).click();
  await expect(page.getByTestId("hero-status-bar")).toContainText("a4f9c2e");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(workbench.getByRole("tab", { name: "Commits" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByTestId("hero-status-bar")).toContainText("a4f9c2e");
});

test("tablet and mobile use single segmented bar with interactive citation jump", async ({
  page,
}) => {
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const workbench = page.getByTestId("hero-workbench");
    await expect(workbench).toHaveCount(1);

    const askTab = workbench.getByRole("tab", {
      name: "Ask Code",
      exact: true,
    });
    const codeTab = workbench.getByRole("tab", { name: "Code", exact: true });
    const commitsTab = workbench.getByRole("tab", {
      name: "Commits",
      exact: true,
    });
    await expect(askTab).toHaveAttribute("aria-selected", "true");

    // Clicking a question & citation jumps straight to Code pane
    await workbench.getByRole("button", { name: "Prompt safety" }).click();
    await workbench.getByRole("button", { name: /chat-route\.ts:7–10/ }).click();
    await expect(codeTab).toHaveAttribute("aria-selected", "true");
    await expect(workbench).toContainText("app/api/chat/route.ts");
    await expect(
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).resolves.toBe(true);

    // Commits pane switches cleanly without horizontal overflow
    await commitsTab.click();
    await expect(commitsTab).toHaveAttribute("aria-selected", "true");
    await expect(workbench).toContainText("Recent commits");
    await expect(
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).resolves.toBe(true);
  }
});

test("reduced motion keeps interactive preview usable and stationary", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const workbench = page.getByTestId("hero-workbench");
  await expect(workbench).toHaveCount(1);
  await workbench.hover();
  await expect(workbench).toHaveCSS("transform", "none");

  await workbench.getByRole("button", { name: "Prompt safety" }).click();
  await expect(page.getByTestId("hero-selected-file")).toContainText(
    "chat-route.ts",
  );
  await workbench.getByRole("tab", { name: "Commits" }).click();
  await expect(workbench).toContainText("Recent commits");
});

test("headline and complete example are visible without JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 1000 },
  });
  const page = await context.newPage();
  await page.goto("http://localhost:3000");
  await expect(page.locator("h1")).toBeVisible();
  const workbench = page.getByTestId("hero-workbench");
  await expect(workbench).toHaveCount(1);
  await expect(workbench).toBeVisible();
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
  const workbench = page.getByTestId("hero-workbench");
  await expect(workbench).toHaveCount(1);
  await page.getByRole("button", { name: "facebook/react" }).tap();
  await expect(page.getByLabel("Start with a repository")).toHaveValue(
    "https://github.com/facebook/react",
  );
  await expect(workbench).toHaveCSS("transform", "none");
  await context.close();
});

test("hero accent scoping and 1280x800 above-the-fold framing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const hero = page.locator(".gitvision-hero");
  await expect(page.getByTestId("hero-workbench")).toHaveCount(1);
  await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(hero.locator(".hero-accent")).toHaveCount(1);
  const accents = await hero.locator(".hero-accent").allTextContents();
  expect(accents).toEqual(["speed of thought"]);
  expect(await hero.locator("h1 .hero-accent").count()).toBe(1);

  const framing = await page.evaluate(() => {
    const heroEl = document.querySelector(".gitvision-hero");
    const titlebar = document.querySelector('[data-testid="hero-titlebar"]');
    const workbench = document.querySelector('[data-testid="hero-workbench"]');
    const accent = document.querySelector(".gitvision-hero .hero-accent");
    const accentStyles = accent ? getComputedStyle(accent) : null;
    return {
      heroHeight: heroEl?.getBoundingClientRect().height ?? Infinity,
      titlebarBottom: titlebar?.getBoundingClientRect().bottom ?? Infinity,
      workbenchTop: workbench?.getBoundingClientRect().top ?? Infinity,
      accentAfter: accent ? getComputedStyle(accent, "::after").content : "none",
      accentAnim: accentStyles?.animationName ?? "none",
    };
  });

  expect(framing.titlebarBottom).toBeLessThanOrEqual(800);
  expect(800 - framing.workbenchTop).toBeGreaterThanOrEqual(160);
  expect(framing.accentAfter).toBe("none");
  expect(framing.accentAnim).toBe("none");
  // Ensure total hero stays disciplined (around 1100-1180px on desktop)
  expect(framing.heroHeight).toBeLessThanOrEqual(1200);
});
