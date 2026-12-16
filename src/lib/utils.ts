import { format, isToday, isYesterday } from "date-fns";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { between as betweenPos, uuidv7 } from "@/data/id";

export function uid(): string {
  return uuidv7();
}

export const between = betweenPos;

export const nowIso = () => new Date().toISOString();

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function dayKey(d: Date | string = new Date()): string {
  return format(typeof d === "string" ? new Date(d) : d, "yyyy-MM-dd");
}

export function dayLabel(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "EEE, MMM d");
}

export function greeting(name: string): string {
  const h = new Date().getHours();
  const part = h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name}` : part;
}

export function extractTags(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]{1,24})/gu)) out.add(m[1].toLowerCase());
  return [...out];
}

export function haptic(kind: "light" | "medium" | "success" = "light") {
  if (typeof document !== "undefined" && document.documentElement.dataset.haptics === "off") return;
  if (Capacitor.isNativePlatform()) {
    if (kind === "success") {
      void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    } else {
      void Haptics.impact({ style: kind === "light" ? ImpactStyle.Light : ImpactStyle.Medium }).catch(() => {});
    }
    return;
  }
  if (typeof navigator === "undefined" || !navigator.vibrate) return;
  navigator.vibrate(kind === "light" ? 8 : kind === "medium" ? 16 : [10, 40, 18]);
}

export async function downscaleImage(file: File, maxEdge: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("bad image"));
      i.src = url;
    });
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function download(name: string, content: string | Blob, type = "application/json") {
  const blob = typeof content === "string" ? new Blob([content], { type }) : content;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
