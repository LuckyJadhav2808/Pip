import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { toPng } from "html-to-image";
import { toast } from "sonner";
import { ArrowUpToLine, Download, Grid3x3, Link2, Lock, LockOpen, Maximize, Minus, Palette, Pencil, Plus, RotateCcw, RotateCw, Sparkles, Trash2, ZoomIn, ZoomOut, ExternalLink } from "lucide-react";
import { useApp } from "@/lib/store";
import type { ColorKey, SpaceItem } from "@/lib/types";
import { Button, Chip, ColorPicker, EmptyState, IconButton, PageHeader, Sheet, Skeletons } from "@/components/ui";
import { Pip } from "@/components/Pip";
import { cardText, cluster, cosine, vecFor } from "@/lib/smart";
import { cn, download, nowIso, uid } from "@/lib/utils";
import type { PipColor, PipMood } from "@/lib/types";

const EMOJI = ["⭐", "💛", "🌈", "🍀", "🔥", "☁️", "🌻", "🎧", "📌", "🧲", "🍓", "✨"];
const PIPS: [PipMood, PipColor][] = [["happy", "butter"], ["wink", "blush"], ["party", "lilac"], ["sleepy", "sky"], ["shy", "mint"], ["focus", "butter"]];
const NOTE_W = 148;

