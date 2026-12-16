import { describe, it, expect, afterEach } from "vitest";
import {
  clearVectorCache,
  cluster,
  clusterTitle,
  detectChecklist,
  detectDate,
  findDuplicate,
  related,
  setCustomEmbedder,
  smartRank,
  suggestCanvasLinks,
  suggestDayPriorities,
  suggestTag,
  titleOf,
} from "@/lib/smart";
import { checkAiCapabilities, reindexVectors } from "@/ai/smartPack";

describe("On-device AI features (stub model + deterministic)", () => {
  afterEach(() => {
    setCustomEmbedder(null);
    clearVectorCache();
  });

  it("supports all 10 smart features with a stub embedder", () => {
    // Deterministic 3-dim stub embedder
    setCustomEmbedder((text) => {
      const t = text.toLowerCase();
      if (t.includes("milk") || t.includes("grocer")) return [1, 0, 0];
      if (t.includes("flight") || t.includes("trip")) return [0, 1, 0];
      return [0, 0, 1];
    });

    // 1. Date chips
    expect(detectDate("call mum tomorrow at 5pm")?.label).toBeTruthy();
    // 2. Smart search
    const ranked = smartRank("groceries", [
      { id: "1", text: "buy oat milk" },
      { id: "2", text: "book flight" },
    ]);
    expect(ranked[0].item.id).toBe("1");
    // 3. Tag suggestion
    const tag = suggestTag("buy almond milk", [{ id: "1", text: "buy oat milk", tags: ["shopping"] }]);
    expect(tag?.tag).toBe("shopping");
    expect(tag?.count).toBe(1);
    // 4. Checklist detection
    expect(detectChecklist("- eggs\n- bread\n- butter")?.length).toBe(3);
    // 5. Duplicate warning
    expect(findDuplicate("buy oat milk today", [{ id: "1", text: "buy oat milk" }])?.item.id).toBe("1");
    // 6. Related notes
    expect(related("1", "buy oat milk", [{ id: "2", text: "groceries list" }])[0].item.id).toBe("2");
    // 7. Canvas link suggestions
    const links = suggestCanvasLinks([
      { id: "a", text: "buy milk", linksTo: [] },
      { id: "b", text: "groceries", linksTo: [] },
    ]);
    expect(links[0].reason).toContain("% match");
    // 8. Tidy up clustering
    const groups = cluster([
      { id: "1", text: "buy milk" },
      { id: "2", text: "groceries" },
      { id: "3", text: "book flight" },
    ]);
    expect(groups.length).toBe(2);
    expect(clusterTitle(groups[0])).toBeTruthy();
    // 9. Title extraction
    expect(titleOf("First line #tag\nSecond line")).toBe("First line");
    // 10. Day priorities
    const prios = suggestDayPriorities(
      [{ id: "c1", boardId: null, columnId: null, title: "Pay rent", body: "", color: "butter", tags: [], checklist: [], images: [], dueAt: new Date().toISOString(), doneAt: null, position: 1, messageId: null, archived: false, deletedAt: null, createdAt: "", updatedAt: "" }],
      [],
    );
    expect(prios[0].reason).toBe("Has a due date");
  });

  it("re-indexes vectors when modelVersion changes and supports cancel", async () => {
    const caps = checkAiCapabilities();
    expect(typeof caps.supported).toBe("boolean");

    const v1 = await reindexVectors(
      [{ id: "n1", text: "hello world" }],
      {},
      "model-v1",
      () => [1, 0],
    );
    expect(v1.n1.modelVersion).toBe("model-v1");

    const v2 = await reindexVectors(
      [{ id: "n1", text: "hello world" }],
      v1,
      "model-v2",
      () => [0, 1],
    );
    expect(v2.n1.modelVersion).toBe("model-v2");
    expect(v2.n1.vector).toEqual([0, 1]);

    const ac = new AbortController();
    ac.abort();
    await expect(
      reindexVectors([{ id: "n1", text: "hello" }], {}, "model-v2", () => [0, 1], undefined, ac.signal),
    ).rejects.toThrow("aborted");
  });
});
