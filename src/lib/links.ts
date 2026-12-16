import type { ColorKey } from "./types";

export type LinkKind = "reel" | "video" | "post" | "link";

export type ClassifiedLink = {
  url: string;
  domain: string;
  platform: "instagram" | "youtube" | "x" | "reddit" | "tiktok" | "github" | "web";
  label: string;
  badgeColor: ColorKey;
  kind: LinkKind;
  autoTags: string[];
  openLabel: string;
  suggestedBoard: string;
};

export type LinkPreview = {
  url: string;
  title: string;
  author?: string;
  thumbnailUrl?: string;
  provider?: string;
};

const URL_RE = /https?:\/\/[^\s)<>]+/gi;

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_RE) ?? [];
  const cleaned = matches.map((u) => u.replace(/[.,!?;:'"]+$/, ""));
  return [...new Set(cleaned)];
}

export function classifyUrl(rawUrl: string): ClassifiedLink {
  let host = "";
  let pathname = "";
  try {
    const parsed = new URL(rawUrl);
    host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    pathname = parsed.pathname.toLowerCase();
  } catch {
    host = "link";
  }

  if (host === "instagram.com" || host === "instagr.am" || host.endsWith(".instagram.com")) {
    const isReel = pathname.startsWith("/reel") || pathname.startsWith("/reels");
    return {
      url: rawUrl,
      domain: host,
      platform: "instagram",
      label: isReel ? "Instagram Reel" : "Instagram Post",
      badgeColor: "blush",
      kind: isReel ? "reel" : "post",
      autoTags: isReel ? ["reels", "watch-later"] : ["instagram", "inspiration"],
      openLabel: "Open in Instagram",
      suggestedBoard: "Reels & Inspiration",
    };
  }

  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") {
    const isShort = pathname.startsWith("/shorts");
    return {
      url: rawUrl,
      domain: host,
      platform: "youtube",
      label: isShort ? "YouTube Short" : "YouTube Video",
      badgeColor: "peach",
      kind: isShort ? "reel" : "video",
      autoTags: isShort ? ["shorts", "watch-later"] : ["video", "watch-later"],
      openLabel: "Open in YouTube",
      suggestedBoard: "Watch Later",
    };
  }

  if (host === "x.com" || host === "twitter.com" || host === "mobile.twitter.com") {
    return {
      url: rawUrl,
      domain: host,
      platform: "x",
      label: "X Post",
      badgeColor: "sky",
      kind: "post",
      autoTags: ["posts", "reading"],
      openLabel: "Open in X",
      suggestedBoard: "Reading & Posts",
    };
  }

  if (host === "reddit.com" || host === "old.reddit.com" || host === "redd.it") {
    return {
      url: rawUrl,
      domain: host,
      platform: "reddit",
      label: "Reddit Post",
      badgeColor: "butter",
      kind: "post",
      autoTags: ["reddit", "reading"],
      openLabel: "Open in Reddit",
      suggestedBoard: "Reading & Posts",
    };
  }

  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    return {
      url: rawUrl,
      domain: host,
      platform: "tiktok",
      label: "TikTok Video",
      badgeColor: "lilac",
      kind: "reel",
      autoTags: ["tiktok", "watch-later"],
      openLabel: "Open in TikTok",
      suggestedBoard: "Watch Later",
    };
  }

  if (host === "github.com") {
    return {
      url: rawUrl,
      domain: host,
      platform: "github",
      label: "GitHub",
      badgeColor: "mint",
      kind: "link",
      autoTags: ["dev", "links"],
      openLabel: "Open on GitHub",
      suggestedBoard: "Links & Dev",
    };
  }

  return {
    url: rawUrl,
    domain: host || "link",
    platform: "web",
    label: host || "Web link",
    badgeColor: "sky",
    kind: "link",
    autoTags: ["links"],
    openLabel: "Open link",
    suggestedBoard: "Saved Links",
  };
}

export function autoTagsForText(text: string): string[] {
  const urls = extractUrls(text);
  const out = new Set<string>();
  for (const u of urls) {
    for (const t of classifyUrl(u).autoTags) out.add(t);
  }
  return [...out];
}

const previewCache = new Map<string, LinkPreview | null>();
const MAX_PREVIEW_CACHE = 100;

/**
 * Opt-in link preview fetcher. Does zero network requests unless `enabled` is true.
 * Uses public oEmbed via noembed.com for YouTube, Reddit, etc.
 */
export async function fetchOptInLinkPreview(url: string, enabled: boolean): Promise<LinkPreview | null> {
  if (!enabled || typeof fetch === "undefined") return null;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  if (previewCache.has(url)) return previewCache.get(url) ?? null;

  const classified = classifyUrl(url);
  // Walled-garden platforms (Instagram) redirect scrapers to login pages; skip network fetch
  if (classified.platform === "instagram") {
    previewCache.set(url, null);
    return null;
  }

  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
  try {
    const endpoint = `https://noembed.com/embed?url=${encodeURIComponent(url)}`;
    const res = await fetch(endpoint, { signal: ctrl?.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
      provider_name?: string;
      error?: string;
    };
    if (json.error || !json.title) {
      previewCache.set(url, null);
      return null;
    }
    const preview: LinkPreview = {
      url,
      title: json.title,
      author: json.author_name,
      thumbnailUrl: json.thumbnail_url,
      provider: json.provider_name ?? classified.label,
    };
    if (previewCache.size >= MAX_PREVIEW_CACHE) {
      const oldest = previewCache.keys().next().value;
      if (oldest !== undefined) previewCache.delete(oldest);
    }
    previewCache.set(url, preview);
    return preview;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