export function SpaceView({ spaceId: propId }: { spaceId?: string } = {}) {
  const params = useParams<{ id: string }>();
  const spaceId = propId ?? params.id ?? "";
  const { data, ready, add, update, remove, openCard } = useApp();
  const space = data.spaces.find((s) => s.id === spaceId && !s.deletedAt);
  const items = useMemo(() => data.spaceItems.filter((i) => i.spaceId === spaceId), [data.spaceItems, spaceId]);
  const [sel, setSel] = useState<string | null>(null);
  const [snap, setSnap] = useState(false);
  const [locked, setLocked] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editText, setEditText] = useState<string | null>(null);
  const [newText, setNewText] = useState("");
  const [newColor, setNewColor] = useState<ColorKey>("butter");
  const [colorOpen, setColorOpen] = useState(false);
  const [linkMode, setLinkMode] = useState(false);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [dismissed, setDismissed] = useState<string[]>([]);
  const frame = useRef<HTMLDivElement>(null);
  const pan = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (locked || items.length === 0) return;
    let lastShake = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const mag = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0);
      if (mag > 25 && Date.now() - lastShake > 2000) {
        lastShake = Date.now();
        items.forEach((it) => {
          update("spaceItems", it.id, { rot: Math.round((Math.random() - 0.5) * 14) });
        });
        toast("Stickies shuffled!");
      }
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [locked, items, update]);

  const isCanvasSpace = space?.template === "canvas";
  const suggestions = useMemo(() => {
    if (!isCanvasSpace) return [];
    const nodes = items.filter((i) => i.kind === "note" && i.text.trim());
    const out: { a: SpaceItem; b: SpaceItem; s: number }[] = [];
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      if (a.linksTo.includes(b.id) || b.linksTo.includes(a.id)) continue;
      const s = cosine(vecFor(a.id, a.text), vecFor(b.id, b.text));
      if (s > 0.45) out.push({ a, b, s });
    }
    return out.sort((x, y) => y.s - x.s).filter((x) => !dismissed.includes(x.a.id + x.b.id));
  }, [items, isCanvasSpace, dismissed]);

  if (!ready) return <div className="p-4"><Skeletons /></div>;
  if (!space) return <div className="p-4"><PageHeader title="Space" back="/spaces" /><EmptyState mood="sad" title="Space not found" /></div>;
  const isCanvas = space.template === "canvas";
  const selected = items.find((i) => i.id === sel);
  const maxZ = Math.max(0, ...items.map((i) => i.z));

  const addItem = (p: Partial<SpaceItem>) => {
    const n = items.length;
    const base = isCanvas ? { x: (-view.x + 40) / view.k + (n % 4) * 30, y: (-view.y + 60) / view.k + (n % 4) * 30 } : { x: 24 + (n % 3) * 40, y: 24 + (n % 5) * 50 };
    const item: SpaceItem = { id: uid(), spaceId, kind: "note", text: "", color: "butter", ...base, rot: ((n * 7) % 9) - 4, scale: 1, z: maxZ + 1, cardId: null, linksTo: [], createdAt: nowIso(), updatedAt: nowIso(), ...p };
    add("spaceItems", item);
    setSel(item.id);
  };
  const patch = (id: string, p: Partial<SpaceItem>) => update("spaceItems", id, p);

  const onItemTap = (id: string) => {
    if (linkMode && sel && id !== sel) {
      const a = items.find((i) => i.id === sel);
      if (a) { patch(a.id, { linksTo: a.linksTo.includes(id) ? a.linksTo.filter((x) => x !== id) : [...a.linksTo, id] }); toast(a.linksTo.includes(id) ? "Link removed" : "Linked"); }
      setLinkMode(false);
      return;
    }
    setSel(id);
  };

  const autoArrange = () => {
    const notes = items.filter((i) => i.kind === "note");
    const parent = new Map<string, string>();
    const find = (a: string): string => (parent.get(a) === a || !parent.has(a) ? a : find(parent.get(a)!));
    notes.forEach((n) => parent.set(n.id, n.id));
    notes.forEach((n) => n.linksTo.forEach((t) => parent.has(t) && parent.set(find(n.id), find(t))));
    const comps = new Map<string, SpaceItem[]>();
    notes.forEach((n) => comps.set(find(n.id), [...(comps.get(find(n.id)) ?? []), n]));
    const linked = [...comps.values()].filter((c) => c.length > 1);
    const loose = [...comps.values()].filter((c) => c.length === 1).flat();
    const groups = [...linked, ...cluster(loose.map((n) => ({ id: n.id, text: n.text })), 0.4).map((g) => g.map((x) => notes.find((n) => n.id === x.id)!))];
    const cols = isCanvas ? 4 : 2;
    const colW = NOTE_W + 24;
    let row = 0; let gy = 24; let rowMax = 0;
    groups.forEach((g, gi) => {
      if (gi && gi % cols === 0) { gy += rowMax + 28; rowMax = 0; row++; }
      const gx = 20 + (gi % cols) * (colW * (isCanvas ? 1.2 : 1));
      g.forEach((n, i) => patch(n.id, { x: gx + (i % 1) * 0, y: gy + i * 118, rot: 0 }));
      rowMax = Math.max(rowMax, g.length * 118);
    });
    void row;
    toast("Arranged by similarity and links");
  };

  const exportPng = async () => {
    if (!frame.current) return;
    try { download(`${space.name}.png`, await (await fetch(await toPng(frame.current, { pixelRatio: 2 }))).blob(), "image/png"); }
    catch { toast.error("Couldn't export image"); }
  };


  const cards = data.cards.filter((c) => !c.deletedAt && !c.archived);
  const bounds = items.reduce((b, i) => ({ x2: Math.max(b.x2, i.x + NOTE_W), y2: Math.max(b.y2, i.y + 120) }), { x2: 400, y2: 400 });

  const fit = () => {
    const w = frame.current?.clientWidth ?? 360, h = frame.current?.clientHeight ?? 500;
    const k = Math.min(1.2, Math.max(0.3, Math.min(w / (bounds.x2 + 40), h / (bounds.y2 + 40))));
    setView({ x: 10, y: 10, k });
  };

  return (
    <div className="pb-40">
      <div className="px-4">
        <PageHeader title={space.name} back="/spaces" overline={isCanvas ? "Canvas" : "Space"} right={
          <div className="flex gap-1">
            <IconButton label="Export as image" onClick={exportPng}><Download size={18} /></IconButton>
            <IconButton label="Add" solid onClick={() => setAddOpen(true)}><Plus /></IconButton>
          </div>} />
        <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4">
          <Chip on={snap} onClick={() => setSnap(!snap)} icon={<Grid3x3 size={14} />}>Snap to grid</Chip>
          <Chip onClick={autoArrange} icon={<Sparkles size={14} />}>{isCanvas ? "Keep connected together" : "Auto-arrange"}</Chip>
          {isCanvas && <Chip on={locked} onClick={() => setLocked(!locked)} icon={locked ? <Lock size={14} /> : <LockOpen size={14} />}>{locked ? "Locked" : "Lock"}</Chip>}
        </div>
        {isCanvas && suggestions[0] && (
          <div className="mb-2 flex items-center gap-2 rounded-2xl p-2 pl-3 text-sm font-bold s-lime">
            <Sparkles size={14} /><span className="flex-1">Link “{suggestions[0].a.text.slice(0, 16)}” with “{suggestions[0].b.text.slice(0, 16)}”? Similar wording.</span>
            <Button small variant="primary" arrow={false} onClick={() => patch(suggestions[0].a.id, { linksTo: [...suggestions[0].a.linksTo, suggestions[0].b.id] })}>Link</Button>
            <IconButton label="Dismiss suggestion" onClick={() => setDismissed([...dismissed, suggestions[0].a.id + suggestions[0].b.id])}><Minus size={16} /></IconButton>
          </div>
        )}
      </div>

      <div className="px-4">
        <div ref={frame} className={cn("relative overflow-hidden rounded-[32px]", `tex-${space.template}`, isCanvas ? "h-[62dvh] touch-none" : "h-[1100px]")} style={{ boxShadow: "var(--shadow)" }}
          onPointerDown={(e) => {
            if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.bg) return;
            setSel(null); setLinkMode(false);
            if (isCanvas && !locked) { pan.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
          }}
          onPointerMove={(e) => { if (pan.current) setView((v) => ({ ...v, x: pan.current!.x + e.clientX - pan.current!.px, y: pan.current!.y + e.clientY - pan.current!.py })); }}
          onPointerUp={() => (pan.current = null)}
          onWheel={(e) => isCanvas && !locked && setView((v) => ({ ...v, k: Math.min(2, Math.max(0.25, v.k * (e.deltaY < 0 ? 1.08 : 0.93))) }))}
        >
          <div data-bg="1" className="absolute inset-0" />
          <div className="absolute left-0 top-0 origin-top-left" style={isCanvas ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` } : undefined}>
            {isCanvas && (
              <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
                {items.flatMap((a) => a.linksTo.map((id) => { const b = items.find((x) => x.id === id); return b ? <line key={a.id + id} x1={a.x + NOTE_W / 2} y1={a.y + 50} x2={b.x + NOTE_W / 2} y2={b.y + 50} stroke="var(--ink)" strokeWidth={2.5} strokeDasharray="6 5" strokeLinecap="round" /> : null; }))}
              </svg>
            )}
            {items.map((it) => (
              <DragItem key={it.id} item={it} k={isCanvas ? view.k : 1} snap={snap} selected={sel === it.id} locked={locked && isCanvas} onTap={onItemTap} onCommit={(id, x, y) => patch(id, { x, y })} onRaise={(id) => patch(id, { z: maxZ + 1 })} />
            ))}
          </div>
          {items.length === 0 && <div className="pointer-events-none absolute inset-0 grid place-items-center"><div className="rounded-[28px] bg-[var(--paper)]/90 p-5 text-center"><Pip mood="shy" size={72} /><p className="font-extrabold">Tap + to pin something</p></div></div>}
          {isCanvas && (
            <>
              <svg className="absolute bottom-2 right-2 rounded-xl bg-[var(--paper)]/90" width="96" height="72" aria-label="Mini-map" role="img">
                {items.map((i) => <rect key={i.id} x={(i.x / bounds.x2) * 90 + 3} y={(i.y / bounds.y2) * 66 + 3} width="8" height="6" rx="2" fill="var(--ink)" opacity=".6" />)}
              </svg>
              <div className="absolute bottom-2 left-2 flex gap-1">
                <IconButton label="Zoom in" onClick={() => setView((v) => ({ ...v, k: Math.min(2, v.k * 1.2) }))}><ZoomIn size={18} /></IconButton>
                <IconButton label="Zoom out" onClick={() => setView((v) => ({ ...v, k: Math.max(0.25, v.k / 1.2) }))}><ZoomOut size={18} /></IconButton>
                <IconButton label="Fit to screen" onClick={fit}><Maximize size={18} /></IconButton>
              </div>
            </>
          )}
        </div>
      </div>

      {selected && (
        <div className="fixed left-1/2 z-30 w-[min(100%,560px)] -translate-x-1/2 px-3" style={{ bottom: "calc(92px + var(--safe-b))" }}>
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-[30px] bg-[var(--ink)] p-1.5 text-[var(--on-ink)] shadow-[var(--shadow)]" role="toolbar" aria-label="Item tools">
            {[
              { l: "Rotate left", i: <RotateCcw size={18} />, f: () => patch(selected.id, { rot: selected.rot - 8 }) },
              { l: "Rotate right", i: <RotateCw size={18} />, f: () => patch(selected.id, { rot: selected.rot + 8 }) },
              { l: "Smaller", i: <Minus size={18} />, f: () => patch(selected.id, { scale: Math.max(0.5, selected.scale - 0.15) }) },
              { l: "Bigger", i: <Plus size={18} />, f: () => patch(selected.id, { scale: Math.min(2.2, selected.scale + 0.15) }) },
              { l: "Bring to front", i: <ArrowUpToLine size={18} />, f: () => patch(selected.id, { z: maxZ + 1 }) },
              ...(selected.kind === "note" ? [{ l: "Color", i: <Palette size={18} />, f: () => setColorOpen(true) }, { l: "Edit text", i: <Pencil size={18} />, f: () => setEditText(selected.text) }] : []),
              ...(isCanvas ? [{ l: linkMode ? "Pick note to link" : "Link to…", i: <Link2 size={18} />, f: () => { setLinkMode(!linkMode); toast(linkMode ? "Link cancelled" : "Tap another note to link or unlink"); } }] : []),
              ...(selected.cardId ? [{ l: "Open card", i: <ExternalLink size={18} />, f: () => openCard(selected.cardId) }] : []),
            ].map((b) => <IconButton key={b.l} label={b.l} onClick={b.f} className="!bg-white/15 !text-[inherit]">{b.i}</IconButton>)}
            <IconButton label="Remove from space" className="!bg-[var(--blush)] !text-black" onClick={() => { const id = selected.id; remove("spaceItems", id); setSel(null); toast("Removed", { action: { label: "Undo", onClick: () => add("spaceItems", selected) } }); }}><Trash2 size={18} /></IconButton>
          </div>
        </div>
      )}

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title="Add to space" tall>
        <div className="flex flex-col gap-5">
          <section>
            <p className="overline mb-2">Sticky note</p>
            <textarea className="input mb-2 min-h-20" placeholder="Write something…" value={newText} onChange={(e) => setNewText(e.target.value)} aria-label="Note text" />
            <ColorPicker allowNone={false} value={newColor} onChange={setNewColor} />
            <Button small className="mt-3" disabled={!newText.trim()} onClick={() => { addItem({ text: newText.trim(), color: newColor }); setNewText(""); setAddOpen(false); }}>Add note</Button>
          </section>
          <section>
            <p className="overline mb-2">Stickers</p>
            <div className="flex flex-wrap gap-2">
              {EMOJI.map((e) => <button key={e} aria-label={`Sticker ${e}`} className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--paper)] text-2xl" onClick={() => { addItem({ kind: "sticker", text: e }); setAddOpen(false); }}>{e}</button>)}
              {PIPS.map(([m, c]) => <button key={m + c} aria-label={`Pip ${m}`} className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--paper)]" onClick={() => { addItem({ kind: "sticker", text: `pip:${m}:${c}` }); setAddOpen(false); }}><Pip size={38} mood={m} color={c} animate={false} /></button>)}
            </div>
          </section>
          <section>
            <p className="overline mb-2">Washi tape</p>
            <div className="flex gap-2">{(["butter", "blush", "mint", "sky"] as ColorKey[]).map((c) => <button key={c} aria-label={`${c} tape`} className={cn("h-9 w-20 rounded-md", `c-${c}`)} style={{ backgroundImage: "repeating-linear-gradient(45deg, rgba(255,255,255,.45) 0 6px, transparent 6px 12px)" }} onClick={() => { addItem({ kind: "tape", color: c }); setAddOpen(false); }} />)}</div>
          </section>
          <section>
            <p className="overline mb-2">From a card</p>
            <div className="flex flex-col gap-2">
              {cards.slice(0, 20).map((c) => <button key={c.id} className={cn("min-h-12 rounded-2xl px-3 text-left font-bold", `c-${c.color}`)} onClick={() => { addItem({ text: c.title || cardText(c).slice(0, 60), color: c.color === "none" ? "butter" : c.color, cardId: c.id }); setAddOpen(false); }}>{c.title || "Untitled"}</button>)}
              {cards.length === 0 && <p className="text-ink2">No cards yet.</p>}
            </div>
          </section>
        </div>
      </Sheet>

      <Sheet open={editText !== null} onClose={() => setEditText(null)} title="Edit note" footer={<Button className="w-full" onClick={() => { if (selected && editText !== null) patch(selected.id, { text: editText }); setEditText(null); }}>Save</Button>}>
        <textarea className="input min-h-32" value={editText ?? ""} onChange={(e) => setEditText(e.target.value)} aria-label="Note text" />
      </Sheet>
      <Sheet open={colorOpen} onClose={() => setColorOpen(false)} title="Color">
        {selected && <ColorPicker allowNone={false} value={selected.color} onChange={(c) => { patch(selected.id, { color: c }); setColorOpen(false); }} />}
      </Sheet>
    </div>
  );
}

function DragItem({ item, k, snap, selected, locked, onTap, onCommit, onRaise }: { item: SpaceItem; k: number; snap: boolean; selected: boolean; locked: boolean; onTap: (id: string) => void; onCommit: (id: string, x: number, y: number) => void; onRaise: (id: string) => void }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ px: number; py: number; moved: boolean } | null>(null);
  const x = pos?.x ?? item.x, y = pos?.y ?? item.y;
  const g = (v: number) => (snap ? Math.round(v / 20) * 20 : v);
  const pip = item.kind === "sticker" && item.text.startsWith("pip:") ? item.text.split(":") : null;

  return (
    <div
      role="button" tabIndex={0} aria-label={`${item.kind} ${item.text.slice(0, 30)}`} aria-pressed={selected}
      onKeyDown={(e) => { if (e.key === "Enter") onTap(item.id); }}
      onPointerDown={(e) => { e.stopPropagation(); if (locked) { onTap(item.id); return; } (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); start.current = { px: e.clientX, py: e.clientY, moved: false }; onTap(item.id); }}
      onPointerMove={(e) => {
        const s = start.current; if (!s) return;
        const dx = (e.clientX - s.px) / k, dy = (e.clientY - s.py) / k;
        if (!s.moved && Math.hypot(dx, dy) < 3) return;
        s.moved = true; setPos({ x: item.x + dx, y: item.y + dy });
      }}
      onPointerUp={() => { const s = start.current; start.current = null; if (s?.moved && pos) { onCommit(item.id, g(pos.x), g(pos.y)); onRaise(item.id); } setPos(null); }}
      className={cn("absolute cursor-grab touch-none select-none outline-none", selected && "z-[999]")}
      style={{ left: x, top: y, zIndex: selected ? 999 : item.z, transform: `rotate(${item.rot}deg) scale(${item.scale})`, transformOrigin: "center", transition: pos ? "none" : "left .2s, top .2s" }}
    >
      {item.kind === "note" && (
        <div className={cn("flex min-h-[110px] items-start rounded-[6px_6px_22px_6px] p-3 font-display text-lg font-medium leading-snug shadow-[2px_6px_14px_rgba(0,0,0,.22)]", `c-${item.color}`)} style={{ width: NOTE_W, outline: selected ? "3px solid var(--ink)" : "none", outlineOffset: 3 }}>
          <span className="line-clamp-4 whitespace-pre-wrap break-words">{item.text}</span>
          <span className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rounded-full bg-[var(--blush)] shadow" style={{ boxShadow: "0 2px 4px rgba(0,0,0,.35)" }} />
        </div>
      )}
      {item.kind === "sticker" && (pip ? <Pip size={72} mood={pip[1] as PipMood} color={pip[2] as PipColor} animate={false} /> : <span className="block text-6xl" style={{ outline: selected ? "3px solid var(--ink)" : "none", borderRadius: 16 }}>{item.text}</span>)}
      {item.kind === "tape" && <span className={cn("block h-8 w-28 rounded-sm opacity-90", `c-${item.color}`)} style={{ backgroundImage: "repeating-linear-gradient(45deg, rgba(255,255,255,.45) 0 6px, transparent 6px 12px)", outline: selected ? "3px solid var(--ink)" : "none" }} />}
    </div>
  );
}
