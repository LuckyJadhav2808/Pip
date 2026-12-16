"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Bell, ImagePlus, ListChecks, Mic, Send, Sparkles, X, CornerUpLeft, Check } from "lucide-react";
import { useApp, newMessage } from "@/lib/store";
import { cardText, detectChecklist, detectDate, findDuplicate, messageText, suggestTag } from "@/lib/smart";
import { downscaleImage, extractTags, haptic, nowIso, uid } from "@/lib/utils";
import type { Message, Reminder } from "@/lib/types";
import { Chip, IconButton } from "@/components/ui";
import { ReminderSheet } from "@/components/ReminderSheet";
import { say } from "@/copy/pip";

type SR = { start: () => void; stop: () => void; continuous: boolean; interimResults: boolean; lang: string; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

export function Composer({ editing, replyTo, onDone }: { editing: Message | null; replyTo: Message | null; onDone: () => void }) {
  const { data, settings, add, update } = useApp();
  const [text, setText] = useState("");
  const [listMode, setListMode] = useState(false);
  const [remindAt, setRemindAt] = useState<{ date: Date; repeat: Reminder["repeat"] } | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [remOpen, setRemOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rec = useRef<SR | null>(null);
  const base = useRef("");

  useEffect(() => {
    if (editing) {
      setText(editing.kind === "checklist" ? editing.checklist.map((c) => c.text).join("\n") : editing.body);
      setListMode(editing.kind === "checklist");
      ref.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const on = () => document.documentElement.style.setProperty("--kb", `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
    vv.addEventListener("resize", on);
    vv.addEventListener("scroll", on);
    return () => { vv.removeEventListener("resize", on); vv.removeEventListener("scroll", on); };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 140) + "px";
  }, [text]);

  const smartOn = settings.smart;
  const suggestions = useMemo(() => {
    if (!smartOn || text.trim().length < 3) return [];
    const out: { key: string; label: string; why?: string; run: () => void; icon: "bell" | "list" | "tag" | "warn" }[] = [];
    if (settings.smartReminders && !remindAt && !editing) {
      const d = detectDate(text);
      if (d) out.push({ key: "date", icon: "bell", label: `Remind me ${format(d.date, "EEE h:mm a")}`, why: `Found “${d.label}” in your note`, run: () => setRemindAt({ date: d.date, repeat: "none" }) });
    }
    if (settings.smartChecklist && !listMode) {
      const items = detectChecklist(text);
      if (items) out.push({ key: "list", icon: "list", label: `Make checklist (${items.length})`, why: "Looks like a list of tasks", run: () => { setText(items.join("\n")); setListMode(true); } });
    }
    if (settings.smartTags && extractTags(text).length === 0) {
      const pool = [
        ...data.messages.filter((m) => !m.deletedAt).map((m) => ({ id: m.id, text: messageText(m), tags: m.tags })),
        ...data.cards.filter((c) => !c.deletedAt).map((c) => ({ id: c.id, text: cardText(c), tags: c.tags })),
      ];
      const t = suggestTag(text, pool);
      if (t) out.push({ key: "tag", icon: "tag", label: `#${t.tag}`, why: `Suggested because it's similar to ${t.count} note${t.count > 1 ? "s" : ""} tagged #${t.tag}`, run: () => setText((x) => `${x.trimEnd()} #${t.tag}`) });
    }
    if (settings.smartDuplicates && !editing) {
      const dup = findDuplicate(text, [
        ...data.cards.filter((c) => !c.deletedAt).map((c) => ({ id: c.id, text: cardText(c) })),
        ...data.messages.filter((m) => !m.deletedAt).map((m) => ({ id: m.id, text: messageText(m) })),
      ]);
      if (dup) out.push({ key: "dup", icon: "warn", label: "Near-duplicate", why: "You already have something very similar", run: () => {} });
    }
    return out.filter((s) => !dismissed.includes(s.key));
  }, [text, smartOn, settings, data.messages, data.cards, remindAt, listMode, editing, dismissed]);

  const reset = () => {
    setText(""); setListMode(false); setRemindAt(null); setImages([]); setDismissed([]);
    if (listening) rec.current?.stop();
    onDone();
  };

  const send = () => {
    const body = text.trim();
    if (!body && images.length === 0) return;
    const items = listMode ? body.split("\n").map((l) => l.replace(/^\s*([-*•]|\d+[.)])\s*/, "").trim()).filter(Boolean) : [];
    if (editing) {
      update("messages", editing.id, {
        body: listMode ? "" : body, kind: listMode ? "checklist" : "text", tags: extractTags(body),
        checklist: listMode ? items.map((t) => editing.checklist.find((c) => c.text === t) ?? { id: uid(), text: t, done: false }) : [],
      });
      toast("Updated");
    } else {
      const m = newMessage({
        body: listMode ? "" : body, kind: listMode ? "checklist" : "text", tags: extractTags(body), images,
        checklist: items.map((t) => ({ id: uid(), text: t, done: false })), replyTo: replyTo?.id ?? null,
      });
      add("messages", m);
      if (remindAt) {
        add("reminders", {
          id: uid(), title: (listMode ? items[0] : body).slice(0, 80) || "Reminder", remindAt: remindAt.date.toISOString(), repeat: remindAt.repeat,
          done: false, refType: "message", refId: m.id, createdAt: nowIso(), updatedAt: nowIso(),
        });
        toast(say("reminder", settings.chatter) || "Reminder set", { description: format(remindAt.date, "EEE d MMM, h:mm a") });
      }
    }
    haptic("light");
    reset();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && settings.enterToSend && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const toggleMic = () => {
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return toast("Dictation isn't supported in this browser", { description: "Try Safari or Chrome." });
    if (listening) { rec.current?.stop(); return; }
    const r = new Ctor();
    r.continuous = true; r.interimResults = true; r.lang = navigator.language || "en-US";
    base.current = text ? text.trimEnd() + " " : "";
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      setText(base.current + t);
    };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); toast.error("Microphone unavailable"); };
    rec.current = r;
    r.start();
    setListening(true);
    haptic("medium");
  };

  const hasContent = text.trim().length > 0 || images.length > 0;

  return (
    <section aria-label="Composer" className="composer-wrap fixed left-1/2 z-30 w-[min(100%,560px)] -translate-x-1/2 px-3">
      {(suggestions.length > 0 || remindAt) && (
        <div className="mb-2 flex gap-2 overflow-x-auto no-scrollbar" aria-label="Smart suggestions" role="region">
          {remindAt && (
            <Chip color="blush" onClick={() => setRemindAt(null)} icon={<Bell size={14} />}>{format(remindAt.date, "EEE d, h:mm a")} <X size={12} /></Chip>
          )}
          {suggestions.map((s) => (
            <span key={s.key} className="flex flex-none items-center gap-1 rounded-full bg-[var(--paper)] py-0.5 pl-1 pr-1 shadow-[var(--shadow)]">
              <Chip color={s.icon === "warn" ? "peach" : s.icon === "tag" ? "lilac" : "lime"} onClick={s.run} icon={s.icon === "bell" ? <Bell size={14} /> : s.icon === "list" ? <ListChecks size={14} /> : <Sparkles size={14} />}>{s.label}</Chip>
              <button aria-label={`Dismiss: ${s.why ?? s.label}`} className="grid h-8 w-8 place-items-center rounded-full" onClick={() => setDismissed((d) => [...d, s.key])}><X size={14} /></button>
            </span>
          ))}
        </div>
      )}
      {suggestions[0]?.why && <p className="caption mb-1 pl-2">{suggestions[0].why}</p>}
      {(replyTo || editing) && (
        <div className="mb-1 flex items-center gap-2 rounded-2xl px-3 py-1 text-sm font-bold s-sky">
          <CornerUpLeft size={14} /> <span className="flex-1 truncate">{editing ? "Editing message" : `Replying: ${replyTo?.body.slice(0, 40)}`}</span>
          <button aria-label="Cancel" className="grid h-9 w-9 place-items-center" onClick={reset}><X size={16} /></button>
        </div>
      )}
      {images.length > 0 && (
        <div className="mb-2 flex gap-2">
          {images.map((src, i) => (
            <div key={i} className="relative h-16 w-16 overflow-hidden rounded-2xl">
              <img src={src} alt="Attachment preview" className="h-full w-full object-cover" />
              <button aria-label="Remove" className="absolute right-0.5 top-0.5 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white" onClick={() => setImages(images.filter((_, j) => j !== i))}><X size={12} /></button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-end gap-1 rounded-[30px] bg-[var(--paper)] p-1.5 shadow-[var(--shadow)]">
        <IconButton label="Attach photo" onClick={() => fileRef.current?.click()}><ImagePlus size={20} /></IconButton>
        <input ref={fileRef} type="file" accept="image/*" capture={undefined} hidden multiple onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          const out: string[] = [];
          for (const f of files) out.push(await downscaleImage(f, settings.imageMax));
          setImages((x) => [...x, ...out]);
          e.target.value = "";
        }} />
        <textarea ref={ref} rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
          onFocus={() => (document.documentElement.dataset.kb = "1")}
          onBlur={() => setTimeout(() => { if (document.activeElement !== ref.current) delete document.documentElement.dataset.kb; }, 150)}
          aria-label="Message" placeholder={listMode ? "One item per line…" : "Type anything…"}
          className="max-h-36 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 outline-none placeholder:text-[var(--ink-3)]" />
        <IconButton label={listMode ? "Checklist mode on" : "Checklist mode"} aria-pressed={listMode} className={listMode ? "!bg-[var(--lime)] !text-black" : ""} onClick={() => setListMode(!listMode)}><ListChecks size={20} /></IconButton>
        <IconButton label="Reminder" className={remindAt ? "!bg-[var(--blush)] !text-black" : ""} onClick={() => setRemOpen(true)}><Bell size={20} /></IconButton>
        {hasContent ? (
          <IconButton label={editing ? "Save" : "Send"} solid onClick={send}>{editing ? <Check size={20} /> : <Send size={20} />}</IconButton>
        ) : (
          <IconButton label={listening ? "Stop dictation" : "Dictate"} aria-pressed={listening} solid={listening} onClick={toggleMic} className={listening ? "!bg-[var(--danger)] !text-white pulse-ring" : ""}><Mic size={20} /></IconButton>
        )}
      </div>
      <ReminderSheet open={remOpen} onClose={() => setRemOpen(false)} onPick={(date, repeat) => setRemindAt({ date, repeat })} />
    </section>
  );
}
