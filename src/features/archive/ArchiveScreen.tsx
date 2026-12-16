"use client";
import { useEffect, useState } from "react";
import { formatDistanceToNow, addDays } from "date-fns";
import { toast } from "sonner";
import { ArchiveRestore, Trash2 } from "lucide-react";
import { useApp } from "@/lib/store";
import { Button, Confirm, EmptyState, IconButton, Page, PageHeader, Segmented } from "@/components/ui";
import { say } from "@/copy/pip";
import { cn } from "@/lib/utils";

export function ArchiveScreen() {
  const { data, settings, update, remove } = useApp();
  const [tab, setTab] = useState<"archive" | "trash">("archive");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("tab") === "trash") setTab("trash"); }, []);

  const aMsgs = data.messages.filter((m) => m.archived && !m.deletedAt);
  const aCards = data.cards.filter((c) => c.archived && !c.deletedAt);
  const aBoards = data.boards.filter((b) => b.archived && !b.deletedAt);
  const tMsgs = data.messages.filter((m) => m.deletedAt);
  const tCards = data.cards.filter((c) => c.deletedAt);
  const tBoards = data.boards.filter((b) => b.deletedAt);
  const purgeIn = (d: string) => formatDistanceToNow(addDays(new Date(d), 30));

  const Row = ({ color, title, sub, onRestore, onDelete }: { color: string; title: string; sub?: string; onRestore: () => void; onDelete?: () => void }) => (
    <div className={cn("flex min-h-16 items-center gap-2 rounded-[22px] px-4 py-2", `c-${color}`)}>
      <div className="min-w-0 flex-1"><p className="truncate font-extrabold">{title || "Untitled"}</p>{sub && <p className="text-xs font-semibold opacity-70">{sub}</p>}</div>
      <IconButton label="Restore" className="!bg-black/10" onClick={() => { onRestore(); toast("Restored"); }}><ArchiveRestore size={18} /></IconButton>
      {onDelete && <IconButton label="Delete forever" className="!bg-black/10" onClick={onDelete}><Trash2 size={18} /></IconButton>}
    </div>
  );

  const emptyTrash = () => {
    tMsgs.forEach((m) => remove("messages", m.id)); tCards.forEach((c) => remove("cards", c.id)); tBoards.forEach((b) => remove("boards", b.id));
    toast("Trash emptied");
  };
  const archiveEmpty = !aMsgs.length && !aCards.length && !aBoards.length;
  const trashEmpty = !tMsgs.length && !tCards.length && !tBoards.length;

  return (
    <Page>
      <PageHeader title={tab === "archive" ? "Archive" : "Trash"} back="/" />
      <div className="mb-4"><Segmented<"archive" | "trash"> label="Archive or trash" value={tab} onChange={setTab} options={[{ value: "archive", label: "Archive" }, { value: "trash", label: "Trash" }]} /></div>
      {tab === "archive" ? (
        archiveEmpty ? <EmptyState mood="happy" title="Nothing archived" body={say("emptyArchive", settings.chatter)} /> : (
          <div className="flex flex-col gap-2">
            {aBoards.map((b) => <Row key={b.id} color={b.color} title={b.name} sub="Board" onRestore={() => update("boards", b.id, { archived: false })} />)}
            {aCards.map((c) => <Row key={c.id} color={c.color} title={c.title} sub="Card" onRestore={() => update("cards", c.id, { archived: false })} />)}
            {aMsgs.map((m) => <Row key={m.id} color={m.color === "none" ? "butter" : m.color} title={m.body || "Checklist"} sub="Message" onRestore={() => update("messages", m.id, { archived: false })} />)}
          </div>
        )
      ) : trashEmpty ? <EmptyState mood="happy" title="Trash is empty" body={say("emptyTrash", settings.chatter)} /> : (
        <div className="flex flex-col gap-2">
          <p className="caption">Items are removed for good after 30 days.</p>
          {tBoards.map((b) => <Row key={b.id} color={b.color} title={b.name} sub={`Board · gone in ${purgeIn(b.deletedAt!)}`} onRestore={() => update("boards", b.id, { deletedAt: null })} onDelete={() => remove("boards", b.id)} />)}
          {tCards.map((c) => <Row key={c.id} color={c.color} title={c.title} sub={`Card · gone in ${purgeIn(c.deletedAt!)}`} onRestore={() => update("cards", c.id, { deletedAt: null })} onDelete={() => remove("cards", c.id)} />)}
          {tMsgs.map((m) => <Row key={m.id} color={m.color === "none" ? "butter" : m.color} title={m.body || "Checklist"} sub={`Message · gone in ${purgeIn(m.deletedAt!)}`} onRestore={() => update("messages", m.id, { deletedAt: null })} onDelete={() => remove("messages", m.id)} />)}
          <Button variant="danger" arrow={false} className="mt-3" onClick={() => setConfirm(true)}>Empty trash</Button>
        </div>
      )}
      <Confirm open={confirm} onClose={() => setConfirm(false)} title="Empty trash?" body="This can't be undone." confirmLabel="Empty trash" onConfirm={emptyTrash} />
    </Page>
  );
}
