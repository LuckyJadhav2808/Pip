import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, KeyboardSensor, closestCorners, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { addDays, isBefore, format } from "date-fns";
import { toast } from "sonner";
import { Archive, CalendarDays, ImageIcon, MoveRight, MoreHorizontal, Plus, Settings2, Trash2, Star } from "lucide-react";
import { appendPosition, boardColumns, moveCardTo, newCard, softDelete, useApp } from "@/lib/store";
import type { Card, Column } from "@/lib/types";
import { Button, Checkbox, Chip, ColorPicker, EmptyState, IconButton, PageHeader, ProgressRing, Segmented, Sheet, Skeletons } from "@/components/ui";
import { MonthGrid } from "@/components/MonthGrid";
import { MediaImage } from "@/components/MediaImage";
import { between, cn, dayKey, haptic, uid, nowIso } from "@/lib/utils";

type Mode = "board" | "list" | "calendar";

export function BoardView({ boardId: propId }: { boardId?: string } = {}) {
  const params = useParams<{ id: string }>();
  const boardId = propId ?? params.id ?? "";
  const { data, ready, update, settings, setSetting, add } = useApp();
  const inbox = boardId === "inbox";
  const board = data.boards.find((b) => b.id === boardId);
  const [mode, setMode] = useState<Mode>("board");
  const [filters, setFilters] = useState<{ due: boolean; image: boolean; tag: string | null }>({ due: false, image: false, tag: null });
  const [colMenu, setColMenu] = useState<Column | null>(null);
  const [boardMenu, setBoardMenu] = useState(false);
  const [moving, setMoving] = useState<Card | null>(null);
  const [dragging, setDragging] = useState<Card | null>(null);
  const [month, setMonth] = useState(new Date());
  const [day, setDay] = useState(new Date());

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const columns = useMemo(() => (inbox ? [] : boardColumns(boardId)), [data.columns, boardId, inbox]); // eslint-disable-line react-hooks/exhaustive-deps
  const allCards = useMemo(
    () => data.cards.filter((c) => !c.deletedAt && !c.archived && (inbox ? !c.boardId : c.boardId === boardId)),
    [data.cards, boardId, inbox],
  );
  const tagList = [...new Set(allCards.flatMap((c) => c.tags))];
  const cards = allCards.filter((c) =>
    (!filters.due || (c.dueAt && isBefore(new Date(c.dueAt), addDays(new Date(), 3)) && !c.doneAt)) &&
    (!filters.image || c.images.length > 0) && (!filters.tag || c.tags.includes(filters.tag)));

  if (!ready) return <div className="p-4"><Skeletons /></div>;
  if (!inbox && (!board || board.deletedAt)) return <div className="p-4"><PageHeader title="Board" back="/boards" /><EmptyState mood="sad" title="Board not found" body="It may have been deleted." action={<Link className="btn btn-primary" to="/boards">All boards</Link>} /></div>;

  const colCards = (id: string) => cards.filter((c) => c.columnId === id).sort((a, b) => a.position - b.position);

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const id = String(e.active.id).replace("card:", "");
    const over = e.over ? String(e.over.id) : null;
    if (!over || over === e.active.id) return;
    const card = data.cards.find((c) => c.id === id);
    if (!card) return;
    haptic("medium");
    if (over.startsWith("col:")) {
      const colId = over.slice(4);
      moveCardTo(id, boardId, colId, appendPosition(colId));
    } else {
      const target = data.cards.find((c) => c.id === over.replace("card:", ""));
      if (!target || !target.columnId) return;
      const sibs = data.cards.filter((c) => c.columnId === target.columnId && c.id !== id && !c.deletedAt).sort((a, b) => a.position - b.position);
      const idx = sibs.findIndex((c) => c.id === target.id);
      moveCardTo(id, boardId, target.columnId, between(sibs[idx - 1]?.position, sibs[idx]?.position));
    }
  };

  const addCard = (col: Column | null, title: string) => {
    if (!title.trim()) return;
    add("cards", newCard({ title: title.trim(), boardId: inbox ? null : boardId, columnId: col?.id ?? null, position: appendPosition(col?.id ?? null) }));
  };

  const addColumn = () => {
    const pos = Math.max(0, ...columns.map((c) => c.position)) + 1;
    add("columns", { id: uid(), boardId, name: "New column", color: "lilac", position: pos, wipLimit: null, createdAt: nowIso(), updatedAt: nowIso() });
  };

  const marks: Record<string, Card["color"][]> = {};
  cards.forEach((c) => { if (c.dueAt) (marks[dayKey(c.dueAt)] ??= []).push(c.color); });
  const dayCards = cards.filter((c) => c.dueAt && dayKey(c.dueAt) === dayKey(day));

  return (
    <div className="pb-40">
      <div className="px-4">
        <PageHeader title={inbox ? "Inbox" : board?.name ?? ""} back="/boards" overline={inbox ? "Loose cards" : "Board"}
          right={!inbox && <IconButton label="Board settings" onClick={() => setBoardMenu(true)}><Settings2 /></IconButton>}>
          <div className="mt-3 flex items-center gap-3">
            <Segmented<Mode> label="View" value={mode} onChange={setMode} options={[{ value: "board", label: "Board" }, { value: "list", label: "List" }, { value: "calendar", label: "Calendar" }]} />
          </div>
          <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filters">
            <Chip on={filters.due} onClick={() => setFilters({ ...filters, due: !filters.due })}>Due soon</Chip>
            <Chip on={filters.image} onClick={() => setFilters({ ...filters, image: !filters.image })} icon={<ImageIcon size={14} />}>Has image</Chip>
            {tagList.map((t) => <Chip key={t} on={filters.tag === t} onClick={() => setFilters({ ...filters, tag: filters.tag === t ? null : t })}>#{t}</Chip>)}
          </div>
        </PageHeader>
      </div>

      {mode === "board" && !inbox && (
        <>
          {columns.length > 1 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2">
              {columns.map((c) => (
                <Chip key={c.id} color={c.color} onClick={() => document.getElementById(`col-${c.id}`)?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })}>
                  {c.name} ({colCards(c.id).length})
                </Chip>
              ))}
            </div>
          )}
          <DndContext sensors={sensors} collisionDetection={closestCorners} autoScroll onDragStart={(e) => { haptic("light"); setDragging(data.cards.find((c) => `card:${c.id}` === e.active.id) ?? null); }} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          <div className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 pt-2" style={{ scrollPaddingInline: 16 }}>
            {columns.map((col) => (
              <ColumnView key={col.id} col={col} cards={colCards(col.id)} onMenu={() => setColMenu(col)} onAdd={(t) => addCard(col, t)} onMove={setMoving} />
            ))}
            <button className="flex min-h-14 w-14 flex-none snap-center items-center justify-center self-start rounded-[28px] c-lilac" onClick={addColumn} aria-label="Add column"><Plus /></button>
          </div>
          <DragOverlay>{dragging && <CardTile card={dragging} overlay onMove={() => {}} />}</DragOverlay>
          </DndContext>
        </>
      )}

      {(mode === "list" || inbox) && mode !== "calendar" && (
        <div className="flex flex-col gap-4 px-4 pt-2">
          {inbox && <QuickAddRow onAdd={(t) => addCard(null, t)} />}
          {inbox ? (
            cards.length === 0 ? <EmptyState mood="happy" title="Inbox zero" body="Cards without a board land here." /> :
              cards.sort((a, b) => b.position - a.position).map((c) => <CardTile key={c.id} card={c} onMove={setMoving} flat />)
          ) : (
            columns.map((col) => (
              <section key={col.id}>
                <h2 className="mb-2 flex items-center gap-2 font-extrabold"><span className={`h-3 w-3 rounded-full dot-${col.color}`} />{col.name}<span className="caption">{colCards(col.id).length}</span></h2>
                <div className="flex flex-col gap-2">{colCards(col.id).map((c) => <CardTile key={c.id} card={c} onMove={setMoving} flat />)}</div>
              </section>
            ))
          )}
        </div>
      )}

      {mode === "calendar" && (
        <div className="flex flex-col gap-4 px-4 pt-2">
          <MonthGrid month={month} onMonth={setMonth} marks={marks} selected={day} onSelect={setDay} />
          <h2 className="h2">{format(day, "EEEE, MMM d")}</h2>
          {dayCards.length === 0 ? <p className="text-ink2">Nothing due. Set a due date in a card to see it here.</p> : dayCards.map((c) => <CardTile key={c.id} card={c} onMove={setMoving} flat />)}
        </div>
      )}

      {/* column menu */}
      <Sheet open={!!colMenu} onClose={() => setColMenu(null)} title="Column">
        {colMenu && <ColumnSettings col={colMenu} onClose={() => setColMenu(null)} />}
      </Sheet>

      {/* board settings */}
      {board && (
        <Sheet open={boardMenu} onClose={() => setBoardMenu(false)} title="Board settings">
          <div className="flex flex-col gap-4">
            <input className="input" value={board.name} onChange={(e) => update("boards", board.id, { name: e.target.value })} aria-label="Board name" />
            <div><p className="overline mb-2">Color</p><ColorPicker allowNone={false} value={board.color} onChange={(c) => update("boards", board.id, { color: c })} /></div>
            <Button variant="soft" arrow={false} onClick={() => { setSetting("defaultBoardId", board.id); toast("Default board for new cards"); }}><Star size={16} />{settings.defaultBoardId === board.id ? "Default board" : "Make default board"}</Button>
            <Button variant="soft" arrow={false} onClick={() => { update("boards", board.id, { archived: !board.archived }); setBoardMenu(false); toast(board.archived ? "Restored" : "Archived"); }}><Archive size={16} />{board.archived ? "Restore board" : "Archive board"}</Button>
            <Button variant="danger" arrow={false} onClick={() => { softDelete("boards", board.id, "Board deleted"); setBoardMenu(false); window.history.back(); }}><Trash2 size={16} />Delete board</Button>
          </div>
        </Sheet>
      )}

      {/* accessible alternative to drag */}
      <Sheet open={!!moving} onClose={() => setMoving(null)} title="Move to…">
        {moving && (
          <div className="flex flex-col gap-2">
            {data.boards.filter((b) => !b.deletedAt && !b.archived).map((b) => (
              <div key={b.id} className={`rounded-[24px] p-3 s-${b.color}`}>
                <p className="mb-2 font-extrabold">{b.name}</p>
                <div className="flex flex-wrap gap-2">
                  {boardColumns(b.id).map((c) => (
                    <button key={c.id} className={cn("chip", `c-${c.color}`)} aria-current={moving.columnId === c.id} onClick={() => { moveCardTo(moving.id, b.id, c.id); setMoving(null); toast(`Moved to ${c.name}`); }}>{c.name}</button>
                  ))}
                </div>
              </div>
            ))}
            <Button variant="soft" arrow={false} onClick={() => { moveCardTo(moving.id, null, null); setMoving(null); toast("Moved to Inbox"); }}>Inbox</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function QuickAddRow({ onAdd }: { onAdd: (t: string) => void }) {
  const [t, setT] = useState("");
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); onAdd(t); setT(""); }}>
      <input className="input" placeholder="Add a card…" value={t} onChange={(e) => setT(e.target.value)} aria-label="New card title" />
      <IconButton label="Add card" solid type="submit"><Plus /></IconButton>
    </form>
  );
}

