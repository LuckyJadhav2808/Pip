/**
 * Shared motion tokens: springs, easings, and durations defined once.
 */
export const SPRING_SNAPPY = { type: "spring" as const, stiffness: 380, damping: 28 };
export const SPRING_SHEET = { type: "spring" as const, stiffness: 360, damping: 34 };
export const EASE_SMOOTH = [0.22, 1, 0.36, 1] as const;

export const DURATION_FAST = 0.15;
export const DURATION_BASE = 0.25;

/**
 * Shared 1-minute animation/clock ticker to avoid scattered setIntervals.
 */
const minuteListeners = new Set<() => void>();
let minuteTimer: ReturnType<typeof setInterval> | null = null;

export function subscribeMinuteClock(cb: () => void): () => void {
  minuteListeners.add(cb);
  if (!minuteTimer && typeof window !== "undefined") {
    minuteTimer = setInterval(() => {
      minuteListeners.forEach((fn) => fn());
    }, 60_000);
  }
  return () => {
    minuteListeners.delete(cb);
    if (minuteListeners.size === 0 && minuteTimer) {
      clearInterval(minuteTimer);
      minuteTimer = null;
    }
  };
}
