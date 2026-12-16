import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search as SearchIcon, Sparkles, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { Chip, EmptyState, Page, PageHeader, Segmented } from "@/components/ui";
import { cardText, messageText, smartRank } from "@/lib/smart";
import { say } from "@/copy/pip";
import { cn } from "@/lib/utils";

type Scope = "all" | "messages" | "cards" | "boards";
const RECENT = "pip-recent-searches";

export function SearchScreen() {
  const { data, settings, openCard } = useApp();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"exact" | "smart">(settings.smart && settings.smartSearch ? "smart" : "exact");
  const [scope, setScope] = useState<Scope>("all");
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem(RECENT) ?? "[]")); } catch { /* ignore */ } }, []);
  const remember = (t: string) => {
    if (!t.trim()) return;
    const next = [t.trim(), ...recent.filter((x) => x !== t.trim())].slice(0, 6);
    setRecent(next); localStorage.setItem(RECENT, JSON.stringify(next));
  };

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return null;
    const words = term.split(/\s+/);
    const msgs = data.messages.filter((m) => !m.deletedAt).map((m) => ({ id: m.id, text: messageText(m) }));
    const cards = data.cards.filter((c) => !c.deletedAt).map((c) => ({ id: c.id, text: cardText(c) }));
    const exact = (list: { id: string; text: string }[]) => list.filter((x) => words.every((w) => x.text.toLowerCase().includes(w))).map((x) => ({ item: x, score: 1 }));
    const run = (list: { id: string; text: string }[]) => {
      const e = exact(list);
      if (mode === "exact") return e;
      const seen = new Set(e.map((x) => x.item.id));
      return [...e, ...smartRank(term, list).filter((r) => !seen.has(r.item.id))];
    };
    const boards = data.boards.filter((b) => !b.deletedAt && b.name.toLowerCase().includes(term));
    return { messages: run(msgs).slice(0, 30), cards: run(cards).slice(0, 30), boards };
  }, [q, mode, data]);

  const total = results ? results.messages.length + results.cards.length + results.boards.length : 0;
  const show = (s: Scope) => scope === "all" || scope === s;

  return (
    <Page>
      <PageHeader title="Search" back="/" />
      <div className="relative mb-3">
        <SearchIcon className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink3" size={18} />
        <input autoFocus className="input !pl-11 !pr-11" placeholder="Search messages, cards, boards" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && remember(q)} aria-label="Search" />
        {q && <button aria-label="Clear" className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center" onClick={() => setQ("")}><X size={18} /></button>}
      </div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Segmented<"exact" | "smart"> label="Search mode" value={mode} onChange={setMode} options={[{ value: "exact", label: "Exact" }, { value: "smart", label: "Smart" }]} />
        {mode === "smart" && <span className="caption flex items-center gap-1"><Sparkles size={12} />Similar wording</span>}
      </div>
      <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">{(["all", "messages", "cards", "boards"] as Scope[]).map((s) => <Chip key={s} on={scope === s} onClick={() => setScope(s)}>{s[0].toUpperCase() + s.slice(1)}</Chip>)}</div>

      {!results && (
        <div>
          <p className="overline mb-2">Recent</p>
          {recent.length === 0 ? <p className="text-ink2">Nothing yet. Type to search.</p> : <div className="flex flex-wrap gap-2">{recent.map((r) => <Chip key={r} onClick={() => setQ(r)}>{r}</Chip>)}</div>}
        </div>
      )}
      {results && total === 0 && <EmptyState mood="sad" title="Nothing found" body={say("emptySearch", settings.chatter)} />}
      {results && total > 0 && (
        <div className="flex flex-col gap-5" onClick={() => remember(q)}>
          {show("messages") && results.messages.length > 0 && (
            <section><h2 className="overline mb-2">Messages</h2><div className="flex flex-col gap-2">
              {results.messages.map(({ item }) => { const m = data.messages.find((x) => x.id === item.id)!; return (
                <button key={m.id} className={cn("min-h-12 rounded-2xl px-4 py-2 text-left font-semibold", `c-${m.color}`)} onClick={() => navigate(`/?m=${m.id}`)}>{(m.body || item.text).slice(0, 120)}{m.deletedAt && " (trash)"}</button>); })}
            </div></section>
          )}
          {show("cards") && results.cards.length > 0 && (
            <section><h2 className="overline mb-2">Cards</h2><div className="flex flex-col gap-2">
              {results.cards.map(({ item }) => { const c = data.cards.find((x) => x.id === item.id)!; return (
                <button key={c.id} className={cn("min-h-12 rounded-2xl px-4 py-2 text-left", `c-${c.color}`)} onClick={() => openCard(c.id)}><span className="block font-extrabold">{c.title || "Untitled"}</span>{c.body && <span className="line-clamp-1 text-sm opacity-70">{c.body}</span>}</button>); })}
            </div></section>
          )}
          {show("boards") && results.boards.length > 0 && (
            <section><h2 className="overline mb-2">Boards</h2><div className="flex flex-col gap-2">
              {results.boards.map((b) => <button key={b.id} className={cn("min-h-12 rounded-2xl px-4 text-left font-extrabold", `c-${b.color}`)} onClick={() => navigate(`/boards/${b.id}`)}>{b.name}</button>)}
            </div></section>
          )}
        </div>
      )}
    </Page>
  );
}
