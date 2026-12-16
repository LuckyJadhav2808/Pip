import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { Reminder } from "./types";

function hashIdToInt(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 2_000_000_000;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === "granted") return true;
      const req = await LocalNotifications.requestPermissions();
      return req.display === "granted";
    } catch {
      return false;
    }
  }
  if (typeof Notification !== "undefined") {
    if (Notification.permission === "granted") return true;
    if (Notification.permission === "default") {
      return (await Notification.requestPermission()) === "granted";
    }
  }
  return false;
}

export async function scheduleNativeReminder(r: Reminder): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const nid = hashIdToInt(r.id);
  try {
    await LocalNotifications.cancel({ notifications: [{ id: nid }] });
    if (r.done) return;
    const at = new Date(r.remindAt);
    if (isNaN(at.getTime()) || at.getTime() <= Date.now()) return;

    const granted = await ensureNotificationPermission();
    if (!granted) return;

    const everyMap: Record<Reminder["repeat"], "day" | "week" | "month" | undefined> = {
      none: undefined,
      daily: "day",
      weekly: "week",
      monthly: "month",
    };
    const every = everyMap[r.repeat];

    await LocalNotifications.schedule({
      notifications: [
        {
          id: nid,
          title: "Pip reminder",
          body: r.title,
          schedule: every ? { at, allowWhileIdle: true, every } : { at, allowWhileIdle: true },
          extra: { reminderId: r.id },
          actionTypeId: "PIP_REMINDER",
        },
      ],
    });
  } catch {
    // ignore if notification permission not granted
  }
}

export async function cancelNativeReminder(id: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: hashIdToInt(id) }] });
  } catch {
    // ignore
  }
}

export async function reconcileNativeReminders(reminders: Reminder[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: "PIP_REMINDER",
          actions: [
            { id: "done", title: "Done" },
            { id: "snooze_10m", title: "10m" },
            { id: "snooze_tonight", title: "Tonight 7pm" },
            { id: "snooze_tomorrow", title: "Tomorrow 9am" },
          ],
        },
      ],
    }).catch(() => {});

    for (const r of reminders) {
      if (r.done) await cancelNativeReminder(r.id);
      else await scheduleNativeReminder(r);
    }
  } catch {
    // ignore
  }
}

const QUICK_CAPTURE_ID = 900_001;
const MORNING_RITUAL_ID = 900_002;
const EVENING_RITUAL_ID = 900_003;

export async function syncQuickCaptureNotification(enabled: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: QUICK_CAPTURE_ID }] });
    if (!enabled) return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: QUICK_CAPTURE_ID,
          title: "Quick capture to Pip",
          body: "Tap to jot a thought right away",
          ongoing: true,
          autoCancel: false,
          extra: { quickCapture: true },
        },
      ],
    });
  } catch {
    // ignore if notification permission not granted
  }
}

function nextTimeForHHMM(hhmm: string, now = new Date()): Date {
  const [h, m] = hhmm.split(":").map((x) => parseInt(x, 10) || 0);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d;
}

export async function syncRitualNotifications(
  enabled: boolean,
  planNudge: string,
  wrapNudge: string,
  todayNotesCount: number,
  openPrioritiesCount: number,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: MORNING_RITUAL_ID }, { id: EVENING_RITUAL_ID }],
    });
    if (!enabled) return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: MORNING_RITUAL_ID,
          title: "Morning Pip Ritual",
          body:
            openPrioritiesCount > 0
              ? `${openPrioritiesCount} priorities waiting — tap to pick today's Top 3.`
              : "Tap to pick today's Top 3 priorities.",
          schedule: { at: nextTimeForHHMM(planNudge), allowWhileIdle: true, every: "day" },
          extra: { route: "/plan" },
        },
        {
          id: EVENING_RITUAL_ID,
          title: "Evening Pip Wrap-up",
          body: `You saved ${todayNotesCount} note${todayNotesCount === 1 ? "" : "s"} today. Ready to wrap up?`,
          schedule: { at: nextTimeForHHMM(wrapNudge), allowWhileIdle: true, every: "day" },
          extra: { route: "/plan" },
        },
      ],
    });
  } catch {
    // ignore if notification permission not granted
  }
}
