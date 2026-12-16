import { conceptTagsForTokens } from "./lexicon";
import { tokens } from "./smart";
import type { Card, Message, Reminder } from "./types";
import { dayKey } from "./utils";

export type NlpExtraction = {
  people: string[];
  places: string[];
  topics: string[];
  suggestedTags: string[];
};

/**
 * Dynamically imports `compromise` (~70 KB gzip) on demand so the initial JS bundle
 * stays under budget while providing offline entity & topic extraction.
 */
export async function extractEntitiesAndTags(text: string): Promise<NlpExtraction> {
  const clean = text.trim();
  if (!clean) return { people: [], places: [], topics: [], suggestedTags: [] };

  const concepts = conceptTagsForTokens(tokens(clean));
  try {
    const mod = await import("compromise");
    const nlp = mod.default;
    const doc = nlp(clean);
    const people = [...new Set((doc.people().out("array") as string[]).map((s) => s.trim()).filter(Boolean))].slice(0, 4);
    const places = [...new Set((doc.places().out("array") as string[]).map((s) => s.trim()).filter(Boolean))].slice(0, 4);
    const nouns = (doc.nouns().out("array") as string[])
      .map((s) => s.toLowerCase().replace(/[^a-z0-9_-]/g, ""))
      .filter((s) => s.length >= 3 && s.length <= 18);
    const topics = [...new Set([...concepts, ...nouns])].slice(0, 5);
    const suggestedTags = [...new Set([...concepts, ...topics.slice(0, 2)])].slice(0, 4);
    return { people, places, topics, suggestedTags };
  } catch {
    return {
      people: [],
      places: [],
      topics: concepts,
      suggestedTags: concepts.slice(0, 3),
    };
  }
}

export function summarizeToday(
  data: { messages: Message[]; cards: Card[]; reminders: Reminder[] },
  now = new Date(),
): string {
  const today = dayKey(now);
  const todayMsgs = data.messages.filter((m) => !m.deletedAt && dayKey(m.createdAt) === today);
  const doneCards = data.cards.filter((c) => !c.deletedAt && c.doneAt && dayKey(c.doneAt) === today);
  const openReminders = data.reminders.filter((r) => !r.done);
  const topTags = [
    ...todayMsgs.reduce((acc, m) => {
      for (const t of m.tags) acc.set(t, (acc.get(t) ?? 0) + 1);
      return acc;
    }, new Map<string, number>()),
  ]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([t]) => `#${t}`);

  const lines = [
    `Today's Pip recap (${today}):`,
    `• ${todayMsgs.length} note${todayMsgs.length === 1 ? "" : "s"} captured`,
    `• ${doneCards.length} card${doneCards.length === 1 ? "" : "s"} completed`,
    `• ${openReminders.length} active reminder${openReminders.length === 1 ? "" : "s"}`,
  ];
  if (topTags.length > 0) {
    lines.push(`• Top themes: ${topTags.join(" ")}`);
  }
  return lines.join("\n");
}
