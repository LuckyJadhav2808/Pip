import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Archive, Inbox, Plus } from "lucide-react";
import { useApp } from "@/lib/store";
import { EmptyState, IconButton, Page, PageHeader, ProgressRing } from "@/components/ui";
import { NewBoardSheet } from "@/components/AppShell";
import { MyPip } from "@/components/Pip";
import { say } from "@/copy/pip";
import { cn } from "@/lib/utils";

export function BoardsScreen() {
  const { data, settings, update } = useApp();
  const [open, setOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const boards = data.boards.filter((b) => !b.deletedAt && !b.archived).sort((a, b) => a.position - b.position);
  const archived = data.boards.filter((b) => !b.deletedAt && b.archived);
  const inbox = data.cards.filter((c) => !c.boardId && !c.deletedAt && !c.archived);

  const stats = (id: string) => {
    const cs = data.cards.filter((c) => c.boardId === id && !c.deletedAt && !c.archived);
    const done = cs.filter((c) => c.doneAt).length;
    return { n: cs.length, done, p: cs.length ? done / cs.length : 0 };
  };

  return (
    <Page>
      <PageHeader title="Boards" overline="Pick up a project" right={<IconButton label="New board" solid onClick={() => setOpen(true)}><Plus /></IconButton>} />
      {boards.length === 0 && inbox.length === 0 ? (
        <EmptyState mood="thinking" title="No boards yet" body={say("emptyBoards", settings.chatter)} action={<button className="btn btn-primary" onClick={() => setOpen(true)}>New board<span className="badge"><Plus size={18} /></span></button>} />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <motion.div whileTap={{ scale: 0.97 }} className="col-span-2">
            <Link to="/boards/inbox" className="flex min-h-20 items-center gap-3 rounded-[28px] p-4 s-sky" style={{ boxShadow: "var(--shadow)" }}>
              <span className="grid h-12 w-12 place-items-center rounded-2xl c-sky"><Inbox /></span>
              <div className="flex-1"><p className="h2">Inbox</p><p className="caption">Cards without a board</p></div>
              <span className="numeral !text-4xl">{inbox.length}</span>
            </Link>
          </motion.div>
          {boards.map((b, i) => {
            const s = stats(b.id);
            return (
              <motion.div key={b.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, type: "spring", stiffness: 380, damping: 28 }} whileTap={{ scale: 0.97 }}>
                <Link to={`/boards/${b.id}`} className={cn("relative flex min-h-48 flex-col justify-between overflow-hidden p-4", `c-${b.color}`)} style={{ borderRadius: "28px 28px 28px 28px", boxShadow: "var(--shadow)", clipPath: "polygon(0 0, calc(100% - 44px) 0, 100% 44px, 100% 100%, 0 100%)" }}>
                  <div>
                    <h2 className="h2 line-clamp-2">{b.name}</h2>
                    <p className="text-sm font-bold opacity-85">{s.done}/{s.n} done</p>
                  </div>
                  <div className="flex items-end justify-between">
                    <span className="numeral">{s.n}</span>
                    <ProgressRing value={s.p} size={48} color="#111">{Math.round(s.p * 100)}</ProgressRing>
                  </div>
                  {settings.defaultBoardId === b.id && <span className="absolute right-3 top-2 text-xs font-extrabold" title="Default board">★</span>}
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}
      {archived.length > 0 && (
        <div className="mt-6">
          <button className="link-btn flex items-center gap-2" onClick={() => setShowArchived(!showArchived)} aria-expanded={showArchived}><Archive size={16} />Archived boards ({archived.length})</button>
          {showArchived && archived.map((b) => (
            <div key={b.id} className="flex min-h-12 items-center justify-between gap-2">
              <Link to={`/boards/${b.id}`} className="flex flex-1 items-center gap-2 font-bold">
                <span className={`h-3 w-3 rounded-full dot-${b.color}`} />{b.name}
              </Link>
              <button type="button" className="chip c-mint" onClick={() => update("boards", b.id, { archived: false })}>Restore</button>
            </div>
          ))}
        </div>
      )}
      <div className="mt-8 flex justify-center opacity-80"><MyPip mood="wink" size={64} /></div>
      <NewBoardSheet open={open} onClose={() => setOpen(false)} />
    </Page>
  );
}
