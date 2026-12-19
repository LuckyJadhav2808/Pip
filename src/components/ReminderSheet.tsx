"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { format, addHours, addDays, set } from "date-fns";
import { detectDate } from "@/lib/smart";
import { newMessage, useApp } from "@/lib/store";
import { uid, nowIso } from "@/lib/utils";
import { ensureNotificationPermission } from "@/lib/notifications";
import type { Reminder } from "@/lib/types";
import { say } from "@/copy/pip";
import { Button, Chip, Sheet } from "./ui";

const toLocalInput = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");

export function parseLocalDateTimeInput(val: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(val.trim());
  if (!m) return new Date(val);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0);
}

type Props = {
  open: boolean;
  onClose: () => void;
  title?: string;
  refType?: "message" | "card";
  refId?: string;
  /** when provided, only picks a time and does not create a reminder */
  onPick?: (date: Date, repeat: Reminder["repeat"]) => void;
  editingReminder?: Reminder | null;
  initialDate?: Date | null;
  onSaved?: () => void;
};

export function ReminderSheet({ open, onClose, title = "", refType, refId, onPick, editingReminder, initialDate, onSaved }: Props) {
  const { add, update, settings } = useApp();
  const [text, setText] = useState(title);
  const [when, setWhen] = useState("");
  const [nl, setNl] = useState("");
  const [repeat, setRepeat] = useState<Reminder["repeat"]>("none");

  useEffect(() => {
    if (!open) return;
    if (editingReminder) {
      setText(editingReminder.title);
      setWhen(toLocalInput(new Date(editingReminder.remindAt)));
      setNl("");
      setRepeat(editingReminder.repeat);
      return;
    }
    setText(title);
    setNl("");
    setRepeat("none");
    const [h, m] = settings.defaultReminderTime.split(":").map(Number);
    if (initialDate) {
      const candidate = set(initialDate, { hours: h || 9, minutes: m || 0, seconds: 0, milliseconds: 0 });
      setWhen(toLocalInput(candidate.getTime() > Date.now() ? candidate : addHours(new Date(), 1)));
      return;
    }
    const base = detectDate(title)?.date ?? addHours(new Date(), 1);
    setWhen(toLocalInput(title && detectDate(title) ? base : base.getHours() >= 21 ? set(addDays(new Date(), 1), { hours: h, minutes: m }) : base));
  }, [open, title, settings.defaultReminderTime, editingReminder, initialDate]);

  const parse = (v: string) => {
    setNl(v);
    const d = detectDate(v);
    if (d) setWhen(toLocalInput(d.date));
  };

  const save = () => {
    const date = parseLocalDateTimeInput(when);
    if (isNaN(date.getTime())) return toast.error("Pick a valid date and time");
    if (date.getTime() <= Date.now()) return toast.error("Pick a future date and time");
    if (onPick) {
      onPick(date, repeat);
      onClose();
      return;
    }
    const nextTitle = text.trim() || "Reminder";
    if (editingReminder) {
      update("reminders", editingReminder.id, {
        title: nextTitle,
        remindAt: date.toISOString(),
        repeat,
        done: false,
      });
      if (editingReminder.refType === "message" && editingReminder.refId) {
        update("messages", editingReminder.refId, { body: nextTitle });
      }
      toast("Reminder updated", { description: format(date, "EEE d MMM, h:mm a") });
      onSaved?.();
      onClose();
      return;
    }
    let finalRefId = refId ?? null;
    if (refType === "message" && !finalRefId) {
      const msg = newMessage({ body: nextTitle, color: settings.defaultColor });
      add("messages", msg);
      finalRefId = msg.id;
    }
    const r: Reminder = {
      id: uid(), title: nextTitle, remindAt: date.toISOString(), repeat, done: false,
      refType: refType ?? null, refId: finalRefId, createdAt: nowIso(), updatedAt: nowIso(),
    };
    add("reminders", r);
    toast(say("reminder", settings.chatter) || "Reminder set", { description: format(date, "EEE d MMM, h:mm a") });
    void ensureNotificationPermission();
    onSaved?.();
    onClose();
  };

  const nowDate = new Date();
  const eveningToday = set(nowDate, { hours: 18, minutes: 0, seconds: 0, milliseconds: 0 });
  const eveningNext = eveningToday.getTime() > nowDate.getTime() ? eveningToday : addDays(eveningToday, 1);

  const quick: [string, () => Date][] = [
    ["In 1 hour", () => addHours(new Date(), 1)],
    [eveningToday.getTime() > nowDate.getTime() ? "This evening" : "Tomorrow evening", () => eveningNext],
    ["Tomorrow", () => { const [h, m] = settings.defaultReminderTime.split(":").map(Number); return set(addDays(new Date(), 1), { hours: h, minutes: m, seconds: 0 }); }],
    ["Next week", () => addDays(set(new Date(), { hours: 9, minutes: 0, seconds: 0 }), 7)],
  ];

  return (
    <Sheet open={open} onClose={onClose} title={onPick ? "Remind me" : editingReminder ? "Edit reminder" : "New reminder"} footer={<Button className="w-full" onClick={save}>{onPick ? "Set time" : editingReminder ? "Save changes" : "Save reminder"}</Button>}>
      <div className="flex flex-col gap-4">
        {!onPick && <input className="input" placeholder="Remind me to…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Reminder title" />}
        <input className="input" placeholder='Try "tomorrow 5pm" or "next friday"' value={nl} onChange={(e) => parse(e.target.value)} aria-label="Natural language date" />
        <div className="flex flex-wrap gap-2">
          {quick.map(([l, f]) => <Chip key={l} onClick={() => setWhen(toLocalInput(f()))}>{l}</Chip>)}
        </div>
        <label className="flex flex-col gap-1">
          <span className="overline">Date and time</span>
          <input type="datetime-local" className="input" min={toLocalInput(new Date())} value={when} onChange={(e) => setWhen(e.target.value)} />
        </label>
        <div>
          <p className="overline mb-2">Repeat</p>
          <div className="flex flex-wrap gap-2">
            {(["none", "daily", "weekly", "monthly"] as const).map((r) => (
              <Chip key={r} on={repeat === r} onClick={() => setRepeat(r)}>{r === "none" ? "Never" : r[0].toUpperCase() + r.slice(1)}</Chip>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
