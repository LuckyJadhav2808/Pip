import { describe, expect, it, vi } from "vitest";
import { autoTagsForText, classifyUrl, extractUrls, fetchOptInLinkPreview } from "@/lib/links";

describe("Smart Link Classifier & Opt-In Preview", () => {
  it("classifies Instagram Reels, YouTube Shorts, X, Reddit, and web URLs offline", () => {
    const ig = classifyUrl("https://www.instagram.com/reel/ABC123/?igsh=xyz");
    expect(ig.platform).toBe("instagram");
    expect(ig.label).toBe("Instagram Reel");
    expect(ig.autoTags).toEqual(["reels", "watch-later"]);
    expect(ig.suggestedBoard).toBe("Reels & Inspiration");

    const yt = classifyUrl("https://youtube.com/shorts/xyz999");
    expect(yt.platform).toBe("youtube");
    expect(yt.label).toBe("YouTube Short");
    expect(yt.autoTags).toEqual(["shorts", "watch-later"]);

    const x = classifyUrl("https://x.com/user/status/12345");
    expect(x.platform).toBe("x");
    expect(x.label).toBe("X Post");

    const reddit = classifyUrl("https://www.reddit.com/r/productivity/comments/abc");
    expect(reddit.platform).toBe("reddit");
    expect(reddit.label).toBe("Reddit Post");
  });

  it("extracts URLs cleanly and computes auto-tags", () => {
    const text = "Check out this reel https://instagram.com/reel/XYZ! and https://youtu.be/abc.";
    expect(extractUrls(text)).toEqual([
      "https://instagram.com/reel/XYZ",
      "https://youtu.be/abc",
    ]);
    const tags = autoTagsForText(text);
    expect(tags).toContain("reels");
    expect(tags).toContain("watch-later");
    expect(tags).toContain("video");
  });

  it("makes zero network calls when linkPreviews is disabled", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await fetchOptInLinkPreview("https://www.youtube.com/watch?v=dQw4w9WgXcQ", false);
    expect(res).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
