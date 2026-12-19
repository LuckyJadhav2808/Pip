"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Capacitor } from "@capacitor/core";
import { CloudRain, Flame, Volume2, VolumeX, Waves, Wind } from "lucide-react";
import { useApp } from "@/lib/store";
import { cancelFocusNotification, ensureNotificationPermission, scheduleFocusNotification } from "@/lib/notifications";
import { Button, Chip, Page, PageHeader, ProgressRing } from "@/components/ui";
import { MyPip } from "@/components/Pip";
import { fireConfetti, activityDays, streak } from "@/lib/stats";
import { dayKey, nowIso, uid } from "@/lib/utils";
import { say } from "@/copy/pip";

type Run = { start: number; end: number; minutes: number; task: string };
const KEY = "pip-focus-run";
type Amb = "off" | "rain" | "waves" | "hum";

function startAmbient(kind: Amb): () => void {
  if (kind === "off") return () => {};
  const ctx = new AudioContext();
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    last = kind === "rain" ? w : (last + 0.02 * w) / 1.02;
    d[i] = kind === "rain" ? w * 0.5 : last * 3.5;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = kind === "hum" ? "lowpass" : kind === "rain" ? "highpass" : "lowpass";
  filter.frequency.value = kind === "rain" ? 1200 : kind === "hum" ? 180 : 500;
  const gain = ctx.createGain();
  gain.gain.value = kind === "hum" ? 0.35 : 0.22;
  src.connect(filter).connect(gain).connect(ctx.destination);
  if (kind === "waves") {
    const lfo = ctx.createOscillator(); const lg = ctx.createGain();
    lfo.frequency.value = 0.12; lg.gain.value = 0.18;
    lfo.connect(lg).connect(gain.gain); lfo.start();
  }
  src.start();
  return () => { src.stop(); void ctx.close(); };
}

