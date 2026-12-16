"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, type PanInfo } from "motion/react";
import { format } from "date-fns";
import { Bell, BookmarkPlus, CheckCircle2, CornerUpLeft, Archive, ExternalLink, MessageCircle, Pin, LayoutGrid, FileText, Tag as TagIcon } from "lucide-react";
import { toast } from "sonner";
import { appendPosition, ensureBoardByName, newCard, useApp } from "@/lib/store";
import { classifyUrl, extractUrls, fetchOptInLinkPreview, type LinkPreview } from "@/lib/links";
import { classifySaveBox } from "@/lib/collections";
import { extractEntitiesAndTags } from "@/lib/nlp";
import { defaultTarget } from "./MessageMenu";
import { ReminderSheet } from "@/components/ReminderSheet";
import type { Message } from "@/lib/types";
import { Checkbox } from "@/components/ui";
import { Linkify } from "@/components/Markdown";
import { MediaImage } from "@/components/MediaImage";
import { Lightbox } from "@/components/Lightbox";
import { loadMediaUrl } from "@/data/media";
import { cn, download, haptic, nowIso, uid } from "@/lib/utils";

type Props = {
  m: Message;
  onMenu: (m: Message) => void;
  onReply: (m: Message) => void;
  onThread?: (m: Message) => void;
  onArchive: (m: Message) => void;
  onHighlight?: boolean;
};

