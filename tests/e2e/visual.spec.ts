import { test, expect } from "@playwright/test";

test.describe("Visual Contract, Adaptive Quality & Motion", () => {
  test("responsive layout (zero horizontal overflow) + quality tiers + FPS check", async ({ page }) => {
    await page.goto("/");
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Let's go" }).click();
    await page.getByLabel("Nickname").fill("PipTester");
    await page.getByRole("button", { name: "Continue" }).click();
    for (const title of ["Gentle reminders", "Photos & camera", "Voice notes", "App lock"]) {
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await page.getByRole("button", { name: "Skip" }).click();
    }
    await page.getByRole("button", { name: "Start chatting" }).click();
    await page.getByRole("button", { name: "Skip" }).click({ timeout: 2500 }).catch(() => {});

    // Check zero horizontal overflow at 320, 390, 430 px
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow, `Horizontal overflow at ${width}px`).toBe(false);
    }

    // Switch quality tiers in Settings and measure RAF frame rate
    await page.getByRole("link", { name: "Me" }).click();
    await page.getByRole("link", { name: "Settings" }).first().click();

    for (const tier of ["High", "Balanced", "Lite"] as const) {
      await page.getByRole("tab", { name: tier }).click();
      await expect(page.locator("html")).toHaveAttribute("data-quality", tier.toLowerCase());
      const fps = await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            let frames = 0;
            const start = performance.now();
            const tick = () => {
              frames++;
              if (performance.now() - start >= 300) {
                resolve(Math.round((frames * 1000) / (performance.now() - start)));
              } else {
                requestAnimationFrame(tick);
              }
            };
            requestAnimationFrame(tick);
          }),
      );
      expect(fps).toBeGreaterThan(15);
    }
  });
});
