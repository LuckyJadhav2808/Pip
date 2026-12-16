export type QualityTier = "high" | "balanced" | "lite";
export type QualitySetting = "auto" | QualityTier;

/**
 * Samples frame times for ~1.5s on startup and steps down quality if FPS < 50.
 */
export function measureStartupQuality(onResolved: (tier: QualityTier, fps: number) => void): () => void {
  if (typeof window === "undefined" || typeof requestAnimationFrame === "undefined") {
    onResolved("balanced", 60);
    return () => {};
  }

  let cancelled = false;
  let frames = 0;
  let start = 0;
  let rafId = 0;

  const step = (ts: number) => {
    if (cancelled) return;
    if (!start) start = ts;
    frames += 1;
    const elapsed = ts - start;
    if (elapsed >= 1400) {
      const fps = Math.round((frames * 1000) / Math.max(1, elapsed));
      const tier: QualityTier = fps >= 54 ? "high" : fps >= 44 ? "balanced" : "lite";
      onResolved(tier, fps);
      return;
    }
    rafId = requestAnimationFrame(step);
  };

  rafId = requestAnimationFrame(step);
  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}

export function confettiCountForTier(tier: QualityTier): number {
  return tier === "lite" ? 30 : tier === "balanced" ? 60 : 90;
}
