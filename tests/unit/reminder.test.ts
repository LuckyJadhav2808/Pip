import { describe, expect, it } from "vitest";
import { parseLocalDateTimeInput } from "@/components/ReminderSheet";

describe("ReminderSheet local datetime parsing", () => {
  it("parses YYYY-MM-DDTHH:mm as local time rather than UTC", () => {
    const parsed = parseLocalDateTimeInput("2026-12-16T19:30");
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(11);
    expect(parsed.getDate()).toBe(16);
    expect(parsed.getHours()).toBe(19);
    expect(parsed.getMinutes()).toBe(30);
    expect(parsed.getSeconds()).toBe(0);
  });

  it("handles invalid input gracefully", () => {
    const bad = parseLocalDateTimeInput("not-a-date");
    expect(Number.isNaN(bad.getTime())).toBe(true);
  });
});