function ColumnView({ col, cards, onMenu, onAdd, onMove }: { col: Column; cards: Card[]; onMenu: () => void; onAdd: (t: string) => void; onMove: (c: Card) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${col.id}` });
  const [adding, setAdding] = useState(false);
  const [t, setT] = useState("");
  const over = col.wipLimit !== null && cards.length > col.wipLimit;
  return (
    <section id={`col-${col.id}`} ref={setNodeRef} aria-label={`${col.name}, ${cards.length} cards`} className={cn("flex min-h-[300px] w-[82%] max-w-[340px] flex-none snap-center flex-col gap-2 rounded-[28px] p-3 transition-colors", `s-${col.color}`)} style={{ boxShadow: isOver ? "0 0 0 3px var(--ink)" : "var(--shadow)" }}>
      <div className="flex items-center gap-2 px-1">
        <span className={`h-3.5 w-3.5 rounded-full dot-${col.color}`} style={{ boxShadow: "0 0 0 1.5px rgba(17,17,17,.25)" }} />
        <h2 className="h2 flex-1 truncate">{col.name}</h2>
        <span className={cn("chip tag-chip", over ? "c-blush" : "")}>{cards.length}{col.wipLimit !== null ? `/${col.wipLimit}` : ""}</span>
        <IconButton label={`${col.name} menu`} onClick={onMenu}><MoreHorizontal size={18} /></IconButton>
      </div>
      {cards.map((c) => <DraggableTile key={c.id} card={c} onMove={onMove} />)}
      {adding ? (
        <form onSubmit={(e) => { e.preventDefault(); onAdd(t); setT(""); }} className="flex gap-2">
          <input autoFocus className="input" placeholder="Card title" value={t} onChange={(e) => setT(e.target.value)} onBlur={() => !t && setAdding(false)} aria-label="New card title" />
          <IconButton label="Add" solid type="submit"><Plus /></IconButton>
        </form>
      ) : (
        <button className="mt-auto flex min-h-12 items-center gap-2 rounded-2xl px-3 font-bold text-ink2" onClick={() => setAdding(true)}><Plus size={18} />Add card</button>
      )}
    </section>
  );
}

function DraggableTile({ card, onMove }: { card: Card; onMove: (c: Card) => void }) {
  const drag = useDraggable({ id: `card:${card.id}` });
  const drop = useDroppable({ id: `card:${card.id}` });
  return (
    <div ref={(n) => { drag.setNodeRef(n); drop.setNodeRef(n); }} {...drag.attributes} {...drag.listeners} style={{ opacity: drag.isDragging ? 0.35 : 1, touchAction: "manipulation", outline: drop.isOver ? "3px dashed var(--ink)" : "none", borderRadius: 24 }}>
      <CardTile card={card} onMove={onMove} />
    </div>
  );
}

export function CardTile({ card, onMove, overlay, flat }: { card: Card; onMove: (c: Card) => void; overlay?: boolean; flat?: boolean }) {
  const { update, openCard, settings } = useApp();
  const done = card.checklist.filter((c) => c.done).length;
  const overdue = card.dueAt && !card.doneAt && isBefore(new Date(card.dueAt), new Date());
  return (
    <article className={cn("card-note relative rounded-[24px] p-3", `c-${card.color}`, settings.noteStyle === "sticky" && "note-sticky")} style={{ boxShadow: overlay ? "0 20px 40px -12px rgba(0,0,0,.4)" : "var(--shadow)", transform: overlay ? "rotate(3deg)" : undefined }}>
      <div className="flex items-start gap-1">
        <Checkbox checked={!!card.doneAt} label={`Done: ${card.title}`} onChange={(v) => { update("cards", card.id, { doneAt: v ? nowIso() : null }); if (v) haptic("success"); }} />
        <button className="min-h-11 flex-1 text-left" onClick={() => openCard(card.id)}>
          <span className={cn("block font-extrabold leading-snug", card.doneAt && "line-through opacity-60")}>{card.title || "Untitled"}</span>
          {!flat && card.body && <span className="line-clamp-2 text-sm opacity-75">{card.body}</span>}
        </button>
        <IconButton label="Move to…" className="!h-9 !w-9 !min-w-9 !bg-black/10" onClick={() => onMove(card)}><MoveRight size={16} /></IconButton>
      </div>
      {card.images[0] && (
        <MediaImage src={card.images[0]} alt="" className="mt-2 h-24 w-full rounded-2xl object-cover" draggable={false} />
      )}
      {(card.tags.length > 0 || card.dueAt || card.checklist.length > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-1">
          {card.checklist.length > 0 && <span className="inline-flex items-center gap-1 text-xs font-extrabold"><ProgressRing value={done / card.checklist.length} size={20} stroke={4} color="#111" />{done}/{card.checklist.length}</span>}
          {card.dueAt && <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-extrabold", overdue ? "bg-[#ff6b7a] text-black" : "bg-black/10")}><CalendarDays size={12} />{format(new Date(card.dueAt), "MMM d")}</span>}
          {card.tags.map((t) => <span key={t} className="rounded-full bg-black/10 px-2 py-0.5 text-xs font-bold">#{t}</span>)}
        </div>
      )}
    </article>
  );
}

function ColumnSettings({ col, onClose }: { col: Column; onClose: () => void }) {
  const { update, data, remove } = useApp();
  const [confirm, setConfirm] = useState(false);
  const sortByDue = () => {
    const cs = data.cards.filter((c) => c.columnId === col.id && !c.deletedAt).sort((a, b) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"));
    cs.forEach((c, i) => update("cards", c.id, { position: i + 1 }));
    toast("Sorted by due date");
    onClose();
  };
  const del = () => {
    const sibs = boardColumns(col.boardId).filter((c) => c.id !== col.id);
    const dest = sibs[0];
    data.cards.filter((c) => c.columnId === col.id).forEach((c) => moveCardTo(c.id, dest ? col.boardId : null, dest?.id ?? null));
    remove("columns", col.id);
    toast(dest ? `Cards moved to ${dest.name}` : "Cards moved to Inbox");
    onClose();
  };
  return (
    <div className="flex flex-col gap-4">
      <input className="input" value={col.name} onChange={(e) => update("columns", col.id, { name: e.target.value })} aria-label="Column name" />
      <div><p className="overline mb-2">Color</p><ColorPicker allowNone={false} value={col.color} onChange={(c) => update("columns", col.id, { color: c })} /></div>
      <label className="flex items-center justify-between gap-3"><span className="font-bold">WIP limit</span>
        <input type="number" min={0} className="input !w-24 text-center" value={col.wipLimit ?? ""} placeholder="None" onChange={(e) => update("columns", col.id, { wipLimit: e.target.value ? Math.max(1, Number(e.target.value)) : null })} /></label>
      <Button variant="soft" arrow={false} onClick={sortByDue}>Sort by due date</Button>
      {confirm ? (
        <Button variant="danger" arrow={false} onClick={del}>Yes, delete column (cards move)</Button>
      ) : (
        <Button variant="danger" arrow={false} onClick={() => setConfirm(true)}><Trash2 size={16} />Delete column</Button>
      )}
    </div>
  );
}
