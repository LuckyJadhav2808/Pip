/**
 * On-device "Smart" helpers. Everything here is deterministic, private and runs in the browser.
 * Embeddings are a hashed bag-of-words + character-trigram vector (256 dims) compared by cosine.
 * The module boundary (embed/similarity) is where a transformer model could be swapped in.
 */
import * as chrono from "chrono-node";
import MiniSearch from "minisearch";
import { conceptTagsForTokens, stem } from "./lexicon";
import type { Card, Message, PlanDay } from "./types";

const DIM = 256;
const STOP = new Set(
  "the a an and or to of in on at for with is are was be it this that i my me we you your from by as but not do so if just".split(" "),
);

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % DIM;
}

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

let customEmbedder: ((text: string) => number[]) | null = null;

export function setCustomEmbedder(fn: ((text: string) => number[]) | null): void {
  customEmbedder = fn;
  cache.clear();
}

export function embed(text: string): number[] {
  if (customEmbedder) return customEmbedder(text);
  const v = new Array<number>(DIM).fill(0);
  const toks = tokens(text);
  for (const t of toks) {
    v[hash("w:" + t)] += 1;
    const padded = `^${t}$`;
    for (let i = 0; i < padded.length - 2; i++) v[hash("t:" + padded.slice(i, i + 3))] += 0.35;
  }
  for (const c of conceptTagsForTokens(toks)) {
    v[hash("c:" + c)] += 1.6;
  }
  const n = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map((x) => x / n);
}

