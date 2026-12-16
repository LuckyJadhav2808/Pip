import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { activityDays, streak } from "./stats";
import { pickResurfaceMemory } from "./smart";
import type { DataTables } from "@/data/database";
import type { PlanDay } from "./types";

export type WidgetSnapshot = {
  updatedAt: string;
  streak: number;
  todayCount: number;
  topTasks: { id: string; title: string; done: boolean }[];
  rediscover?: string;
};

export function buildWidgetSnapshot(data: DataTables, plan: Record<string, PlanDay>): WidgetSnapshot {
  const today = new Date().toISOString().slice(0, 10);
  const p = plan[today];
  const priorities = p?.priorities ?? [];
  const openCards = data.cards
    .filter((c) => !c.deletedAt && !c.archived && !c.doneAt)
    .slice(0, 3)
    .map((c) => ({ id: c.id, title: c.title || "Untitled", done: false }));

  const topTasks = priorities.length > 0
    ? priorities.slice(0, 3).map((x) => ({ id: x.id, title: x.title, done: Boolean(x.done) }))
    : openCards;

  const mem = pickResurfaceMemory(data.messages, data.cards);
  return {
    updatedAt: new Date().toISOString(),
    streak: streak(activityDays(data, plan)),
    todayCount: topTasks.length,
    topTasks,
    rediscover: mem?.text.slice(0, 80),
  };
}

/**
 * Writes the widget snapshot to the App Group / shared local container on native builds.
 */
export async function syncWidgetSnapshot(data: DataTables, plan: Record<string, PlanDay>): Promise<void> {
  const snap = buildWidgetSnapshot(data, plan);
  if (!Capacitor.isNativePlatform()) {
    try {
      localStorage.setItem("pip_widget_snapshot", JSON.stringify(snap));
    } catch {
      // ignore
    }
    return;
  }
  try {
    await Filesystem.writeFile({
      path: "pip-widget-snapshot.json",
      data: JSON.stringify(snap),
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
    });
  } catch {
    // ignore if sandboxed
  }
}
