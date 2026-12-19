"use client";
import { useMemo, useState } from "react";
import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { toast } from "sonner";
import { Bell, Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/store";
import { Chip, EmptyState, IconButton, Page, PageHeader, Segmented } from "@/components/ui";
import { MonthGrid } from "@/components/MonthGrid";
import { ReminderSheet } from "@/components/ReminderSheet";
import { completeReminder, snoozeReminder } from "@/components/AppShell";
import type { ColorKey, Reminder } from "@/lib/types";
import { dayKey } from "@/lib/utils";

export function CalendarScreen() {
  const { data, update, remove, openCard } = useApp();
  const [view, setView] = useState<"month" | "agenda">("month");
  const [month, setMonth] = useState(new Date());
  const [day, setDay] = useState(new Date());
  const [open, setOpen] = useState(false);
  const [editingRem, setEditingRem] = useState<Reminder | null>(null);

  const reminders = data.reminders.filter((r) => !r.done);
  const cards = data.cards.filter((c) => !c.deletedAt && !c.doneAt && c.dueAt);
  const marks = useMemo(() => {
    const m: Record<string, ColorKey[]> = {};
    reminders.forEach((r) => (m[dayKey(r.remindAt)] ??= []).push("blush"));
    cards.forEach((c) => (m[dayKey(c.dueAt!)] ??= []).push(c.color === "none" ? "sky" : c.color));
    return m;
  }, [reminders, cards]);

  const forDay = (d: Date) => ({
    rs: reminders.filter((r) => isSameDay(new Date(r.remindAt), d)).sort((a, b) => a.remindAt.localeCompare(b.remindAt)),
    cs: cards.filter((c) => isSameDay(new Date(c.dueAt!), d)),
  });

  const DayList = ({ d }: { d: Date }) => {
    const { rs, cs } = forDay(d);
    if (!rs.length && !cs.length) {
      return (
        <div className="surface flex items-center justify-between gap-3 p-3">
          <p className="text-ink2">Nothing planned.</p>
          <Chip color="butter" icon={<Plus size={14} />} onClick={() => { setEditingRem(null); setOpen(true); }}>
            Add for {format(d, "MMM d")}
          </Chip>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2">
        {rs.map((r) => (
          <div key={r.id} className="rounded-[22px] p-3 s-blush">
            <div className="flex items-center gap-2"><Bell size={16} /><span className="flex-1 font-extrabold">{r.title}</span><span className="caption">{format(new Date(r.remindAt), "h:mm a")}{r.repeat !== "none" && ` · ${r.repeat}`}</span></div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Chip color="mint" onClick={() => { completeReminder(r.id); toast("Done"); }} icon={<Check size={14} />}>Done</Chip>
              <Chip onClick={() => { snoozeReminder(r.id, "10m"); toast("Snoozed 10 min"); }}>10 min</Chip>
              <Chip onClick={() => { snoozeReminder(r.id, "1h"); toast("Snoozed 1 hour"); }}>1 hour</Chip>
              <Chip onClick={() => { snoozeReminder(r.id, "tomorrow"); toast("Snoozed to tomorrow"); }}>Tomorrow</Chip>
              <IconButton label="Edit reminder" onClick={() => { setEditingRem(r); setOpen(true); }}><Pencil size={16} /></IconButton>
              <IconButton label="Delete reminder" onClick={() => { const copy = r; remove("reminders", r.id); toast("Deleted", { action: { label: "Undo", onClick: () => useApp.getState().add("reminders", copy) } }); }}><Trash2 size={16} /></IconButton>
            </div>
          </div>
        ))}
        {cs.map((c) => <button key={c.id} onClick={() => openCard(c.id)} className={`min-h-12 rounded-[22px] px-4 text-left font-extrabold c-${c.color}`}>{c.title || "Untitled"}<span className="block text-xs font-semibold opacity-70">Due {format(new Date(c.dueAt!), "h:mm a")}</span></button>)}
      </div>
    );
  };

  const agenda = Array.from({ length: 30 }, (_, i) => addDays(startOfDay(new Date()), i)).filter((d) => { const x = forDay(d); return x.rs.length || x.cs.length; });
  const overdue = reminders.filter((r) => new Date(r.remindAt) < startOfDay(new Date()));
  void update;

  return (
    <Page>
      <PageHeader title="Calendar" back="/" overline="Reminders & due dates" right={<IconButton label="New reminder" solid onClick={() => { setEditingRem(null); setOpen(true); }}><Plus /></IconButton>} />
      <div className="mb-3"><Segmented<"month" | "agenda"> label="Calendar view" value={view} onChange={setView} options={[{ value: "month", label: "Month" }, { value: "agenda", label: "Agenda" }]} /></div>
      {view === "month" ? (
        <div className="flex flex-col gap-4">
          <MonthGrid month={month} onMonth={setMonth} marks={marks} selected={day} onSelect={setDay} />
          <h2 className="h2">{format(day, "EEEE, MMM d")}</h2>
          <DayList d={day} />
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {overdue.length > 0 && <section><h2 className="overline mb-2 !text-[var(--danger-text)]">Overdue</h2>{overdue.map((r) => <div key={r.id} className="mb-2 flex min-h-12 items-center gap-2 rounded-2xl px-3 s-blush"><span className="flex-1 font-bold">{r.title}</span><Chip onClick={() => completeReminder(r.id)}>Done</Chip><Chip onClick={() => snoozeReminder(r.id, "1h")}>1h</Chip><IconButton label="Edit reminder" onClick={() => { setEditingRem(r); setOpen(true); }}><Pencil size={16} /></IconButton></div>)}</section>}
          {agenda.length === 0 && overdue.length === 0 ? <EmptyState mood="sleepy" title="Clear skies" body="No reminders or due dates in the next 30 days." /> : agenda.map((d) => <section key={d.toISOString()}><h2 className="h2 mb-2">{format(d, "EEE, MMM d")}</h2><DayList d={d} /></section>)}
        </div>
      )}
      <ReminderSheet open={open} onClose={() => { setOpen(false); setEditingRem(null); }} editingReminder={editingRem} initialDate={day} />
    </Page>
  );
}
