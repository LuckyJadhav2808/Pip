import { addDays, format, startOfDay, subDays } from "date-fns";
import type { Card, FocusSession, Message, PlanDay } from "./types";
import { dayKey } from "./utils";

type Data = { messages: Message[]; cards: Card[]; focus: FocusSession[] };

export function activityDays(d: Data, plan: Record<string, PlanDay>): Set<string> {
  const s = new Set<string>();
  d.messages.forEach((m) => !m.deletedAt && s.add(dayKey(m.createdAt)));
  d.cards.forEach((c) => c.doneAt && s.add(dayKey(c.doneAt)));
  d.focus.forEach((f) => f.completed && s.add(dayKey(f.startedAt)));
  Object.values(plan).forEach((p) => p.wrapped && s.add(p.day));
  return s;
}

export function streak(days: Set<string>): number {
  let n = 0;
  let d = new Date();
  if (!days.has(dayKey(d))) d = subDays(d, 1);
  while (days.has(dayKey(d))) {
    n++;
    d = subDays(d, 1);
  }
  return n;
}

export function weekCounts(d: Data, plan: Record<string, PlanDay>) {
  const today = startOfDay(new Date());
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6);
    const k = dayKey(day);
    const count =
      d.cards.filter((c) => c.doneAt && dayKey(c.doneAt) === k).length +
      (plan[k]?.priorities.filter((p) => p.done && !p.cardId).length ?? 0) +
      d.focus.filter((f) => f.completed && dayKey(f.startedAt) === k).length;
    return { key: k, label: format(day, "EEEEE"), count, today: i === 6 };
  });
}

import { confettiCountForTier, type QualityTier } from "./quality";
import { playSound } from "./sound";

export async function fireConfetti() {
  if (typeof document !== "undefined" && document.documentElement.dataset.motion === "reduced") return;
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  playSound("celebrate");
  const tier = (typeof document !== "undefined" ? (document.documentElement.dataset.quality as QualityTier | undefined) : undefined) ?? "high";
  const { default: confetti } = await import("canvas-confetti");
  confetti({ particleCount: confettiCountForTier(tier), spread: 75, origin: { y: 0.7 }, colors: ["#FFE59A", "#FFB5C1", "#B7E1D1", "#A9D3FF", "#D9C8FF", "#D7F55A"] });
}
