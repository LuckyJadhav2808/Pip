import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Archive, Calendar, Hash, Search, Settings, Shuffle, Sun, Timer, Trash2, X, Sparkles, Palette, StickyNote, Crown } from "lucide-react";
import { appendPosition, boardColumns, newCard, useApp } from "@/lib/store";
import { Button, IconButton, Segmented, Sheet } from "@/components/ui";
import { MyPip } from "@/components/Pip";
import { cluster, clusterTitle, messageText } from "@/lib/smart";
import { cn, nowIso } from "@/lib/utils";
import { say } from "@/copy/pip";

export function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, setSetting } = useApp();
  const links = [
    { href: "/search", label: "Search", icon: Search, c: "sky" }, { href: "/tags", label: "Tags", icon: Hash, c: "lilac" },
    { href: "/archive", label: "Archive", icon: Archive, c: "mint" }, { href: "/archive?tab=trash", label: "Trash", icon: Trash2, c: "blush" },
    { href: "/calendar", label: "Calendar", icon: Calendar, c: "peach" }, { href: "/plan", label: "Plan my day", icon: Sun, c: "butter" },
    { href: "/focus", label: "Focus", icon: Timer, c: "sky" }, { href: "/spin", label: "Spin", icon: Shuffle, c: "lime" },
    { href: "/settings", label: "Settings", icon: Settings, c: "mint" }, { href: "/pro", label: "Pip Pro", icon: Crown, c: "butter" },
  ];
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 left-0 flex w-[min(84%,340px)] flex-col gap-4 overflow-y-auto rounded-r-[36px] bg-[var(--cream)] p-5 pt-[calc(var(--safe-t)+20px)]"
            initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", stiffness: 380, damping: 36 }}
            drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0.5, right: 0 }} onDragEnd={(_, i) => i.offset.x < -80 && onClose()}>
            <div className="flex items-center gap-3"><MyPip size={56} mood="wink" /><div className="flex-1"><p className="overline">Pip</p><p className="h2">{settings.nickname || "Hello"}</p></div><IconButton label="Close menu" onClick={onClose}><X /></IconButton></div>
            <div className="grid grid-cols-2 gap-2">
              {links.map((l) => (
                <Link key={l.href} to={l.href} onClick={onClose} className={cn("flex min-h-20 flex-col justify-between rounded-[22px] p-3 font-extrabold", `c-${l.c}`)}><l.icon size={22} />{l.label}</Link>
              ))}
            </div>
            <div className="surface p-4">
              <p className="overline mb-2 flex items-center gap-1"><Palette size={12} /> Note style</p>
              <Segmented label="Note style" value={settings.noteStyle} onChange={(v) => setSetting("noteStyle", v)} options={[{ value: "classic", label: "Classic" }, { value: "sticky", label: "Sticky" }]} />
              <p className="caption mt-2 flex items-center gap-1"><StickyNote size={12} /> Sticky makes bubbles look like paper notes.</p>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

/** Tidy up: clusters loose messages and proposes cards. */
export function TidySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, settings, add, update } = useApp();
  const [off, setOff] = useState<string[]>([]);
  const [workerGroups, setWorkerGroups] = useState<{ key: string; title: string; ids: string[]; reason: string }[] | null>(null);

  const loose = useMemo(
    () =>
      open
        ? data.messages
            .filter((m) => !m.deletedAt && !m.archived && !m.cardId && !m.pinned && (m.body || m.checklist.length))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 80)
            .map((m) => ({ id: m.id, text: messageText(m) }))
        : [],
    [open, data.messages],
  );

  useEffect(() => {
    if (!open || data.messages.length <= 500 || typeof Worker === "undefined") {
      setWorkerGroups(null);
      return;
    }
    const w = new Worker(new URL("@/ai/aiWorker.ts", import.meta.url), { type: "module" });
    w.onmessage = (ev: MessageEvent<{ type: string; groups?: { key: string; title: string; ids: string[]; reason: string }[] }>) => {
      if (ev.data.type === "tidyGroups" && ev.data.groups) {
        setWorkerGroups(ev.data.groups);
        w.terminate();
      }
    };
    w.postMessage({ type: "tidy", items: loose });
    return () => w.terminate();
  }, [open, data.messages.length, loose]);

  const groups = useMemo(() => {
    if (!open) return [];
    if (workerGroups) return workerGroups;
    return cluster(loose)
      .filter((g) => g.length >= 2)
      .map((g) => ({
        key: g[0].id,
        title: clusterTitle(g),
        ids: g.map((x) => x.id),
        reason: `Grouped ${g.length} notes with shared words & concepts`,
      }));
  }, [open, loose, workerGroups]);

  const accept = () => {
    const board = data.boards.find((b) => b.id === settings.defaultBoardId && !b.deletedAt);
    const col = board ? boardColumns(board.id)[0] : undefined;
    let n = 0;
    for (const g of groups) {
      if (off.includes(g.key)) continue;
      const ms = g.ids.map((id) => data.messages.find((m) => m.id === id)).filter((m) => !!m);
      const card = newCard({
        title: g.title, body: ms.map((m) => m.body).filter(Boolean).join("\n"), checklist: ms.flatMap((m) => m.checklist),
        images: ms.flatMap((m) => m.images), tags: [...new Set(ms.flatMap((m) => m.tags))],
        boardId: board?.id ?? null, columnId: col?.id ?? null, position: appendPosition(col?.id ?? null), createdAt: nowIso(),
      });
      add("cards", card);
      ms.forEach((m) => update("messages", m.id, { cardId: card.id }));
      n++;
    }
    toast(n ? `${say("card", settings.chatter) || "Done"} ${n} card${n > 1 ? "s" : ""} created` : "Nothing selected");
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Tidy up" tall footer={groups.length > 0 && <Button className="w-full" onClick={accept}>Create {groups.length - off.length} card{groups.length - off.length === 1 ? "" : "s"}</Button>}>
      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center"><MyPip mood="happy" size={100} /><p className="h2">Already tidy!</p><p className="text-ink2">I look for loose messages that talk about the same thing. Add a few more and try again.</p></div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 text-ink2"><Sparkles size={16} /> Grouped by similar wording, on this device. Untick anything you don&apos;t want.</p>
          {groups.map((g, i) => {
            const on = !off.includes(g.key);
            return (
              <div key={g.key} className={cn("rounded-[24px] p-4", `s-${(["butter", "blush", "mint", "sky", "lilac", "peach"] as const)[i % 6]}`)}>
                <label className="flex min-h-11 items-center gap-3 font-extrabold">
                  <input type="checkbox" className="h-5 w-5 accent-black" checked={on} onChange={() => setOff(on ? [...off, g.key] : off.filter((x) => x !== g.key))} />
                  {g.title}<span className="caption ml-auto">{g.ids.length} notes</span>
                </label>
                <p className="pl-8 text-xs font-semibold text-ink2">Why? {g.reason}</p>
                <ul className="mt-1 pl-8 text-sm text-ink2">
                  {g.ids.slice(0, 4).map((id) => <li key={id} className="truncate">• {data.messages.find((m) => m.id === id)?.body.slice(0, 50) || "Checklist"}</li>)}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}
