import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { Reminder } from "./types";

const CHANNEL_REMINDERS = "pip-reminders";
const CHANNEL_RITUALS = "pip-rituals";
let channelsReady = false;

export async function setupNotificationChannels(): Promise<void> {
  if (!Capacitor.isNativePlatform() || channelsReady) return;
  channelsReady = true;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_REMINDERS,
      name: "Reminders",
      description: "Exact-time note and task reminders from Pip",
      importance: 5,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: CHANNEL_RITUALS,
      name: "Daily Rituals & Quick Capture",
      description: "Morning priorities, evening wrap-up, and quick capture",
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch {
    // createChannel is Android 8+ only; ignore on iOS/older Android
  }
}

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
    await setupNotificationChannels();

    const everyMap: Record<Reminder["repeat"], "day" | "week" | "month" | undefined> = {
      none: undefined,
      daily: "day",
      weekly: "week",
      monthly: "month",
    };
    const every = everyMap[r.repeat];
    const route = r.refType === "message" && r.refId ? `/?m=${encodeURIComponent(r.refId)}` : "/calendar";

    await LocalNotifications.schedule({
      notifications: [
        {
          id: nid,
          title: "Pip reminder",
          body: r.title,
          channelId: CHANNEL_REMINDERS,
          schedule: every ? { at, allowWhileIdle: true, every } : { at, allowWhileIdle: true },
          extra: { reminderId: r.id, route },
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
    await setupNotificationChannels();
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

    // Cancel any orphaned pending reminder notifications that were deleted or completed
    const activeIds = new Set(reminders.filter((r) => !r.done).map((r) => hashIdToInt(r.id)));
    const { notifications: pending } = await LocalNotifications.getPending().catch(() => ({ notifications: [] }));
    const stale = pending
      .filter((n) => n.id !== QUICK_CAPTURE_ID && n.id !== MORNING_RITUAL_ID && n.id !== EVENING_RITUAL_ID && n.id !== FOCUS_TIMER_ID && !activeIds.has(n.id))
      .map((n) => ({ id: n.id }));
    if (stale.length > 0) {
      await LocalNotifications.cancel({ notifications: stale }).catch(() => {});
    }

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
const FOCUS_TIMER_ID = 900_004;

export async function scheduleFocusNotification(endMs: number, taskTitle?: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await setupNotificationChannels();
    await LocalNotifications.cancel({ notifications: [{ id: FOCUS_TIMER_ID }] });
    if (endMs <= Date.now()) return;
    const granted = await ensureNotificationPermission();
    if (!granted) return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: FOCUS_TIMER_ID,
          title: "Pip focus complete",
          body: taskTitle?.trim() ? `Finished: ${taskTitle.trim()}` : "Session complete. Take a breather.",
          channelId: CHANNEL_RITUALS,
          schedule: { at: new Date(endMs), allowWhileIdle: true },
          extra: { route: "/focus" },
        },
      ],
    });
  } catch {
    // ignore
  }
}

export async function cancelFocusNotification(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: FOCUS_TIMER_ID }] });
  } catch {
    // ignore
  }
}

export async function syncQuickCaptureNotification(enabled: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await setupNotificationChannels();
    await LocalNotifications.cancel({ notifications: [{ id: QUICK_CAPTURE_ID }] });
    if (!enabled) return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: QUICK_CAPTURE_ID,
          title: "Quick capture to Pip",
          body: "Tap to jot a thought right away",
          channelId: CHANNEL_RITUALS,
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

function parseHHMM(hhmm: string): { hour: number; minute: number } {
  const [h, m] = hhmm.split(":").map((x) => parseInt(x, 10) || 0);
  return { hour: Math.max(0, Math.min(23, h)), minute: Math.max(0, Math.min(59, m)) };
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
    await setupNotificationChannels();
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
          channelId: CHANNEL_RITUALS,
          schedule: { on: parseHHMM(planNudge), allowWhileIdle: true },
          extra: { route: "/plan" },
        },
        {
          id: EVENING_RITUAL_ID,
          title: "Evening Pip Wrap-up",
          body: `You saved ${todayNotesCount} note${todayNotesCount === 1 ? "" : "s"} today. Ready to wrap up?`,
          channelId: CHANNEL_RITUALS,
          schedule: { on: parseHHMM(wrapNudge), allowWhileIdle: true },
          extra: { route: "/plan" },
        },
      ],
    });
  } catch {
    // ignore if notification permission not granted
  }
}
