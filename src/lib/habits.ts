import { conceptTagsForTokens } from "./lexicon";
import { tokens } from "./smart";
import type { Message, Reminder } from "./types";

export type HabitNudge = {
  id: string;
  tag: string;
  dayName: string;
  bucket: "mornings" | "afternoons" | "evenings";
  count: number;
  message: string;
  suggestedDate: Date;
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

function bucketOf(hour: number): { label: "mornings" | "afternoons" | "evenings"; targetHour: number } {
  if (hour < 12) return { label: "mornings", targetHour: 9 };
  if (hour < 17) return { label: "afternoons", targetHour: 14 };
  return { label: "evenings", targetHour: 19 };
}

function nextDayAtHour(dayOfWeek: number, hour: number, now: Date): Date {
  const d = new Date(now);
  const diff = (dayOfWeek - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  d.setHours(hour, 0, 0, 0);
  return d;
}

/**
 * Purely local habit pattern detector: looks for repeated `#tag` or concept notes
 * on the same day-of-week + time-of-day bucket (>= 3 times) without an active weekly reminder.
 */
export function detectHabitNudge(
  messages: Message[],
  reminders: Reminder[],
  now = new Date(),
): HabitNudge | null {
  const cutoff = now.getTime() - 60 * 86400_000;
  const counts = new Map<string, { tag: string; day: number; bucket: "mornings" | "afternoons" | "evenings"; targetHour: number; count: number }>();

  for (const m of messages) {
    if (m.deletedAt) continue;
    const dt = new Date(m.createdAt);
    if (isNaN(dt.getTime()) || dt.getTime() < cutoff) continue;
    const tags = m.tags.length > 0 ? m.tags : conceptTagsForTokens(tokens(m.body)).slice(0, 1);
    if (tags.length === 0) continue;

    const day = dt.getDay();
    const { label, targetHour } = bucketOf(dt.getHours());
    for (const rawTag of tags) {
      const tag = rawTag.toLowerCase();
      const key = `${tag}|${day}|${label}`;
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { tag, day, bucket: label, targetHour, count: 1 });
    }
  }

  let best: { tag: string; day: number; bucket: "mornings" | "afternoons" | "evenings"; targetHour: number; count: number } | null = null;
  for (const entry of counts.values()) {
    if (entry.count < 3) continue;
    const alreadyReminded = reminders.some(
      (r) => !r.done && r.repeat === "weekly" && r.title.toLowerCase().includes(entry.tag),
    );
    if (alreadyReminded) continue;
    if (!best || entry.count > best.count) best = entry;
  }

  if (!best) return null;
  const dayName = DAYS[best.day];
  return {
    id: `${best.tag}-${best.day}-${best.bucket}`,
    tag: best.tag,
    dayName,
    bucket: best.bucket,
    count: best.count,
    message: `You usually add #${best.tag} on ${dayName} ${best.bucket} — want a weekly reminder?`,
    suggestedDate: nextDayAtHour(best.day, best.targetHour, now),
  };
}