export function cosine(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

const MAX_VEC_CACHE = 2000;
const cache = new Map<string, { text: string; vec: number[] }>();
export function vecFor(id: string, text: string): number[] {
  const hit = cache.get(id);
  if (hit && hit.text === text) {
    // Refresh LRU order
    cache.delete(id);
    cache.set(id, hit);
    return hit.vec;
  }
  const vec = embed(text);
  if (cache.size >= MAX_VEC_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(id, { text, vec });
  return vec;
}

export function clearVectorCache() {
  cache.clear();
}

export type Searchable = { id: string; text: string };

export function smartRank<T extends Searchable>(query: string, items: T[], min = 0.25): { item: T; score: number }[] {
  const q = embed(query);
  return items
    .map((item) => ({ item, score: cosine(q, vecFor(item.id, item.text)) }))
    .filter((r) => r.score >= min)
    .sort((a, b) => b.score - a.score);
}

export function related(id: string, text: string, pool: Searchable[], limit = 3, min = 0.35) {
  const q = vecFor(id, text);
  return pool
    .filter((p) => p.id !== id && p.text.trim())
    .map((item) => ({ item, score: cosine(q, vecFor(item.id, item.text)) }))
    .filter((r) => r.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function messageText(m: Message): string {
  return [m.body, ...m.checklist.map((c) => c.text)].join(" ");
}
export function cardText(c: Card): string {
  return [c.title, c.body, c.tags.join(" "), ...c.checklist.map((x) => x.text)].join(" ");
}

export function detectDate(text: string): { date: Date; label: string } | null {
  if (!text.trim()) return null;
  const results = chrono.parse(text, new Date(), { forwardDate: true });
  const r = results[0];
  if (!r) return null;
  const date = r.start.date();
  if (!r.start.isCertain("hour")) date.setHours(9, 0, 0, 0);
  if (date.getTime() < Date.now()) return null;
  return { date, label: r.text };
}

export function detectNaturalReminder(
  text: string,
  now = new Date(),
): { date: Date; label: string; repeat: "none" | "daily" | "weekly" | "monthly" } | null {
  const clean = text.trim();
  if (!clean) return null;

  const parseClock = (s: string): { h: number; m: number } | null => {
    const m = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(s);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    const ampm = m[3]?.toLowerCase();
    if (ampm === "pm" && h < 12) h += 12;
    if (ampm === "am" && h === 12) h = 0;
    if (h > 23 || min > 59) return null;
    return { h, m: min };
  };

  // Monthly: "every 1st at 10am", "every 15th", "every month"
  const domMatch = /\bevery\s+(\d{1,2})(?:st|nd|rd|th)\b/i.exec(clean);
  if (domMatch || /\b(every\s+month|monthly)\b/i.test(clean)) {
    const dom = domMatch ? Math.min(28, Math.max(1, parseInt(domMatch[1], 10))) : now.getDate();
    const after = clean.slice((domMatch?.index ?? 0) + (domMatch?.[0].length ?? 0));
    const clock = parseClock(after) ?? parseClock(clean) ?? { h: 9, m: 0 };
    const d = new Date(now.getFullYear(), now.getMonth(), dom, clock.h, clock.m, 0, 0);
    if (d.getTime() <= now.getTime()) d.setMonth(d.getMonth() + 1);
    return { date: d, label: domMatch ? `every ${domMatch[1]}th` : "monthly", repeat: "monthly" };
  }

  // Daily / Weekday: "every weekday 4pm", "every day at 8am", "daily"
  if (/\b(every\s+weekday|weekdays)\b/i.test(clean)) {
    const clock = parseClock(clean) ?? { h: 9, m: 0 };
    const d = new Date(now);
    d.setHours(clock.h, clock.m, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    return { date: d, label: "every weekday", repeat: "daily" };
  }
  if (/\b(every\s+day|daily)\b/i.test(clean)) {
    const clock = parseClock(clean) ?? { h: 9, m: 0 };
    const d = new Date(now);
    d.setHours(clock.h, clock.m, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return { date: d, label: "daily", repeat: "daily" };
  }

  // Weekly: "every monday 9am", "every week", "weekly"
  const dowNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const dowMatch = /\bevery\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.exec(clean);
  if (dowMatch || /\b(every\s+week|weekly)\b/i.test(clean)) {
    const clock = parseClock(clean) ?? { h: 9, m: 0 };
    const d = new Date(now);
    d.setHours(clock.h, clock.m, 0, 0);
    if (dowMatch) {
      const target = dowNames.indexOf(dowMatch[1].toLowerCase());
      let diff = (target - d.getDay() + 7) % 7;
      if (diff === 0 && d.getTime() <= now.getTime()) diff = 7;
      d.setDate(d.getDate() + diff);
    } else if (d.getTime() <= now.getTime()) {
      d.setDate(d.getDate() + 7);
    }
    return { date: d, label: dowMatch ? `every ${dowMatch[1]}` : "weekly", repeat: "weekly" };
  }

  const single = detectDate(clean);
  return single ? { ...single, repeat: "none" } : null;
}

export function detectChecklist(text: string): string[] | null {
  const lines = text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*([-*•]|\d+[.)]|\[ \])\s*/, "").trim())
    .filter(Boolean);
  if (lines.length >= 2 && lines.every((l) => l.length < 80)) return lines;
  const commas = text.split(/\s*(?:,|;|\band\b)\s*/i).filter(Boolean);
  if (/^(buy|get|pick up|grab|need|todo|to do|shopping)\b/i.test(text.trim()) && commas.length >= 3 && commas.length < 12) {
    return commas.map((c) => c.replace(/^(buy|get|pick up|grab|need|todo|to do|shopping:?)\s+/i, "").trim()).filter(Boolean);
  }
  return null;
}

/** Suggest a tag: majority tag among nearest tagged neighbours. */
export function suggestTag(text: string, pool: { id: string; text: string; tags: string[] }[]) {
  if (tokens(text).length < 2) return null;
  const q = embed(text);
  const near = pool
    .filter((p) => p.tags.length)
    .map((p) => ({ p, s: cosine(q, vecFor(p.id, p.text)) }))
    .filter((r) => r.s > 0.35)
    .sort((a, b) => b.s - a.s)
    .slice(0, 5);
  const votes = new Map<string, number>();
  for (const r of near) for (const t of r.p.tags) votes.set(t, (votes.get(t) ?? 0) + r.s);
  const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) return null;
  const count = near.filter((r) => r.p.tags.includes(best[0])).length;
  return { tag: best[0], count };
}

export function findDuplicate(text: string, pool: Searchable[]) {
  if (tokens(text).length < 3) return null;
  const q = embed(text);
  let best: { item: Searchable; score: number } | null = null;
  for (const item of pool) {
    const s = cosine(q, vecFor(item.id, item.text));
    if (s > 0.86 && (!best || s > best.score)) best = { item, score: s };
  }
  return best;
}

/** Greedy agglomerative clustering over embeddings. */
export function cluster<T extends Searchable>(items: T[], threshold = 0.38): T[][] {
  const groups: { members: T[]; centroid: number[] }[] = [];
  for (const it of items) {
    const v = vecFor(it.id, it.text);
    let best = -1;
    let bestScore = 0;
    groups.forEach((g, i) => {
      const s = cosine(v, g.centroid);
      if (s > bestScore) {
        bestScore = s;
        best = i;
      }
    });
    if (best >= 0 && bestScore >= threshold) {
      const g = groups[best];
      g.members.push(it);
      const sum = g.centroid.map((x, i) => x * (g.members.length - 1) + v[i]);
      const n = Math.sqrt(sum.reduce((a, b) => a + b * b, 0)) || 1;
      g.centroid = sum.map((x) => x / n);
    } else groups.push({ members: [it], centroid: v });
  }
  return groups.map((g) => g.members);
}

/** Title = most central member, trimmed. */
export function clusterTitle<T extends Searchable>(members: T[]): string {
  const vs = members.map((m) => vecFor(m.id, m.text));
  let best = 0;
  let bestScore = -1;
  vs.forEach((v, i) => {
    const s = vs.reduce((a, o) => a + cosine(v, o), 0);
    if (s > bestScore) {
      bestScore = s;
      best = i;
    }
  });
  return titleOf(members[best].text);
}

export function titleOf(text: string): string {
  const first = text.split("\n").find((l) => l.trim()) ?? "Untitled";
  const clean = first.replace(/#[\p{L}\p{N}_-]+/gu, "").trim() || "Untitled";
  return clean.length > 48 ? clean.slice(0, 46).trimEnd() + "…" : clean;
}

export type ExplainedSuggestion<T> = { item: T; score: number; reason: string };

export function suggestCanvasLinks(
  items: { id: string; text: string; linksTo: string[] }[],
  min = 0.35,
): { fromId: string; toId: string; score: number; reason: string }[] {
  const out: { fromId: string; toId: string; score: number; reason: string }[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (!a.text.trim() || !b.text.trim()) continue;
      if (a.linksTo.includes(b.id) || b.linksTo.includes(a.id)) continue;
      const score = cosine(vecFor(a.id, a.text), vecFor(b.id, b.text));
      if (score >= min) {
        out.push({
          fromId: a.id,
          toId: b.id,
          score,
          reason: `Shared topic (${Math.round(score * 100)}% match)`,
        });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Typo-tolerant ranked full-text search via MiniSearch. */
export function miniSearchRank<T extends Searchable>(query: string, items: T[]): { item: T; score: number }[] {
  const q = query.trim();
  if (!q || items.length === 0) return [];
  const ms = new MiniSearch<T>({
    fields: ["text"],
    storeFields: ["id"],
    searchOptions: { prefix: true, fuzzy: 0.2 },
  });
  ms.addAll(items);
  const byId = new Map(items.map((it) => [it.id, it]));
  return ms
    .search(q)
    .map((r) => {
      const item = byId.get(String(r.id));
      return item ? { item, score: r.score } : null;
    })
    .filter((x): x is { item: T; score: number } => !!x);
}

export type ParsedSearchQuery = {
  textQuery: string;
  tags: string[];
  types: ("photo" | "list" | "card")[];
  dateRange: { start: Date; end: Date; label: string } | null;
};

/** Parse natural-language search queries like "photos last week #ideas". */
export function parseSearchQuery(raw: string, now = new Date()): ParsedSearchQuery {
  let rest = raw;
  const tags: string[] = [];
  rest = rest.replace(/#([a-z0-9_-]+)/gi, (_, t: string) => {
    const clean = t.toLowerCase();
    if (!tags.includes(clean)) tags.push(clean);
    return " ";
  });

  const types: ("photo" | "list" | "card")[] = [];
  rest = rest.replace(/\btype:(photo|photos|image|images|list|lists|checklist|card|cards)\b/gi, (_, k: string) => {
    const low = k.toLowerCase();
    const mapped: "photo" | "list" | "card" =
      low.startsWith("photo") || low.startsWith("image") ? "photo" : low.startsWith("card") ? "card" : "list";
    if (!types.includes(mapped)) types.push(mapped);
    return " ";
  });

  if (/\bphotos?\b/i.test(rest) && !types.includes("photo")) {
    types.push("photo");
    rest = rest.replace(/\bphotos?\b/gi, " ");
  }
  if (/\bchecklists?\b/i.test(rest) && !types.includes("list")) {
    types.push("list");
    rest = rest.replace(/\bchecklists?\b/gi, " ");
  }

  let dateRange: ParsedSearchQuery["dateRange"] = null;
  if (/\blast week\b/i.test(rest)) {
    const end = new Date(now);
    const start = new Date(now.getTime() - 7 * 86400_000);
    dateRange = { start, end, label: "last week" };
    rest = rest.replace(/\blast week\b/gi, " ");
  } else {
    const parsed = chrono.parse(rest, now);
    if (parsed.length > 0) {
      const p = parsed[0];
      const d = p.start.date();
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
      const end = p.end
        ? new Date(p.end.date().getFullYear(), p.end.date().getMonth(), p.end.date().getDate(), 23, 59, 59)
        : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
      dateRange = { start, end, label: p.text };
      rest = rest.replace(p.text, " ");
    }
  }

  return {
    textQuery: rest.replace(/\s+/g, " ").trim(),
    tags,
    types,
    dateRange,
  };
}

export function pickResurfaceMemory(
  messages: Message[],
  cards: Card[],
  now = new Date(),
): { id: string; kind: "message" | "card"; text: string; createdAt: string; ageLabel: string } | null {
  const cutoff = now.getTime() - 7 * 86400_000;
  const ageDays = (iso: string) => Math.max(1, Math.round((now.getTime() - new Date(iso).getTime()) / 86400_000));
  const labelFor = (days: number) => {
    for (const target of [7, 30, 90]) {
      if (Math.abs(days - target) <= 2) return `${target} days ago`;
    }
    return `${days} days ago`;
  };

  const candidates: { id: string; kind: "message" | "card"; text: string; createdAt: string; days: number }[] = [
    ...messages
      .filter((m) => !m.deletedAt && !m.archived && m.body.trim().length > 12 && new Date(m.createdAt).getTime() <= cutoff)
      .map((m) => ({ id: m.id, kind: "message" as const, text: m.body, createdAt: m.createdAt, days: ageDays(m.createdAt) })),
    ...cards
      .filter((c) => !c.deletedAt && !c.archived && c.title.trim() && new Date(c.createdAt).getTime() <= cutoff)
      .map((c) => ({ id: c.id, kind: "card" as const, text: c.title, createdAt: c.createdAt, days: ageDays(c.createdAt) })),
  ];
  if (candidates.length === 0) return null;

  const milestone = candidates.find((c) => [7, 30, 90].some((t) => Math.abs(c.days - t) <= 2));
  const picked = milestone ?? candidates[Math.floor(now.getTime() / 86400_000) % candidates.length];
  return {
    id: picked.id,
    kind: picked.kind,
    text: picked.text,
    createdAt: picked.createdAt,
    ageLabel: labelFor(picked.days),
  };
}

export function weeklyReflection(
  data: { messages: Message[]; cards: Card[] },
  plan: Record<string, PlanDay>,
  now = new Date(),
): { notesCount: number; cardsDone: number; wrappedDays: number; topThemes: string[] } {
  const cutoff = now.getTime() - 7 * 86400_000;
  const recentMsgs = data.messages.filter((m) => !m.deletedAt && new Date(m.createdAt).getTime() >= cutoff);
  const cardsDone = data.cards.filter((c) => c.doneAt && new Date(c.doneAt).getTime() >= cutoff).length;
  const wrappedDays = Object.entries(plan).filter(([k, p]) => p.wrapped && new Date(k).getTime() >= cutoff).length;

  const counts = new Map<string, number>();
  for (const m of recentMsgs) {
    for (const c of conceptTagsForTokens(tokens(messageText(m)))) {
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    for (const t of m.tags) {
      counts.set(`#${t}`, (counts.get(`#${t}`) ?? 0) + 1);
    }
  }
  const topThemes = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k);

  return { notesCount: recentMsgs.length, cardsDone, wrappedDays, topThemes };
}

export function suggestDayPriorities(
  cards: Card[],
  messages: Message[],
  limit = 3,
): { id: string; title: string; cardId?: string; reason: string }[] {
  const out: { id: string; title: string; cardId?: string; reason: string }[] = [];
  const openCards = cards.filter((c) => !c.deletedAt && !c.archived && !c.doneAt);
  const dueSoon = openCards
    .filter((c) => c.dueAt)
    .sort((a, b) => (a.dueAt ?? "").localeCompare(b.dueAt ?? ""));

  for (const c of dueSoon) {
    if (out.length >= limit) break;
    out.push({ id: c.id, title: c.title || "Untitled card", cardId: c.id, reason: "Has a due date" });
  }
  for (const m of messages) {
    if (out.length >= limit) break;
    if (m.pinned && !m.deletedAt && !m.archived) {
      out.push({ id: m.id, title: titleOf(m.body), reason: "Pinned in chat" });
    }
  }
  return out;
}
