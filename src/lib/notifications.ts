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

export async function scheduleNativeReminder(r: Reminder): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const nid = hashIdToInt(r.id);
  try {
    await LocalNotifications.cancel({ notifications: [{ id: nid }] });
    if (r.done) return;
    const at = new Date(r.remindAt);
    if (isNaN(at.getTime()) || at.getTime() <= Date.now()) return;

    await LocalNotifications.schedule({
      notifications: [
        {
          id: nid,
          title: "Pip reminder",
          body: r.title,
          schedule: { at, allowWhileIdle: true },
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
            { id: "snooze", title: "Snooze 10m" },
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
