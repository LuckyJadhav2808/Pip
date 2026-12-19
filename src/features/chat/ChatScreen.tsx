import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { format, isSameDay } from "date-fns";
import { toast } from "sonner";
import { Archive, ArrowDown, Inbox, LayoutGrid, Layers, Menu, Search, Sparkles, Trash2, X, Pin } from "lucide-react";
import { archiveItem, appendPosition, newCard, useApp } from "@/lib/store";
import { Sky } from "@/components/Sky";
import { MyPip } from "@/components/Pip";
import { Chip, EmptyState, IconButton } from "@/components/ui";
import { dayLabel, greeting, nowIso, uid } from "@/lib/utils";
import { messageText, miniSearchRank, smartRank } from "@/lib/smart";
import { detectHabitNudge } from "@/lib/habits";
import type { Message } from "@/lib/types";
import { Bubble } from "./Bubble";
import { Composer } from "./Composer";
import { MessageMenu, convertWithToast, defaultTarget } from "./MessageMenu";
import { Drawer, TidySheet } from "./Extras";
import { ThreadSheet } from "@/components/ThreadSheet";
import { say } from "@/copy/pip";

const FILTERS = ["all", "inbox", "photos", "lists", "reminders", "pinned"] as const;

export function ChatScreen() {
  const { data, settings, selecting, selected, clearSelection, update, add, openCard } = useApp();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatQuery, setChatQuery] = useState("");
  const [menu, setMenu] = useState<Message | null>(null);
  const [reply, setReply] = useState<Message | null>(null);
  const [edit, setEdit] = useState<Message | null>(null);
  const [threadParent, setThreadParent] = useState<Message | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [tidy, setTidy] = useState(false);
  const [dateJumpOpen, setDateJumpOpen] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(80);
  const [dismissedNudge, setDismissedNudge] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);

  const habitNudge = useMemo(
    () => (settings.smart && settings.smartReminders ? detectHabitNudge(data.messages, data.reminders) : null),
    [data.messages, data.reminders, settings.smart, settings.smartReminders],
  );

  const all = useMemo(
    () => data.messages.filter((m) => !m.deletedAt && !m.archived && !m.replyTo).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [data.messages],
  );
  const remindedIds = useMemo(() => new Set(data.reminders.filter((r) => !r.done && r.refType === "message").map((r) => r.refId)), [data.reminders]);
  const list = useMemo(() => {
    const base = all.filter((m) =>
      filter === "all"
        ? true
        : filter === "inbox"
          ? !m.cardId && !m.pinned
          : filter === "photos"
            ? m.images.length > 0
            : filter === "lists"
              ? m.kind === "checklist"
              : filter === "pinned"
                ? m.pinned
                : remindedIds.has(m.id),
    );
    const q = chatQuery.trim();
    if (!q) return base;
    const ranked = settings.smart
      ? [
          ...miniSearchRank(
            q,
            base.map((m) => ({ id: m.id, text: messageText(m) })),
          ),
          ...smartRank(
            q,
            base.map((m) => ({ id: m.id, text: messageText(m) })),
          ),
        ]
      : [];
    const hitIds = new Set(ranked.map((r) => r.item.id));
    return base.filter((m) => hitIds.has(m.id) || messageText(m).toLowerCase().includes(q.toLowerCase()));
  }, [all, filter, remindedIds, chatQuery, settings.smart]);
  const pinned = all.filter((m) => m.pinned);
  const loose = all.filter((m) => !m.cardId && !m.pinned).length;
  const remindedCount = useMemo(() => all.filter((m) => remindedIds.has(m.id)).length, [all, remindedIds]);

  const { replyCountByParent, msgById, reminderByMsgId, cardById } = useMemo(() => {
    const replies = new Map<string, number>();
    const msgs = new Map<string, Message>();
    for (const m of data.messages) {
      msgs.set(m.id, m);
      if (!m.deletedAt && m.replyTo) replies.set(m.replyTo, (replies.get(m.replyTo) ?? 0) + 1);
    }
    const rems = new Map<string, (typeof data.reminders)[number]>();
    for (const r of data.reminders) {
      if (r.refType === "message" && r.refId && !r.done && !rems.has(r.refId)) rems.set(r.refId, r);
    }
    const cards = new Map<string, (typeof data.cards)[number]>();
    for (const c of data.cards) {
      if (!c.deletedAt) cards.set(c.id, c);
    }
    return { replyCountByParent: replies, msgById: msgs, reminderByMsgId: rems, cardById: cards };
  }, [data]);

  const hiddenCount = !chatQuery.trim() && list.length > visibleLimit ? list.length - visibleLimit : 0;
  const visibleList = hiddenCount > 0 ? list.slice(hiddenCount) : list;

  const jumpDays = useMemo(() => {
    const seen = new Map<string, { id: string; label: string }>();
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      const key = m.createdAt.slice(0, 10);
      if (!seen.has(key)) seen.set(key, { id: m.id, label: `${dayLabel(m.createdAt)} · ${format(new Date(m.createdAt), "MMM d")}` });
    }
    return [...seen.values()];
  }, [list]);

  // auto-archive done cards
  useEffect(() => {
    if (!settings.autoArchiveDays) return;
    const cutoff = Date.now() - settings.autoArchiveDays * 86400000;
    data.cards.forEach((c) => { if (c.doneAt && !c.archived && !c.deletedAt && new Date(c.doneAt).getTime() < cutoff) update("cards", c.id, { archived: true }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.autoArchiveDays]);

  const last = list[list.length - 1]?.id;
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [last, filter]);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("m");
    if (id) {
      const idx = list.findIndex((m) => m.id === id);
      if (idx !== -1 && list.length - idx > visibleLimit) setVisibleLimit(list.length - idx + 10);
      setTimeout(() => document.getElementById(`msg-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 400);
    }
  }, [list, visibleLimit]);
  useEffect(() => {
    const on = () => setAtBottom(window.innerHeight + window.scrollY >= document.body.scrollHeight - 240);
    window.addEventListener("scroll", on, { passive: true });
    on();
    return () => window.removeEventListener("scroll", on);
  }, []);

  const virtualize = visibleList.length > 60;
  const virtualizer = useWindowVirtualizer({
    count: virtualize ? visibleList.length : 0,
    estimateSize: () => 88,
    overscan: 10,
  });

  const sel = selected.map((id) => all.find((m) => m.id === id)).filter((m): m is Message => !!m);
  const makeOne = () => {
    if (!sel.length) return;
    const t = defaultTarget();
    const first = sel[0];
    const card = newCard({
      title: (first.body || first.checklist[0]?.text || "Notes").split("\n")[0].slice(0, 48),
      body: sel.map((m) => m.body).filter(Boolean).join("\n\n"), checklist: sel.flatMap((m) => m.checklist), images: sel.flatMap((m) => m.images),
      tags: [...new Set(sel.flatMap((m) => m.tags))], boardId: t.boardId, columnId: t.columnId, position: appendPosition(t.columnId),
    });
    add("cards", card);
    sel.forEach((m) => update("messages", m.id, { cardId: card.id }));
    toast(say("card", settings.chatter) || "Card created", { action: { label: "View", onClick: () => openCard(card.id) } });
    clearSelection();
  };
  const makeMany = () => {
    const t = defaultTarget();
    sel.forEach((m) => convertWithToast(m, t.boardId, t.columnId));
    clearSelection();
  };
  const delSelected = () => {
    const ids = sel.map((m) => m.id);
    const now = new Date().toISOString();
    ids.forEach((id) => update("messages", id, { deletedAt: now }));
    toast(`${ids.length} deleted`, { action: { label: "Undo", onClick: () => ids.forEach((id) => update("messages", id, { deletedAt: null })) } });
    clearSelection();
  };

  return (
    <div className="relative">
      <Sky />
      <header className="relative z-10 px-4 pt-[calc(var(--safe-t)+14px)]">
        <div className="flex items-start justify-between">
          <IconButton label="Open menu" onClick={() => setDrawer(true)}><Menu /></IconButton>
          <div className="flex gap-2">
            <Link to="/archive" className="icon-btn" aria-label="Archive"><Archive size={18} /></Link>
            <IconButton label="Search in chat" onClick={() => { setChatSearchOpen((v) => !v); if (chatSearchOpen) setChatQuery(""); }}><Search /></IconButton>
            <Link to="/search" className="icon-btn" aria-label="Global search"><Sparkles size={18} /></Link>
          </div>
        </div>
        {chatSearchOpen && (
          <div className="mt-2 flex items-center gap-2">
            <input
              type="search"
              className="input !min-h-11 flex-1"
              placeholder="Search messages in chat…"
              value={chatQuery}
              onChange={(e) => setChatQuery(e.target.value)}
              aria-label="Search in chat"
              autoFocus
            />
            {chatQuery && (
              <IconButton label="Clear chat search" onClick={() => setChatQuery("")}><X size={16} /></IconButton>
            )}
          </div>
        )}
        <div className="mt-3 flex items-end justify-between">
          <div>
            <p className="overline" style={{ color: "var(--ink-2)" }}>Chat</p>
            <h1 className="h-display">{greeting(settings.nickname)}</h1>
          </div>
          <MyPip size={72} mood={all.length ? "happy" : "sleepy"} className="-mb-2" />
        </div>
        <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filter messages">
          {FILTERS.map((f) => (
            <Chip key={f} on={filter === f} onClick={() => setFilter(f)} icon={f === "inbox" ? <Inbox size={13} /> : undefined}>
              {f === "all" ? "All" : f === "inbox" ? `Inbox${loose ? ` (${loose})` : ""}` : f === "reminders" ? `Reminders${remindedCount ? ` (${remindedCount})` : ""}` : f[0].toUpperCase() + f.slice(1)}
            </Chip>
          ))}
          {settings.smart && settings.smartTidy && loose >= 3 && <Chip color="lime" onClick={() => setTidy(true)} icon={<Sparkles size={14} />}>Tidy up</Chip>}
        </div>
      </header>

      {pinned.length > 0 && filter !== "pinned" && (
        <div className="no-scrollbar relative z-10 mt-3 flex gap-2 overflow-x-auto px-4" aria-label="Pinned">
          {pinned.map((m) => (
            <button key={m.id} onClick={() => setMenu(m)} className={`flex min-h-11 max-w-[220px] flex-none items-center gap-1.5 rounded-full px-3 text-sm font-bold c-${m.color}`} style={{ boxShadow: "var(--shadow)" }}>
              <Pin size={12} /><span className="truncate">{m.body || "Checklist"}</span>
            </button>
          ))}
        </div>
      )}

      <main ref={listRef} className="relative z-10 flex flex-col gap-2.5 px-4 pb-64 pt-4" aria-live="polite">
        {habitNudge && dismissedNudge !== habitNudge.id && (
          <div className="surface flex flex-col gap-2 p-3 s-butter">
            <p className="text-sm font-extrabold">{habitNudge.message}</p>
            <div className="flex gap-2">
              <button
                type="button"
                className="chip c-none"
                onClick={() => {
                  const now = nowIso();
                  add("reminders", {
                    id: uid(),
                    title: `Weekly #${habitNudge.tag}`,
                    remindAt: habitNudge.suggestedDate.toISOString(),
                    repeat: "weekly",
                    done: false,
                    refType: null,
                    refId: null,
                    createdAt: now,
                    updatedAt: now,
                  });
                  setDismissedNudge(habitNudge.id);
                  toast(`Weekly #${habitNudge.tag} reminder set`);
                }}
              >
                Set weekly
              </button>
              <button type="button" className="chip" onClick={() => setDismissedNudge(habitNudge.id)}>
                Dismiss
              </button>
            </div>
          </div>
        )}
        {hiddenCount > 0 && (
          <div className="flex justify-center pb-1">
            <Chip onClick={() => setVisibleLimit((v) => v + 100)}>
              Show older ({hiddenCount} more)
            </Chip>
          </div>
        )}
        {visibleList.length === 0 && (
          filter === "inbox" && !chatQuery ? (
            <EmptyState mood="party" title="Inbox zero!" body="Everything is sorted into cards or archived. Nice work!" />
          ) : (
            <EmptyState mood="sleepy" title={filter === "all" && !chatQuery ? "Nothing yet" : "No matches"} body={filter === "all" && !chatQuery ? say("emptyChat", settings.chatter) : "Try another filter or search."} />
          )
        )}
        {virtualize ? (
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative", width: "100%" }}>
            {virtualizer.getVirtualItems().map((v) => {
              const m = visibleList[v.index];
              const showDay = v.index === 0 || !isSameDay(new Date(visibleList[v.index - 1].createdAt), new Date(m.createdAt));
              return (
                <div
                  key={m.id}
                  data-index={v.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${v.start}px)`,
                  }}
                  className="pb-2.5"
                >
                  {showDay && (
                    <button type="button" onClick={() => setDateJumpOpen(true)} className="overline w-full py-2 text-center hover:underline">
                      {dayLabel(m.createdAt)} · {format(new Date(m.createdAt), "MMM d")}
                    </button>
                  )}
                  <Bubble
                    m={m}
                    onMenu={setMenu}
                    onReply={(x) => { setReply(x); setEdit(null); }}
                    onThread={setThreadParent}
                    onArchive={(x) => archiveItem("messages", x.id)}
                    preReplyCount={replyCountByParent.get(m.id) ?? 0}
                    preReminder={reminderByMsgId.get(m.id) ?? null}
                    preCard={m.cardId ? (cardById.get(m.cardId) ?? null) : null}
                    preQuote={m.replyTo ? (msgById.get(m.replyTo) ?? null) : null}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          visibleList.map((m, i) => (
            <Fragment key={m.id}>
              {(i === 0 || !isSameDay(new Date(visibleList[i - 1].createdAt), new Date(m.createdAt))) && (
                <button type="button" onClick={() => setDateJumpOpen(true)} className="overline w-full py-2 text-center hover:underline">
                  {dayLabel(m.createdAt)} · {format(new Date(m.createdAt), "MMM d")}
                </button>
              )}
              <Bubble
                m={m}
                onMenu={setMenu}
                onReply={(x) => { setReply(x); setEdit(null); }}
                onThread={setThreadParent}
                onArchive={(x) => archiveItem("messages", x.id)}
                preReplyCount={replyCountByParent.get(m.id) ?? 0}
                preReminder={reminderByMsgId.get(m.id) ?? null}
                preCard={m.cardId ? (cardById.get(m.cardId) ?? null) : null}
                preQuote={m.replyTo ? (msgById.get(m.replyTo) ?? null) : null}
              />
            </Fragment>
          ))
        )}
        <div ref={endRef} className="scroll-mb-64" />
      </main>

      {!atBottom && !selecting && (
        <button className="chip c-none fixed left-1/2 z-30 -translate-x-1/2 shadow-[var(--shadow)]" style={{ bottom: "calc(170px + var(--safe-b))" }} onClick={() => endRef.current?.scrollIntoView({ behavior: "smooth" })}>
          <ArrowDown size={14} /> Latest
        </button>
      )}

      {selecting ? (
        <div className="fixed left-1/2 z-30 w-[min(100%,560px)] -translate-x-1/2 px-3" style={{ bottom: "calc(92px + var(--safe-b))" }}>
          <div className="flex items-center gap-2 rounded-[30px] bg-[var(--ink)] p-2 text-[var(--on-ink)] shadow-[var(--shadow)]" role="toolbar" aria-label="Selection actions">
            <IconButton label="Cancel selection" onClick={clearSelection} className="!bg-white/15 !text-[inherit]"><X /></IconButton>
            <span className="flex-1 pl-1 text-sm font-extrabold">{sel.length} selected</span>
            <IconButton label="Make one card" onClick={makeOne} disabled={!sel.length} className="!bg-white/15 !text-[inherit]"><Layers size={20} /></IconButton>
            <IconButton label="Make separate cards" onClick={makeMany} disabled={!sel.length} className="!bg-white/15 !text-[inherit]"><LayoutGrid size={20} /></IconButton>
            <IconButton label="Delete selected" onClick={delSelected} disabled={!sel.length} className="!bg-[var(--blush)] !text-black"><Trash2 size={20} /></IconButton>
          </div>
        </div>
      ) : (
        <Composer editing={edit} replyTo={reply} onDone={() => { setEdit(null); setReply(null); }} />
      )}

      <MessageMenu m={menu} onClose={() => setMenu(null)} onReply={(m) => { setReply(m); setEdit(null); }} onEdit={(m) => { setEdit(m); setReply(null); }} onThread={(m) => setThreadParent(m)} />
      <ThreadSheet parent={threadParent} onClose={() => setThreadParent(null)} />
      <Drawer open={drawer} onClose={() => setDrawer(false)} />
      <TidySheet open={tidy} onClose={() => setTidy(false)} />
      {dateJumpOpen && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-4 sm:place-items-center" onClick={() => setDateJumpOpen(false)}>
          <div className="max-h-[60dvh] w-full max-w-[420px] overflow-y-auto rounded-[28px] bg-[var(--paper)] p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="h2">Jump to day</p>
              <IconButton label="Close" onClick={() => setDateJumpOpen(false)}><X size={16} /></IconButton>
            </div>
            <div className="flex flex-wrap gap-2">
              {jumpDays.map((d) => (
                <Chip
                  key={d.id}
                  onClick={() => {
                    const idx = list.findIndex((x) => x.id === d.id);
                    if (idx !== -1 && list.length - idx > visibleLimit) setVisibleLimit(list.length - idx + 10);
                    setDateJumpOpen(false);
                    setTimeout(() => document.getElementById(`msg-${d.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
                  }}
                >
                  {d.label}
                </Chip>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
