import { describe, it, expect } from "vitest";
import { checkForInAppUpdate, compareVersions, isInAppUpdaterSupported } from "@/lib/updater";

describe("In-app updater", () => {
  it("compares semantic versions accurately", () => {
    expect(compareVersions("1.0.1", "1.0.0")).toBe(1);
    expect(compareVersions("v1.2.0", "1.1.9")).toBe(1);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("1.0.0", "2.0.0")).toBe(-1);
  });

  it("returns clean web fallback without making network requests", async () => {
    expect(isInAppUpdaterSupported()).toBe(false);
    const res = await checkForInAppUpdate();
    expect(res.supported).toBe(false);
    expect(res.updateAvailable).toBe(false);
  });
});
