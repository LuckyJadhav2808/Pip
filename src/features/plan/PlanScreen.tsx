"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { format, addDays, isBefore, endOfDay } from "date-fns";
import { Bell, Flame, Plus, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { Button, Checkbox, Chip, IconButton, Page, PageHeader, Segmented } from "@/components/ui";
import { MyPip } from "@/components/Pip";
import { Bars } from "@/components/Bars";
import { activityDays, fireConfetti, streak, weekCounts } from "@/lib/stats";
import { suggestDayPriorities } from "@/lib/smart";
import { dayKey, nowIso, uid } from "@/lib/utils";
import type { PipMood, PlanItem } from "@/lib/types";
import { say } from "@/copy/pip";

const MOODS: { k: string; label: string; emoji: string; pip: PipMood }[] = [
  { k: "great", label: "Great", emoji: "😄", pip: "party" }, { k: "ok", label: "Okay", emoji: "🙂", pip: "happy" },
  { k: "tired", label: "Tired", emoji: "😴", pip: "sleepy" }, { k: "stressed", label: "Stressed", emoji: "😵‍💫", pip: "sad" },
];

export function PlanScreen() {
  const { data, plan, setPlan, settings, update, add } = useApp();
  const today = dayKey();
  const p = plan[today];
  const [tab, setTab] = useState<"morning" | "evening">(new Date().getHours() >= 17 ? "evening" : "morning");
  const [text, setText] = useState("");
  const priorities = useMemo(() => p?.priorities ?? [], [p?.priorities]);

  const candidates = useMemo(() => data.cards
    .filter((c) => !c.deletedAt && !c.archived && !c.doneAt && !priorities.some((x) => x.cardId === c.id))
    .sort((a, b) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9")).slice(0, 8), [data.cards, priorities]);
  const dueToday = data.cards.filter((c) => !c.deletedAt && !c.doneAt && c.dueAt && isBefore(new Date(c.dueAt), endOfDay(new Date())));
  const doneToday = data.cards.filter((c) => c.doneAt && dayKey(c.doneAt) === today);
  const days = activityDays(data, plan);
  const st = streak(days);
  const week = weekCounts(data, plan);
  const suggested = useMemo(
    () => suggestDayPriorities(data.cards, data.messages, 3).filter((s) => !priorities.some((x) => x.cardId === s.cardId)),
    [data.cards, data.messages, priorities]
  );
  const doneP = priorities.filter((x) => x.done || (x.cardId && data.cards.find((c) => c.id === x.cardId)?.doneAt)).length;
  const pipMood: PipMood = p?.wrapped ? "party" : p?.mood ? (MOODS.find((m) => m.k === p.mood)?.pip ?? "happy") : priorities.length && doneP === priorities.length ? "party" : "happy";

  const setP = (items: PlanItem[]) => setPlan(today, { priorities: items });
  const addP = (item: Omit<PlanItem, "id">) => {
    if (item.cardId && priorities.some((x) => x.cardId === item.cardId)) return toast("Already in today's priorities");
    if (priorities.length >= 3) return toast("Three is plenty. Finish one first!");
    setP([...priorities, { id: uid(), ...item }]);
  };
  const toggle = (x: PlanItem, v: boolean) => {
    if (x.cardId) update("cards", x.cardId, { doneAt: v ? new Date().toISOString() : null });
    setP(priorities.map((y) => (y.id === x.id ? { ...y, done: v } : y)));
    if (v) toast(say("done", settings.chatter) || "Done");
  };
  const isDone = (x: PlanItem) => !!x.done || !!(x.cardId && data.cards.find((c) => c.id === x.cardId)?.doneAt);
  const wrap = () => { setPlan(today, { wrapped: true }); void fireConfetti(); toast(say("planDone", settings.chatter) || "Day wrapped"); };
  const carry = () => {
    const tomorrow = dayKey(addDays(new Date(), 1));
    const left = priorities.filter((x) => !isDone(x));
    const ex = plan[tomorrow]?.priorities ?? [];
    const room = Math.max(0, 3 - ex.length);
    const toAdd = left.slice(0, room);
    const skipped = left.length - toAdd.length;
    setPlan(tomorrow, { priorities: [...ex, ...toAdd.map((x) => ({ ...x, id: uid(), done: false }))] });
    toast(skipped > 0 ? `${toAdd.length} carried to tomorrow (${skipped} skipped, limit 3)` : `${toAdd.length} carried to tomorrow`);
  };
  const remindTimeBlock = (x: PlanItem) => {
    if (!x.time) return;
    const [hh, mm] = x.time.split(":").map(Number);
    const at = new Date();
    at.setHours(hh || 9, mm || 0, 0, 0);
    if (at.getTime() <= Date.now()) {
      toast.error("Time block is already in the past today");
      return;
    }
    const now = nowIso();
    add("reminders", {
      id: uid(), title: x.title, remindAt: at.toISOString(), repeat: "none", done: false,
      refType: x.cardId ? "card" : null, refId: x.cardId ?? null, createdAt: now, updatedAt: now,
    });
    toast(`Reminder set for ${format(at, "h:mm a")}`);
  };
  const summary = `Today you wrote ${data.messages.filter((m) => !m.deletedAt && dayKey(m.createdAt) === today).length} notes, finished ${doneToday.length} card${doneToday.length === 1 ? "" : "s"} and ${doneP}/${priorities.length} priorities.`;

  return (
    <Page>
      <PageHeader title="Plan my day" back="/" overline={format(new Date(), "EEEE, MMM d")} right={<span className="chip c-peach"><Flame size={14} />{st}</span>} />
      <div className="mb-4 flex items-center gap-3 rounded-[32px] p-4 c-butter">
        <MyPip size={84} mood={pipMood} />
        <div className="flex-1"><p className="overline" style={{ color: "inherit", opacity: .7 }}>Pip says</p><p className="h2">{p?.wrapped ? "Day wrapped. Rest well!" : priorities.length === 0 ? "What are today's three?" : doneP === priorities.length ? "All done. Legend." : `${doneP} of ${priorities.length} done`}</p></div>
      </div>
      <div className="mb-4"><Segmented label="Plan phase" value={tab} onChange={setTab} options={[{ value: "morning", label: "Morning plan" }, { value: "evening", label: "Evening wrap-up" }]} /></div>

      {tab === "morning" ? (
        <div className="flex flex-col gap-5">
          <section><p className="overline mb-2">How are you feeling?</p>
            <div className="flex flex-wrap gap-2">{MOODS.map((m) => <Chip key={m.k} on={p?.mood === m.k} onClick={() => setPlan(today, { mood: m.k })}>{m.emoji} {m.label}</Chip>)}</div></section>
          <section className="surface p-4">
            <h2 className="h2 mb-2">Top 3 priorities</h2>
            {priorities.length === 0 && <p className="text-ink2">Pick from your cards below or type your own.</p>}
            {priorities.map((x) => (
              <div key={x.id} className="flex items-center gap-1">
                <Checkbox checked={isDone(x)} label={x.title} onChange={(v) => toggle(x, v)} />
                <span className={isDone(x) ? "flex-1 font-bold line-through opacity-55" : "flex-1 font-bold"}>{x.title}</span>
                <input type="time" aria-label={`Time block for ${x.title}`} className="input !min-h-10 !w-28 !px-2 !py-1 text-sm" value={x.time ?? ""} onChange={(e) => setP(priorities.map((y) => (y.id === x.id ? { ...y, time: e.target.value } : y)))} />
                {x.time && <IconButton label={`Remind at ${x.time}`} onClick={() => remindTimeBlock(x)}><Bell size={15} /></IconButton>}
                <IconButton label="Remove" onClick={() => setP(priorities.filter((y) => y.id !== x.id))}><X size={16} /></IconButton>
              </div>
            ))}
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { addP({ title: text.trim() }); setText(""); } }}>
              <input className="input" placeholder="Type a priority" value={text} onChange={(e) => setText(e.target.value)} aria-label="New priority" />
              <IconButton label="Add" solid type="submit"><Plus /></IconButton>
            </form>
          </section>
          {dueToday.length > 0 && <section><p className="overline mb-2">Due today</p><div className="flex flex-col gap-2">{dueToday.map((c) => <button key={c.id} onClick={() => addP({ title: c.title, cardId: c.id })} className="min-h-12 rounded-2xl px-4 text-left font-bold c-blush">{c.title || "Untitled"}</button>)}</div></section>}
          {suggested.length > 0 && (
            <section>
              <p className="overline mb-2">Suggested for today</p>
              <div className="flex flex-col gap-2">
                {suggested.map((item) => (
                  <div key={item.id} className="surface flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{item.title}</p>
                      <p className="text-xs text-ink2">Why? {item.reason}</p>
                    </div>
                    <Button small variant="soft" arrow={false} onClick={() => addP({ title: item.title, cardId: item.cardId })}>
                      <Plus size={14} /> Add
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          )}
          <section><p className="overline mb-2">From your cards</p>
            {candidates.length === 0 ? <p className="text-ink2">No open cards. Add some from chat.</p> : <div className="flex flex-wrap gap-2">{candidates.map((c) => <Chip key={c.id} color={c.color === "none" ? "mint" : c.color} onClick={() => addP({ title: c.title, cardId: c.id })} icon={<Plus size={14} />}>{c.title.slice(0, 28) || "Untitled"}</Chip>)}</div>}</section>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <section className="surface p-4">
            <h2 className="h2 mb-1">What got done</h2>
            <p className="mb-3 text-ink2">{summary}</p>
            {priorities.map((x) => <div key={x.id} className="flex items-center"><Checkbox checked={isDone(x)} label={x.title} onChange={(v) => toggle(x, v)} /><span className={isDone(x) ? "line-through opacity-60" : ""}>{x.title}</span></div>)}
            {doneToday.map((c) => <p key={c.id} className="pl-3 text-sm font-semibold text-ink2">✓ {c.title}</p>)}
            {priorities.some((x) => !isDone(x)) && <Button small variant="secondary" className="mt-3" onClick={carry}>Carry over to tomorrow</Button>}
          </section>
          <label className="flex flex-col gap-1"><span className="overline">One thing you&apos;re grateful for</span>
            <input className="input" defaultValue={p?.gratitude ?? ""} onBlur={(e) => setPlan(today, { gratitude: e.target.value })} placeholder="A warm coffee…" /></label>
          <Button disabled={p?.wrapped} onClick={wrap}>{p?.wrapped ? "Day wrapped ✓" : "Wrap up my day"}</Button>
        </div>
      )}

      <section className="mt-8 rounded-[32px] p-5 s-lilac">
        <div className="mb-3 flex items-end justify-between"><div><p className="overline">Weekly recap</p><p className="numeral">{week.reduce((a, b) => a + b.count, 0)}</p><p className="caption">things finished this week</p></div><span className="chip c-lime"><Flame size={14} />{st}-day streak</span></div>
        <Bars data={week} />
      </section>
    </Page>
  );
}
