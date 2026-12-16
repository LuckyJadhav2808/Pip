import { describe, expect, it } from "vitest";
import {
  clearVectorCache,
  cosine,
  embed,
  miniSearchRank,
  parseSearchQuery,
  pickResurfaceMemory,
  smartRank,
  weeklyReflection,
} from "@/lib/smart";
import { BUILTIN_MODEL_VERSION, checkAiCapabilities, fastTextHash, reindexVectors } from "@/ai/smartPack";

describe("Lightweight AI & Search", () => {
  it("concept lexicon connects related terms (doctor appointment vs dentist visit)", () => {
    clearVectorCache();
    const doc = embed("doctor appointment tomorrow");
    const dentist = embed("dentist visit on friday");
    const grocery = embed("buy oat milk at supermarket");

    expect(cosine(doc, dentist)).toBeGreaterThan(cosine(doc, grocery));
    expect(cosine(doc, dentist)).toBeGreaterThan(0.25);

    const ranked = smartRank("dentist visit", [
      { id: "1", text: "Schedule doctor appointment" },
      { id: "2", text: "Buy oat milk and bananas" },
    ]);
    expect(ranked[0]?.item.id).toBe("1");
  });

  it("miniSearchRank is typo-tolerant", () => {
    const items = [
      { id: "a", text: "Doctor appointment at 4pm" },
      { id: "b", text: "Buy groceries and oat milk" },
    ];
    const res = miniSearchRank("apointment", items);
    expect(res[0]?.item.id).toBe("a");
  });

  it("parseSearchQuery extracts tags, types, and chrono date ranges", () => {
    const now = new Date("2026-12-16T10:00:00.000Z");
    const parsed = parseSearchQuery("photos last week #ideas", now);
    expect(parsed.types).toContain("photo");
    expect(parsed.tags).toEqual(["ideas"]);
    expect(parsed.dateRange?.label).toBe("last week");
    expect(parsed.textQuery).toBe("");
  });

  it("pickResurfaceMemory & weeklyReflection work offline on local data", () => {
    const oldDate = "2026-12-01T10:00:00.000Z";
    const now = new Date("2026-12-16T10:00:00.000Z");
    const msgs = [
      {
        id: "m1",
        kind: "text" as const,
        body: "Old memory about coffee with friends",
        color: "butter" as const,
        tags: ["friends"],
        checklist: [],
        images: [],
        pinned: false,
        cardId: null,
        replyTo: null,
        archived: false,
        deletedAt: null,
        createdAt: oldDate,
        updatedAt: oldDate,
      },
      {
        id: "m2",
        kind: "text" as const,
        body: "Dentist appointment #health",
        color: "mint" as const,
        tags: ["health"],
        checklist: [],
        images: [],
        pinned: false,
        cardId: null,
        replyTo: null,
        archived: false,
        deletedAt: null,
        createdAt: "2026-12-15T10:00:00.000Z",
        updatedAt: "2026-12-15T10:00:00.000Z",
      },
    ];
    const mem = pickResurfaceMemory(msgs, [], now);
    expect(mem?.id).toBe("m1");

    const ref = weeklyReflection({ messages: msgs, cards: [] }, {}, now);
    expect(ref.notesCount).toBe(1);
    expect(ref.topThemes).toContain("health");
  });

  it("smartPack reindexVectors caches unchanged hashes and updates stale ones", async () => {
    const caps = checkAiCapabilities();
    expect(typeof caps.supported).toBe("boolean");
    const items = [{ id: "1", text: "Buy oat milk" }, { id: "2", text: "Dentist visit" }];
    const first = await reindexVectors(items, {}, BUILTIN_MODEL_VERSION, embed);
    expect(Object.keys(first)).toEqual(["1", "2"]);
    expect(first["1"].textHash).toBe(fastTextHash("Buy oat milk"));

    const second = await reindexVectors(items, first, BUILTIN_MODEL_VERSION, () => {
      throw new Error("should not re-embed unchanged text");
    });
    expect(second["1"].vector).toEqual(first["1"].vector);

    const OrigWorker = globalThis.Worker;
    class MockWorker {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      postMessage(data: { items: { id: string; text: string }[] }) {
        setTimeout(() => {
          this.onmessage?.({
            data: {
              type: "reindexed",
              records: data.items.map((it) => ({
                id: it.id,
                modelVersion: BUILTIN_MODEL_VERSION,
                textHash: fastTextHash(it.text),
                vector: [1, 0],
              })),
            },
          } as MessageEvent);
        }, 0);
      }
      terminate() {}
    }
    globalThis.Worker = MockWorker as unknown as typeof Worker;
    try {
      const big = Array.from({ length: 505 }, (_, i) => ({ id: `b${i}`, text: `item ${i}` }));
      const res = await reindexVectors(big, {}, BUILTIN_MODEL_VERSION, embed);
      expect(Object.keys(res)).toHaveLength(505);
    } finally {
      globalThis.Worker = OrigWorker;
    }
  });
});