export function Bubble({ m, onMenu, onReply, onThread, onArchive }: Props) {
  const { data, settings, add, update, selecting, selected, toggleSelected, openCard, profileId } = useApp();
  const replyCount = useMemo(() => data.messages.filter((x) => !x.deletedAt && x.replyTo === m.id).length, [data.messages, m.id]);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [remOpen, setRemOpen] = useState(false);
  const [swipeDir, setSwipeDir] = useState<"left" | "right" | null>(null);
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const primaryLink = useMemo(() => {
    const urls = m.body ? extractUrls(m.body) : [];
    return urls.length > 0 ? classifyUrl(urls[0]) : null;
  }, [m.body]);

  useEffect(() => {
    let alive = true;
    if (!primaryLink || !settings.linkPreviews) {
      setPreview(null);
      return;
    }
    void fetchOptInLinkPreview(primaryLink.url, settings.linkPreviews).then((p) => {
      if (alive) setPreview(p);
    });
    return () => {
      alive = false;
    };
  }, [primaryLink, settings.linkPreviews]);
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
    setSwipeDir(null);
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
      <div className={cn("pointer-events-none absolute inset-y-0 left-0 flex items-center text-ink3 transition-opacity", swipeDir === "right" ? "opacity-100" : "opacity-0")} aria-hidden><CornerUpLeft size={18} /></div>
      <div className={cn("pointer-events-none absolute inset-y-0 right-0 flex items-center text-ink3 transition-opacity", swipeDir === "left" ? "opacity-100" : "opacity-0")} aria-hidden><Archive size={18} /></div>
      <motion.div
        drag={selecting ? false : "x"} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.35} dragSnapToOrigin
        onDragStart={clear}
        onDrag={(_, info) => {
          if (info.offset.x > 16) setSwipeDir("right");
          else if (info.offset.x < -16) setSwipeDir("left");
          else setSwipeDir(null);
        }}
        onDragEnd={dragEnd}
        className="flex max-w-[86%] flex-col items-end gap-1"
        style={{ touchAction: "pan-y" }}
      >
        <div
          role="group" aria-label="Message" aria-description="Press and hold or Enter for actions"
          onPointerDown={down} onPointerMove={move} onPointerUp={clear} onPointerCancel={clear} onClick={tapped}
          onContextMenu={(e) => { e.preventDefault(); clear(); onMenu(m); }}
          onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) { e.preventDefault(); if (selecting) toggleSelected(m.id); else onMenu(m); } }}
          className={cn("bubble select-none text-left !max-w-full", `c-${m.color}`, isSel && "ring-4 ring-[var(--ink)]")}
          style={{ WebkitTouchCallout: "none" }}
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
          {primaryLink && (
            <div className="mt-2 rounded-2xl bg-black/8 p-2.5 text-left">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className={cn("chip !min-h-6 !px-2 !py-0.5 text-[11px]", `c-${primaryLink.badgeColor}`)}>
                  {primaryLink.label}
                </span>
                <span className="truncate text-[11px] font-bold opacity-70">{primaryLink.domain}</span>
              </div>
              {preview && (
                <div className="mb-2 flex items-center gap-2">
                  {preview.thumbnailUrl && (
                    <img src={preview.thumbnailUrl} alt="" loading="lazy" className="h-12 w-16 flex-none rounded-lg object-cover" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-extrabold">{preview.title}</p>
                    {preview.author && <p className="truncate text-[11px] opacity-75">{preview.author}</p>}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    window.open(primaryLink.url, "_blank", "noopener,noreferrer");
                  }}
                  className="inline-flex min-h-7 items-center gap-1 rounded-full bg-black/10 px-2.5 text-xs font-extrabold"
                >
                  <ExternalLink size={12} /> {primaryLink.openLabel}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const when = new Date(Date.now() + 2 * 3600_000);
                    const now = nowIso();
                    add("reminders", {
                      id: uid(),
                      title: `${primaryLink.label}: ${preview?.title || primaryLink.domain}`,
                      remindAt: when.toISOString(),
                      repeat: "none",
                      done: false,
                      refType: "message",
                      refId: m.id,
                      createdAt: now,
                      updatedAt: now,
                    });
                    toast(`Watch reminder set for ${format(when, "h:mm a")}`);
                  }}
                  className="inline-flex min-h-7 items-center gap-1 rounded-full bg-black/10 px-2.5 text-xs font-extrabold"
                >
                  <Bell size={12} /> Remind
                </button>
                {!m.cardId && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const target = ensureBoardByName(primaryLink.suggestedBoard, primaryLink.badgeColor);
                      const c = newCard({
                        title: (preview?.title || primaryLink.label).slice(0, 60),
                        body: m.body,
                        images: m.images,
                        tags: [...new Set([...m.tags, ...primaryLink.autoTags])],
                        color: primaryLink.badgeColor,
                        boardId: target.boardId,
                        columnId: target.columnId,
                        position: appendPosition(target.columnId),
                        messageId: m.id,
                      });
                      add("cards", c);
                      update("messages", m.id, { cardId: c.id });
                      toast(`Saved to ${primaryLink.suggestedBoard}`, {
                        action: { label: "View", onClick: () => openCard(c.id) },
                      });
                    }}
                    className="inline-flex min-h-7 items-center gap-1 rounded-full bg-black/10 px-2.5 text-xs font-extrabold"
                  >
                    <BookmarkPlus size={12} /> {primaryLink.suggestedBoard}
                  </button>
                )}
              </div>
            </div>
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
        {!selecting && (
          <div className="flex flex-wrap items-center justify-end gap-1 px-1">
            {onThread && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onThread(m);
                }}
                className="inline-flex min-h-6 items-center gap-1 rounded-full bg-[var(--paper)] px-2 text-[11px] font-bold text-[var(--ink-2)] shadow-sm"
              >
                <MessageCircle size={10} /> {replyCount > 0 ? `${replyCount} repl${replyCount === 1 ? "y" : "ies"}` : "Thread"}
              </button>
            )}
            {!primaryLink && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRemOpen(true);
                  }}
                  className="inline-flex min-h-6 items-center gap-1 rounded-full bg-[var(--paper)] px-2 text-[11px] font-bold text-[var(--ink-2)] shadow-sm"
                >
                  <Bell size={10} /> Remind
                </button>
            {!m.cardId && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const box = settings.smart && settings.autoCollections ? classifySaveBox(m.body) : null;
                  const target = box ? ensureBoardByName(box.boardName, box.color) : defaultTarget();
                  const c = newCard({
                    title: (m.body || m.checklist[0]?.text || "Note").split("\n")[0].slice(0, 48),
                    body: m.body,
                    checklist: m.checklist,
                    images: m.images,
                    files: m.files,
                    tags: box ? [...new Set([...m.tags, box.tag])] : m.tags,
                    color: box ? box.color : m.color,
                    boardId: target.boardId,
                    columnId: target.columnId,
                    position: appendPosition(target.columnId),
                    messageId: m.id,
                  });
                  add("cards", c);
                  update("messages", m.id, { cardId: c.id });
                  toast(box ? `Saved to ${box.boardName}` : "Card created", {
                    action: { label: "View", onClick: () => openCard(c.id) },
                  });
                }}
                className="inline-flex min-h-6 items-center gap-1 rounded-full bg-[var(--paper)] px-2 text-[11px] font-bold text-[var(--ink-2)] shadow-sm"
              >
                <LayoutGrid size={10} /> Make card
              </button>
            )}
            {m.body.trim().length > 3 && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  const res = await extractEntitiesAndTags(m.body);
                  const nextTags = [...new Set([...m.tags, ...res.suggestedTags])];
                  if (nextTags.length === m.tags.length) {
                    toast("No new tags found");
                    return;
                  }
                  update("messages", m.id, { tags: nextTags });
                  toast(`Tagged: ${nextTags.map((t) => `#${t}`).join(" ")}`);
                }}
                className="inline-flex min-h-6 items-center gap-1 rounded-full bg-[var(--paper)] px-2 text-[11px] font-bold text-[var(--ink-2)] shadow-sm"
              >
                <TagIcon size={10} /> Auto-tag
              </button>
            )}
              </>
            )}
          </div>
        )}
      </motion.div>
      <ReminderSheet open={remOpen} onClose={() => setRemOpen(false)} title={m.body.slice(0, 60)} refType="message" refId={m.id} />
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
