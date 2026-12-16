import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";

const SCREENSHOT_DIR = path.resolve("docs/audit-screenshots");

async function completeOnboarding(page: import("@playwright/test").Page, navigateHome = true) {
  if (navigateHome) await page.goto("/");
  // 4 welcome slides
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Next" }).click();
  }
  await page.getByRole("button", { name: "Let's go" }).click();
  // Profile step
  await page.getByLabel("Nickname").fill("Alex");
  await page.getByRole("button", { name: "Continue" }).click();
  // 3 permission cards (wait for each card heading so AnimatePresence mode="wait" doesn't double-click exiting Skip)
  for (const title of ["Gentle reminders", "Photos & camera", "App lock"]) {
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.getByRole("button", { name: "Skip" }).click();
  }
  // Smart step
  await page.getByRole("button", { name: "Start chatting" }).click();
  // Dismiss coach tour if shown (wait briefly so animation/mount doesn't race)
  const skipTour = page.getByRole("button", { name: "Skip" });
  await skipTour.click({ timeout: 2500 }).catch(() => {});
  if (navigateHome) {
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Alex");
  } else {
    await page.getByRole("navigation", { name: "Main" }).waitFor({ state: "visible" });
  }
}

test.describe("Pip E2E, Security, Network & Accessibility Audit", () => {
  test("zero runtime network requests + full core flows", async ({ page }) => {
    const externalRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (!url.startsWith("http://127.0.0.1:4173") && !url.startsWith("data:") && !url.startsWith("blob:")) {
        externalRequests.push(url);
      }
    });

    await completeOnboarding(page);

    // Capture a message in chat
    const input = page.getByRole("textbox", { name: "Message" });
    await input.fill("Buy oat milk tomorrow 5pm #groceries");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.locator(".bubble", { hasText: "Buy oat milk" })).toBeVisible();

    // Navigate to Boards and check seeded Welcome board
    await page.getByRole("link", { name: "Boards" }).click();
    await expect(page.getByText("Welcome to Pip")).toBeVisible();
    await page.getByText("Welcome to Pip").click();
    await expect(page.getByText("Say hi to Pip")).toBeVisible();

    // Search via Chat header Search link
    await page.getByRole("link", { name: "Chat" }).click();
    await page.getByRole("link", { name: "Search" }).click();
    await page.getByRole("textbox", { name: "Search" }).fill("oat milk");
    await expect(page.getByText(/Buy oat milk/i)).toBeVisible();

    // Theme & Reduced Motion via Me -> Settings
    await page.getByRole("link", { name: "Me" }).click();
    await page.getByRole("link", { name: "Settings" }).first().click();
    await page.getByRole("button", { name: "Mint Notebook" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mint");
    await page.getByRole("switch", { name: "Reduce motion" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduced");

    // Profile & Security: create second profile and verify isolation
    await page.getByText("Profile & Security").click();
    await page.getByLabel("New profile name").fill("Work");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    // Complete onboarding for the new isolated profile
    await completeOnboarding(page, false);
    await page.getByRole("link", { name: "Chat" }).click();
    await page.getByRole("button", { name: "Skip" }).click({ timeout: 2500 }).catch(() => {});
    await expect(page.getByText("Buy oat milk tomorrow 5pm #groceries")).toHaveCount(0);

    // Set up PIN lock, lock now, unlock, then test forgot-passcode reset
    await page.getByRole("link", { name: "Me" }).click();
    await page.getByRole("link", { name: "Settings" }).first().click();
    await page.getByText("Profile & Security").click();
    await page.getByRole("button", { name: /Set up/i }).click();
    await page.getByLabel("Passcode", { exact: true }).fill("2468");
    await page.getByLabel("Confirm passcode").fill("2468");
    await page.getByRole("button", { name: /Enable lock/i }).click();
    await expect(page.getByTestId("recovery-phrase")).toBeVisible();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: /Done/i }).click();

    await page.getByRole("button", { name: /Lock now/i }).click();
    await expect(page.getByRole("heading", { name: "Unlock Pip" })).toBeVisible();
    await page.getByLabel("Enter PIN").fill("2468");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByRole("heading", { name: "Profile & Security" })).toBeVisible();

    // Forgot passcode reset flow
    await page.getByRole("button", { name: /Lock now/i }).click();
    await page.getByRole("button", { name: "Forgot passcode?" }).click();
    await page.getByRole("button", { name: /Erase & reset/i }).click();
    await page.getByLabel("Type ERASE").fill("ERASE");
    await page.getByRole("button", { name: /Erase locked profile/i }).click();
    await expect(page.getByText(/Just type\./i)).toBeVisible();

    expect(externalRequests).toEqual([]);
  });

  test("axe accessibility + responsive screenshots (320, 390, 430 light & dark)", async ({ page }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await completeOnboarding(page);

    const routes = [
      { path: "/", name: "chat" },
      { path: "/boards", name: "boards" },
      { path: "/spaces", name: "spaces" },
      { path: "/me", name: "me" },
      { path: "/settings", name: "settings" },
      { path: "/security", name: "security" },
    ];

    for (const r of routes) {
      await page.goto(r.path);
      await page.getByRole("navigation", { name: "Main" }).waitFor({ state: "visible" });
      await page.getByRole("heading", { level: 1 }).waitFor({ state: "visible" });
      await page.waitForTimeout(400);
      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations, `Axe violations on ${r.path}`).toEqual([]);
    }

    for (const theme of ["sunny", "mint", "blush", "sky", "midnight"] as const) {
      for (const mode of ["light", "dark"] as const) {
        await page.evaluate(
          ([t, m]) => {
            document.documentElement.dataset.theme = t;
            document.documentElement.dataset.mode = m;
          },
          [theme, mode] as const,
        );
        const axe = await new AxeBuilder({ page }).analyze();
        expect(axe.violations, `Axe contrast violations on ${theme}/${mode}`).toEqual([]);
      }
    }

    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      for (const mode of ["light", "dark"] as const) {
        await page.evaluate((m) => {
          document.documentElement.dataset.mode = m;
        }, mode);
        await page.goto("/");
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `chat-${width}-${mode}.png`) });
      }
    }
  });
});
