import { describe, expect, it } from "vitest";
import { parseLocalDateTimeInput } from "@/components/ReminderSheet";
import { detectDate, detectNaturalReminder } from "@/lib/smart";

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

  it("detects natural recurring reminders (every 1st at 10am, every weekday 4pm)", () => {
    const now = new Date("2026-12-16T12:00:00");
    const rent = detectNaturalReminder("pay rent every 1st at 10am", now);
    expect(rent?.repeat).toBe("monthly");
    expect(rent?.date.getDate()).toBe(1);
    expect(rent?.date.getHours()).toBe(10);

    const stretch = detectNaturalReminder("stretch every weekday 4pm", now);
    expect(stretch?.repeat).toBe("daily");
    expect(stretch?.date.getHours()).toBe(16);
    expect(stretch?.date.getDay()).not.toBe(0);
    expect(stretch?.date.getDay()).not.toBe(6);
  });

  it("ignores past dates when detecting one-off reminder dates", () => {
    expect(detectDate("meeting yesterday at 5pm")).toBeNull();
    expect(detectDate("event on Jan 1 2020")).toBeNull();
  });
});
