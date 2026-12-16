"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Archive, Copy, CornerUpLeft, KanbanSquare, LayoutGrid, Bell, MessageCircle, Palette, Pencil, Pin, PinOff, Share2, Tag as TagIcon, Trash2, CheckSquare } from "lucide-react";
import { archiveItem, boardColumns, messageToCard, softDelete, useApp } from "@/lib/store";
import { extractEntitiesAndTags } from "@/lib/nlp";
import type { Message } from "@/lib/types";
import { ActionList, ColorPicker, Sheet } from "@/components/ui";
import { ReminderSheet } from "@/components/ReminderSheet";
import { ShareSheet } from "@/components/ShareSheet";
import { say } from "@/copy/pip";

export function convertWithToast(m: Message, boardId: string | null, columnId: string | null) {
  const { settings, openCard } = useApp.getState();
  const card = messageToCard(m, boardId, columnId);
  toast(say("card", settings.chatter) || "Card created", { action: { label: "View", onClick: () => openCard(card.id) } });
  return card;
}

export function defaultTarget(): { boardId: string | null; columnId: string | null } {
  const { settings, data } = useApp.getState();
  const b = data.boards.find((x) => x.id === settings.defaultBoardId && !x.deletedAt && !x.archived);
  if (!b) return { boardId: null, columnId: null };
  return { boardId: b.id, columnId: boardColumns(b.id)[0]?.id ?? null };
}

export function MessageMenu({ m, onClose, onReply, onEdit, onThread }: { m: Message | null; onClose: () => void; onReply: (m: Message) => void; onEdit: (m: Message) => void; onThread?: (m: Message) => void }) {
  const { update, setSelecting, toggleSelected, data } = useApp();
  const [view, setView] = useState<"main" | "color" | "board">("main");
  const [rem, setRem] = useState(false);
  const [share, setShare] = useState(false);
  const close = () => { setView("main"); onClose(); };
  const boards = data.boards.filter((b) => !b.deletedAt && !b.archived);
  const existingRem = m ? data.reminders.find((r) => r.refType === "message" && r.refId === m.id && !r.done) : undefined;

  return (
    <>
      <Sheet open={!!m && !rem && !share} onClose={close} title={view === "color" ? "Color" : view === "board" ? "Add to board" : "Message"}>
        {m && view === "main" && (
          <ActionList items={[
            { icon: <CornerUpLeft size={18} />, label: "Reply", onClick: () => { onReply(m); close(); } },
            ...(onThread ? [{ icon: <MessageCircle size={18} />, label: "Thread", onClick: () => { onThread(m); close(); } }] : []),
            { icon: <Pencil size={18} />, label: "Edit", onClick: () => { onEdit(m); close(); } },
            { icon: m.pinned ? <PinOff size={18} /> : <Pin size={18} />, label: m.pinned ? "Unpin" : "Pin", onClick: () => { update("messages", m.id, { pinned: !m.pinned }); close(); } },
            { icon: <Copy size={18} />, label: "Copy", onClick: async () => { await navigator.clipboard?.writeText(m.body || m.checklist.map((c) => c.text).join("\n")); toast("Copied"); close(); } },
            { icon: <LayoutGrid size={18} />, label: m.cardId ? "Convert again" : "Convert to card", onClick: () => { const t = defaultTarget(); convertWithToast(m, t.boardId, t.columnId); close(); } },
            { icon: <KanbanSquare size={18} />, label: "Add to board…", onClick: () => setView("board") },
            { icon: <Bell size={18} />, label: existingRem ? "Edit reminder" : "Reminder", onClick: () => setRem(true) },
            { icon: <TagIcon size={18} />, label: "Auto-tag", onClick: async () => {
              const res = await extractEntitiesAndTags(m.body);
              const nextTags = [...new Set([...m.tags, ...res.suggestedTags])];
              if (nextTags.length === m.tags.length) { toast("No new tags found"); } else { update("messages", m.id, { tags: nextTags }); toast(`Tagged: ${nextTags.map((t) => `#${t}`).join(" ")}`); }
              close();
            } },
            { icon: <Palette size={18} />, label: "Color", onClick: () => setView("color") },
            { icon: <Share2 size={18} />, label: "Share", onClick: () => setShare(true) },
            { icon: <CheckSquare size={18} />, label: "Select", onClick: () => { setSelecting(true); toggleSelected(m.id); close(); } },
            { icon: <Archive size={18} />, label: "Archive", onClick: () => { archiveItem("messages", m.id); close(); } },
            { icon: <Trash2 size={18} />, label: "Delete", danger: true, onClick: () => { softDelete("messages", m.id); close(); } },
          ]} />
        )}
        {m && view === "color" && <ColorPicker value={m.color} onChange={(c) => { update("messages", m.id, { color: c }); close(); }} />}
        {m && view === "board" && (
          <div className="flex flex-col gap-3">
            {boards.length === 0 && <p className="text-ink2">No boards yet. Create one from the Boards tab.</p>}
            {boards.map((b) => (
              <div key={b.id} className={`rounded-[24px] p-3 s-${b.color}`}>
                <p className="mb-2 font-extrabold">{b.name}</p>
                <div className="flex flex-wrap gap-2">
                  {boardColumns(b.id).map((c) => (
                    <button key={c.id} className={`chip c-${c.color}`} onClick={() => { convertWithToast(m, b.id, c.id); close(); }}>{c.name}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Sheet>
      {m && <ReminderSheet open={rem} onClose={() => { setRem(false); close(); }} title={m.body || m.checklist[0]?.text || "Reminder"} refType="message" refId={m.id} editingReminder={existingRem ?? null} />}
      {m && <ShareSheet open={share} onClose={() => { setShare(false); close(); }} body={m.body || m.checklist.map((c) => `${c.done ? "✓" : "○"} ${c.text}`).join("\n")} />}
    </>
  );
}
