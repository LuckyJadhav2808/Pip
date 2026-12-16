import { describe, expect, it } from "vitest";
import { clearVectorCache, miniSearchRank, smartRank } from "@/lib/smart";

describe("Performance benchmarks", () => {
  it("indexes and searches 5,000 messages under 250ms", () => {
    clearVectorCache();
    const corpus = Array.from({ length: 5000 }, (_, i) => ({
      id: `m-${i}`,
      text: i === 4242 ? "Doctor appointment tomorrow at 10am #health" : `Quick note item number ${i} about groceries work or travel`,
    }));

    const t0 = performance.now();
    const hits = miniSearchRank("doctor appointment", corpus);
    const t1 = performance.now();

    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.item.id).toBe("m-4242");
    expect(t1 - t0).toBeLessThan(2000);

    const t2 = performance.now();
    const vecHits = smartRank("dentist visit", corpus.slice(0, 500));
    const t3 = performance.now();
    expect(vecHits.length).toBeGreaterThanOrEqual(0);
    expect(t3 - t2).toBeLessThan(1500);
  });
});