export function FocusScreen() {
  const { data, plan, add, settings } = useApp();
  const [minutes, setMinutes] = useState(25);
  const [customInput, setCustomInput] = useState("25");
  const [task, setTask] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [amb, setAmb] = useState<Amb>("off");
  const stopAmb = useRef<() => void>(() => {});
  const finished = useRef(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("task");
    if (t) setTask(t);
    try { const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as Run | null; if (r) setRun(r); } catch { /* ignore */ }
  }, []);

  const complete = useCallback((r: Run, completed: boolean) => {
    if (finished.current) return;
    finished.current = true;
    localStorage.removeItem(KEY);
    setRun(null);
    stopAmb.current(); setAmb("off");
    if (!completed) void cancelFocusNotification();
    const mins = completed ? r.minutes : Math.floor((Date.now() - r.start) / 60000);
    if (mins >= 1 || completed) add("focus", { id: uid(), minutes: Math.max(1, mins), taskTitle: r.task, completed, startedAt: new Date(r.start).toISOString(), createdAt: nowIso(), updatedAt: nowIso() });
    if (completed) {
      toast(say("focusDone", useApp.getState().settings.chatter) || "Session complete", { icon: "🎯" });
      void fireConfetti();
      if (!Capacitor.isNativePlatform() && typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification("Pip focus", { body: "Session complete. Take a breather." });
      }
    }
  }, [add]);

  useEffect(() => {
    if (!run) return;
    finished.current = false;
    const t = setInterval(() => { setNow(Date.now()); if (Date.now() >= run.end) complete(run, true); }, 500);
    setNow(Date.now());
    if (Date.now() >= run.end) complete(run, true);
    return () => clearInterval(t);
  }, [run, complete]);

  useEffect(() => () => stopAmb.current(), []);

  const start = () => {
    const clamped = Math.min(180, Math.max(1, minutes || 25));
    setMinutes(clamped);
    setCustomInput(String(clamped));
    const endMs = Date.now() + clamped * 60000;
    const r: Run = { start: Date.now(), end: endMs, minutes: clamped, task };
    localStorage.setItem(KEY, JSON.stringify(r));
    setRun(r);
    void scheduleFocusNotification(endMs, task);
    if (!Capacitor.isNativePlatform()) void ensureNotificationPermission();
  };
  const pickAmb = (k: Amb) => { stopAmb.current(); stopAmb.current = startAmbient(k); setAmb(k); };

  const left = run ? Math.max(0, run.end - now) : minutes * 60000;
  const mm = String(Math.floor(left / 60000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");
  const progress = run ? 1 - left / (run.minutes * 60000) : 0;
  const todays = data.focus.filter((f) => dayKey(f.startedAt) === dayKey());
  const total = todays.filter((f) => f.completed).reduce((a, f) => a + f.minutes, 0);
  const fStreak = streak(new Set(data.focus.filter((f) => f.completed).map((f) => dayKey(f.startedAt))));
  const tasks = data.cards.filter((c) => !c.deletedAt && !c.doneAt && !c.archived).slice(0, 8);
  void plan; void activityDays; void settings;

  return (
    <Page>
      <PageHeader title="Focus" back="/" overline="One thing at a time" right={<span className="chip c-peach"><Flame size={14} />{fStreak}</span>} />
      <div className="mt-2 flex flex-col items-center gap-4 rounded-[36px] p-6 c-sky">
        <div className="relative">
          <ProgressRing value={progress} size={250} stroke={14} color="#111">
            <span className="flex flex-col items-center"><MyPip mood={run ? "focus" : "happy"} size={84} /><span className="numeral !text-5xl" role="timer" aria-live="off">{mm}:{ss}</span></span>
          </ProgressRing>
        </div>
        {run ? (
          <>
            <p className="text-center font-extrabold">{run.task || "Deep focus"}</p>
            <p className="caption" style={{ color: "inherit", opacity: .7 }}>Tip: turn on Do Not Disturb to stay in the zone.</p>
            <Button variant="secondary" arrow={false} onClick={() => complete(run, false)}>Stop session</Button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Duration">
              {[15, 25, 50].map((m) => <Chip key={m} on={minutes === m} onClick={() => { setMinutes(m); setCustomInput(String(m)); }}>{m} min</Chip>)}
              <label className="chip">Custom<input type="number" min={1} max={180} className="w-14 bg-transparent text-center outline-none" value={customInput} onChange={(e) => { setCustomInput(e.target.value); const n = parseInt(e.target.value, 10); if (!isNaN(n)) setMinutes(Math.min(180, Math.max(1, n))); }} onBlur={() => { const c = Math.min(180, Math.max(1, parseInt(customInput, 10) || 25)); setMinutes(c); setCustomInput(String(c)); }} aria-label="Custom minutes" /></label>
            </div>
            <input className="input" placeholder="What are you focusing on?" value={task} onChange={(e) => setTask(e.target.value)} aria-label="Focus task" />
            <div className="no-scrollbar flex w-full gap-2 overflow-x-auto">{tasks.map((c) => <Chip key={c.id} onClick={() => setTask(c.title)}>{c.title.slice(0, 24)}</Chip>)}</div>
            <Button onClick={start}>Start focus</Button>
          </>
        )}
      </div>

      <section className="surface mt-4 p-4">
        <p className="overline mb-2">Ambient sound</p>
        <div className="flex flex-wrap gap-2">
          <Chip on={amb === "off"} onClick={() => pickAmb("off")} icon={<VolumeX size={14} />}>Off</Chip>
          <Chip on={amb === "rain"} onClick={() => pickAmb("rain")} icon={<CloudRain size={14} />}>Rain</Chip>
          <Chip on={amb === "waves"} onClick={() => pickAmb("waves")} icon={<Waves size={14} />}>Waves</Chip>
          <Chip on={amb === "hum"} onClick={() => pickAmb("hum")} icon={<Wind size={14} />}>Hum</Chip>
        </div>
        <p className="caption mt-2 flex items-center gap-1"><Volume2 size={12} />Generated on your device. No downloads.</p>
      </section>

      <section className="mt-4">
        <div className="mb-2 flex items-end justify-between"><h2 className="h2">Today</h2><p className="caption">{total} min focused</p></div>
        {todays.length === 0 ? <p className="text-ink2">No sessions yet today.</p> : todays.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map((f) => (
          <div key={f.id} className="flex min-h-12 items-center gap-3 border-b border-[var(--hair)]"><span className={`h-3 w-3 rounded-full ${f.completed ? "dot-mint" : "dot-peach"}`} /><span className="flex-1 font-bold">{f.taskTitle || "Focus"}</span><span className="caption">{f.minutes}m · {format(new Date(f.startedAt), "h:mm a")}</span></div>
        ))}
      </section>
    </Page>
  );
}
