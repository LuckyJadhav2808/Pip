"use client";
import { useRef, useState } from "react";
import { motion, type PanInfo } from "motion/react";
import { format } from "date-fns";
import { Bell, CheckCircle2, CornerUpLeft, Archive, Pin, LayoutGrid, FileText } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/store";
import type { Message } from "@/lib/types";
import { Checkbox } from "@/components/ui";
import { Linkify } from "@/components/Markdown";
import { MediaImage } from "@/components/MediaImage";
import { Lightbox } from "@/components/Lightbox";
import { loadMediaUrl } from "@/data/media";
import { cn, download, haptic } from "@/lib/utils";

type Props = {
  m: Message;
  onMenu: (m: Message) => void;
  onReply: (m: Message) => void;
  onArchive: (m: Message) => void;
  onHighlight?: boolean;
};

export function Bubble({ m, onMenu, onReply, onArchive }: Props) {
  const { data, settings, update, selecting, selected, toggleSelected, openCard, profileId } = useApp();
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const fired = useRef(false);
  const reminder = data.reminders.find((r) => r.refType === "message" && r.refId === m.id && !r.done);
  const card = m.cardId ? data.cards.find((c) => c.id === m.cardId && !c.deletedAt) : undefined;
  const quote = m.replyTo ? data.messages.find((x) => x.id === m.replyTo) : undefined;
  const isSel = selected.includes(m.id);
  const tilt = ((m.id.charCodeAt(1) + m.id.charCodeAt(2)) % 5) - 2;

  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const down = (e: React.PointerEvent) => {
    fired.current = false;
    start.current = { x: e.clientX, y: e.clientY };
    clear();
    timer.current = setTimeout(() => { fired.current = true; haptic("medium"); onMenu(m); }, 480);
  };
  const move = (e: React.PointerEvent) => {
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) clear();
  };
  const dragEnd = (_: unknown, i: PanInfo) => {
    if (i.offset.x > 70) { haptic("light"); onReply(m); }
    else if (i.offset.x < -90) onArchive(m);
  };

  const tapped = () => {
    if (fired.current) return;
    if (selecting) toggleSelected(m.id);
  };

  return (
    <motion.div
      id={`msg-${m.id}`}
      layout="position"
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 380, damping: 28 }}
      className={cn("relative flex items-end justify-end gap-2", settings.noteStyle === "sticky" && "note-sticky")}
      style={{ ["--tilt" as string]: `${tilt}deg` }}
    >
      {selecting && <span className="mb-2 mr-auto"><Checkbox checked={isSel} onChange={() => toggleSelected(m.id)} label="Select message" /></span>}
      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center text-ink3" aria-hidden><CornerUpLeft size={18} /></div>
      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center text-ink3" aria-hidden><Archive size={18} /></div>
      <motion.div
        drag={selecting ? false : "x"} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.35} dragSnapToOrigin
        onDragStart={clear} onDragEnd={dragEnd}
        className="flex max-w-[86%] justify-end"
        style={{ touchAction: "pan-y" }}
      >
        <div
          role="button" tabIndex={0} aria-description="Press and hold or Enter for actions"
          onPointerDown={down} onPointerMove={move} onPointerUp={clear} onPointerCancel={clear} onClick={tapped}
          onContextMenu={(e) => { e.preventDefault(); clear(); onMenu(m); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (selecting) toggleSelected(m.id); else onMenu(m); } }}
          className={cn("bubble select-none text-left", `c-${m.color}`, isSel && "ring-4 ring-[var(--ink)]")}
          style={{ WebkitTouchCallout: "none", maxWidth: "100%" }}
        >
          {m.pinned && <Pin size={12} className="mb-1 inline-block opacity-70" aria-label="Pinned" />}
          {quote && <p className="mb-1.5 line-clamp-2 rounded-xl bg-black/10 px-2 py-1 text-xs font-bold">{quote.body || "Checklist"}</p>}
          {m.images.length > 0 && (
            <div className={cn("mb-1.5 grid gap-1", m.images.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
              {m.images.slice(0, 4).map((src, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`View photo ${i + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIdx(i);
                  }}
                  className="overflow-hidden rounded-2xl p-0"
                >
                  <MediaImage src={src} alt={`Photo ${i + 1}`} className="aspect-[4/3] w-full rounded-2xl object-cover" draggable={false} />
                </button>
              ))}
            </div>
          )}
          {(m.files?.length ?? 0) > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {m.files!.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    const url = await loadMediaUrl(profileId, f.ref, false);
                    if (!url) {
                      toast.error("File unavailable");
                      return;
                    }
                    download(url, f.name);
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-xl bg-black/10 px-2.5 py-1 text-xs font-bold"
                >
                  <FileText size={13} />
                  <span className="max-w-[160px] truncate">{f.name}</span>
                </button>
              ))}
            </div>
          )}
          {m.kind === "checklist" ? (
            <ul className="-my-1 min-w-[190px]">
              {m.checklist.map((it) => (
                <li key={it.id} className="flex items-center">
                  <Checkbox checked={it.done} label={it.text} onChange={(v) => update("messages", m.id, { checklist: m.checklist.map((x) => (x.id === it.id ? { ...x, done: v } : x)) })} />
                  <span className={cn("font-semibold", it.done && "line-through opacity-55")}>{it.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            m.body && (
              <p className="whitespace-pre-wrap font-semibold">
                <Linkify
                  text={m.body}
                  onWikiLink={(title) => {
                    const target = data.cards.find((c) => !c.deletedAt && c.title.trim().toLowerCase() === title.toLowerCase());
                    if (target) openCard(target.id);
                    else toast(`No card named "${title}"`);
                  }}
                />
              </p>
            )
          )}
          <div className="mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-[0.72rem] font-bold opacity-75">
            {reminder && <span className="inline-flex items-center gap-1"><Bell size={11} />{format(new Date(reminder.remindAt), "MMM d, h:mm a")}</span>}
            {card && (
              <button className="inline-flex min-h-6 items-center gap-1 rounded-full bg-black/10 px-2 font-extrabold" onClick={(e) => { e.stopPropagation(); openCard(card.id); }} aria-label="Open linked card">
                {card.doneAt ? <CheckCircle2 size={11} /> : <LayoutGrid size={11} />} Card
              </button>
            )}
            <span>{format(new Date(m.createdAt), "h:mm a")}</span>
          </div>
        </div>
      </motion.div>
      <Lightbox
        images={m.images}
        index={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onChangeIndex={setLightboxIdx}
        onDelete={(idx) => update("messages", m.id, { images: m.images.filter((_, j) => j !== idx) })}
      />
    </motion.div>
  );
}
