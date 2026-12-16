import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { Button, Chip, IconButton, Page, PageHeader, Sheet } from "@/components/ui";
import { Pip } from "@/components/Pip";
import { haptic } from "@/lib/utils";
import { fireConfetti } from "@/lib/stats";

const FILLS = ["var(--butter)", "var(--blush)", "var(--mint)", "var(--sky)", "var(--lilac)", "var(--peach)"];

function arc(i: number, n: number, r: number) {
  const a = 360 / n;
  const p = (deg: number) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)];
  const [x1, y1] = p(i * a), [x2, y2] = p((i + 1) * a);
  return `M0 0 L${x1} ${y1} A${r} ${r} 0 ${a > 180 ? 1 : 0} 1 ${x2} ${y2} Z`;
}

export function SpinScreen() {
  const { data } = useApp();
  const navigate = useNavigate();
  const [opts, setOpts] = useState<string[]>(["Walk outside", "Tidy desk", "Read 10 pages", "Call a friend"]);
  const [text, setText] = useState("");
  const [rot, setRot] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const cards = data.cards.filter((c) => !c.deletedAt && !c.doneAt && !c.archived).slice(0, 10);
  const tags = [...new Set(data.cards.filter((c) => !c.deletedAt).flatMap((c) => c.tags))];
  const add = (t: string) => t.trim() && !opts.includes(t.trim()) && opts.length < 12 && setOpts([...opts, t.trim()]);

  const spin = () => {
    if (opts.length < 2 || spinning) return;
    const w = Math.floor(Math.random() * opts.length);
    const a = 360 / opts.length;
    const base = Math.floor(rot / 360) * 360;
    const target = base + 360 * 5 + ((360 - (w + 0.5) * a) % 360);
    setSpinning(true); setRot(target);
    tick.current = setInterval(() => haptic("light"), 220);
    setTimeout(() => {
      if (tick.current) clearInterval(tick.current);
      setSpinning(false); setResult(opts[w]); haptic("success"); void fireConfetti();
    }, 4100);
  };

  return (
    <Page>
      <PageHeader title="Spin" back="/" overline="Can't decide?" />
      <div className="relative mx-auto my-4 w-[min(86vw,340px)]">
        <div className="absolute left-1/2 top-[-8px] z-10 -translate-x-1/2" aria-hidden><svg width="34" height="40" viewBox="0 0 34 40"><path d="M17 38 L3 8 Q17 -4 31 8 Z" fill="#111" stroke="var(--cream)" strokeWidth="3" /></svg></div>
        <svg viewBox="-110 -110 220 220" className="wheel w-full drop-shadow-lg" style={{ transform: `rotate(${rot}deg)` }} role="img" aria-label={`Wheel with ${opts.length} options`}>
          {opts.length >= 2 ? opts.map((o, i) => {
            const mid = ((i + 0.5) * 360) / opts.length;
            return (
              <g key={o}>
                <path d={arc(i, opts.length, 104)} fill={FILLS[i % FILLS.length]} stroke="#111" strokeWidth="2" />
                <text transform={`rotate(${mid}) translate(0 -62)`} textAnchor="middle" fontSize="10" fontWeight="800" fill="#111" fontFamily="var(--font-sans)">{o.length > 14 ? o.slice(0, 13) + "…" : o}</text>
              </g>
            );
          }) : <circle r="104" fill="var(--paper)" stroke="#111" strokeWidth="2" />}
          <circle r="14" fill="#111" />
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center"><Pip size={44} mood={spinning ? "party" : "wink"} animate={false} /></div>
      </div>
      <div className="mb-5 flex justify-center"><Button onClick={spin} disabled={opts.length < 2 || spinning} loading={spinning}>Spin it</Button></div>

      <section className="surface p-4">
        <p className="overline mb-2">Options ({opts.length}/12)</p>
        <div className="mb-3 flex flex-wrap gap-2">{opts.map((o) => <Chip key={o} color="butter" onClick={() => setOpts(opts.filter((x) => x !== o))}>{o}<X size={12} /></Chip>)}</div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(text); setText(""); }}>
          <input className="input" placeholder="Type an option" value={text} onChange={(e) => setText(e.target.value)} aria-label="New option" />
          <IconButton label="Add option" solid type="submit"><Plus /></IconButton>
        </form>
        {cards.length > 0 && <><p className="overline mb-2 mt-4">Add from cards</p><div className="no-scrollbar flex gap-2 overflow-x-auto">{cards.map((c) => <Chip key={c.id} onClick={() => add(c.title)}>{c.title.slice(0, 22)}</Chip>)}</div></>}
        {tags.length > 0 && <><p className="overline mb-2 mt-4">Add tags</p><div className="flex flex-wrap gap-2">{tags.map((t) => <Chip key={t} color="lilac" onClick={() => add("#" + t)}>#{t}</Chip>)}</div></>}
      </section>

      <Sheet open={!!result} onClose={() => setResult(null)} title="The wheel says…">
        <div className="flex flex-col items-center gap-3 pb-2 text-center">
          <Pip mood="party" size={90} />
          <p className="h-display">{result}</p>
          <div className="mt-2 flex w-full flex-col gap-2">
            <Button onClick={() => navigate(`/focus?task=${encodeURIComponent(result ?? "")}`)}>Start focus on this</Button>
            <Button variant="secondary" onClick={() => { setResult(null); setTimeout(spin, 300); }}>Spin again</Button>
          </div>
        </div>
      </Sheet>
    </Page>
  );
}
