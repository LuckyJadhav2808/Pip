import { describe, expect, it } from "vitest";
import { classifySaveBox } from "@/lib/collections";
import { detectHabitNudge } from "@/lib/habits";
import { extractEntitiesAndTags, summarizeToday } from "@/lib/nlp";
import { pickResurfaceMemory } from "@/lib/smart";
import { forgivingStreak, yearlyHeatmap } from "@/lib/stats";
import type { Message, Reminder } from "@/lib/types";

function makeMsg(body: string, createdAt: string, tags: string[] = []): Message {
  return {
    id: `m-${Math.random()}`,
    kind: "text",
    body,
    color: "none",
    pinned: false,
    tags,
    checklist: [],
    images: [],
    cardId: null,
    replyTo: null,
    archived: false,
    deletedAt: null,
    createdAt,
    updatedAt: createdAt,
  };
}

describe("Save Boxes, Habit Nudges, and Offline NLP", () => {
  it("classifies notes and links into Save Boxes", () => {
    expect(classifySaveBox("https://instagram.com/reel/123")?.boardName).toBe("Reels & Inspiration");
    expect(classifySaveBox("Buy oat milk and apples")?.boardName).toBe("To Buy");
    expect(classifySaveBox("Dentist appointment next week")?.boardName).toBe("Health");
    expect(classifySaveBox("Idea: build a tiny garden timer")?.boardName).toBe("Ideas");
  });

  it("detects repeated day-of-week + time-of-day habits and respects existing weekly reminders", () => {
    const now = new Date("2026-12-16T10:00:00");
    // Three Saturday morning messages
    const msgs = [
      makeMsg("Buy groceries #groceries", "2026-11-28T09:30:00", ["groceries"]),
      makeMsg("Milk & bread #groceries", "2026-12-05T10:15:00", ["groceries"]),
      makeMsg("Weekend veggies #groceries", "2026-12-12T08:45:00", ["groceries"]),
    ];
    const nudge = detectHabitNudge(msgs, [], now);
    expect(nudge).not.toBeNull();
    expect(nudge?.tag).toBe("groceries");
    expect(nudge?.dayName).toBe("Saturday");
    expect(nudge?.bucket).toBe("mornings");

    const existingWeekly: Reminder[] = [
      {
        id: "r1",
        title: "Weekly #groceries",
        remindAt: now.toISOString(),
        repeat: "weekly",
        done: false,
        refType: null,
        refId: null,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ];
    expect(detectHabitNudge(msgs, existingWeekly, now)).toBeNull();
  });

  it("extracts entities/topics with compromise and summarizes today", async () => {
    const ext = await extractEntitiesAndTags("Meet Sarah in Austin about dentist appointment");
    expect(ext.suggestedTags.length).toBeGreaterThan(0);
    expect(ext.topics).toContain("health");

    const todayIso = new Date().toISOString();
    const recap = summarizeToday({
      messages: [makeMsg("Test note #work", todayIso, ["work"])],
      cards: [],
      reminders: [],
    });
    expect(recap).toContain("1 note captured");
    expect(recap).toContain("#work");
  }, 15000);

  it("computes forgiving streaks with freezes, 26-week heatmap, and 7/30/90d rediscover", () => {
    const now = new Date("2026-12-16T12:00:00");
    // 7 active days + 1 missed day bridged by earned freeze + 1 more active day
    const days = new Set([
      "2026-12-16",
      "2026-12-15",
      "2026-12-14",
      "2026-12-13",
      "2026-12-12",
      "2026-12-11",
      "2026-12-10",
      // 2026-12-09 missed (bridged by 1 freeze!)
      "2026-12-08",
    ]);
    const fs = forgivingStreak(days, now);
    expect(fs.freezesEarned).toBe(1);
    expect(fs.current).toBeGreaterThanOrEqual(8);

    const grid = yearlyHeatmap(days, now, 26);
    expect(grid).toHaveLength(26);
    expect(grid[0]).toHaveLength(7);

    const old30 = makeMsg("Saved a great recipe 30 days ago", "2026-11-16T10:00:00");
    const mem = pickResurfaceMemory([old30], [], now);
    expect(mem?.ageLabel).toBe("30 days ago");
  });
});
