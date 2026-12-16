"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Hash } from "lucide-react";
import { useApp } from "@/lib/store";
import { Button, ColorPicker, EmptyState, Page, PageHeader, Sheet } from "@/components/ui";
import type { ColorKey } from "@/lib/types";
import { cn, nowIso, uid } from "@/lib/utils";

export function TagsScreen() {
  const { data, update, add, remove } = useApp();
  const [sel, setSel] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [mergeInto, setMergeInto] = useState("");

  const tags = useMemo(() => {
    const m = new Map<string, number>();
    data.messages.filter((x) => !x.deletedAt).forEach((x) => x.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1)));
    data.cards.filter((x) => !x.deletedAt).forEach((x) => x.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data.messages, data.cards]);
  const colorOf = (t: string): ColorKey => data.tags.find((x) => x.name === t)?.color ?? "butter";

  const setColor = (t: string, color: ColorKey) => {
    const ex = data.tags.find((x) => x.name === t);
    if (ex) update("tags", ex.id, { color });
    else add("tags", { id: uid(), name: t, color, createdAt: nowIso(), updatedAt: nowIso() });
  };
  const rename = (from: string, to: string) => {
    const next = to.trim().replace(/^#/, "").toLowerCase();
    if (!next || next === from) return;
    const re = new RegExp(`#${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_-])`, "giu");
    const swap = (arr: string[]) => [...new Set(arr.map((x) => (x === from ? next : x)))];
    data.messages.filter((m) => m.tags.includes(from)).forEach((m) => update("messages", m.id, { tags: swap(m.tags), body: m.body.replace(re, `#${next}`) }));
    data.cards.filter((c) => c.tags.includes(from)).forEach((c) => update("cards", c.id, { tags: swap(c.tags) }));
    const rec = data.tags.find((x) => x.name === from);
    if (rec) update("tags", rec.id, { name: next });
    setSel(null);
    toast(mergeInto ? `Merged into #${next}` : "Renamed");
  };

  return (
    <Page>
      <PageHeader title="Tags" back="/" overline={`${tags.length} in use`} />
      {tags.length === 0 ? <EmptyState mood="thinking" title="No tags yet" body="Type #groceries in a message and it shows up here." /> : (
        <div className="flex flex-col gap-2">
          {tags.map(([t, n]) => (
            <button key={t} onClick={() => { setSel(t); setName(t); setMergeInto(""); }} className={cn("flex min-h-14 items-center gap-3 rounded-[22px] px-4 text-left font-extrabold", `s-${colorOf(t)}`)}>
              <span className={cn("grid h-9 w-9 place-items-center rounded-xl", `c-${colorOf(t)}`)}><Hash size={16} /></span>
              <span className="flex-1">{t}</span><span className="caption">{n}</span>
            </button>
          ))}
        </div>
      )}
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? `#${sel}` : ""}>
        {sel && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1"><span className="overline">Rename</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <Button small onClick={() => rename(sel, name)}>Save name</Button>
            <div><p className="overline mb-2">Color</p><ColorPicker allowNone={false} value={colorOf(sel)} onChange={(c) => setColor(sel, c)} /></div>
            <label className="flex flex-col gap-1"><span className="overline">Merge into</span>
              <select className="input" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)}><option value="">Choose a tag…</option>{tags.filter(([t]) => t !== sel).map(([t]) => <option key={t} value={t}>#{t}</option>)}</select></label>
            <Button small variant="secondary" disabled={!mergeInto} onClick={() => { const rec = data.tags.find((x) => x.name === sel); if (rec) remove("tags", rec.id); rename(sel, mergeInto); }}>Merge</Button>
          </div>
        )}
      </Sheet>
    </Page>
  );
}
