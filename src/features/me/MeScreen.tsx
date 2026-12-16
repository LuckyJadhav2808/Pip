import { Link, useNavigate } from "react-router-dom";
import { Award, Crown, HelpCircle, Save, Settings, Sparkles } from "lucide-react";
import { useApp } from "@/lib/store";
import { Page, PageHeader } from "@/components/ui";
import { Pip } from "@/components/Pip";
import { Bars } from "@/components/Bars";
import { activityDays, streak, weekCounts } from "@/lib/stats";
import { pickResurfaceMemory, weeklyReflection } from "@/lib/smart";
import type { PipAccessory, PipColor, PipMood } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type Sticker = { id: string; name: string; mood: PipMood; color: PipColor; acc: PipAccessory; need: string; ok: boolean };

export function MeScreen() {
  const { data, plan, settings, setSetting, openCard } = useApp();
  const navigate = useNavigate();
  const notes = data.messages.filter((m) => !m.deletedAt).length;
  const cards = data.cards.filter((c) => !c.deletedAt).length;
  const doneCards = data.cards.filter((c) => c.doneAt).length;
  const st = streak(activityDays(data, plan));
  const sessions = data.focus.filter((f) => f.completed).length;
  const wrapped = Object.values(plan).filter((p) => p.wrapped).length;
  const week = weekCounts(data, plan);
  const memory = pickResurfaceMemory(data.messages, data.cards);
  const reflection = weeklyReflection(data, plan);

  const stickers: Sticker[] = [
    { id: "base", name: "Classic Pip", mood: "happy", color: "butter", acc: "none", need: "Always yours", ok: true },
    { id: "cap", name: "Cap Pip", mood: "wink", color: "sky", acc: "cap", need: "Write 10 notes", ok: notes >= 10 },
    { id: "shades", name: "Cool Pip", mood: "happy", color: "blush", acc: "sunglasses", need: "3-day streak", ok: st >= 3 },
    { id: "phones", name: "Focus Pip", mood: "focus", color: "mint", acc: "headphones", need: "Finish a focus session", ok: sessions >= 1 },
    { id: "party", name: "Party Pip", mood: "party", color: "lilac", acc: "partyhat", need: "Complete 5 cards", ok: doneCards >= 5 },
    { id: "sleepy", name: "Cozy Pip", mood: "sleepy", color: "peach" as PipColor, acc: "none", need: "Wrap up a day", ok: wrapped >= 1 },
  ];
  const badges = [
    { t: "First note", ok: notes >= 1, c: "butter" }, { t: "Card maker", ok: cards >= 1, c: "blush" }, { t: "10 notes", ok: notes >= 10, c: "mint" },
    { t: "Streak 3", ok: st >= 3, c: "sky" }, { t: "Focus pro", ok: sessions >= 3, c: "lilac" }, { t: "Day wrapped", ok: wrapped >= 1, c: "peach" },
  ];
  const equip = (s: Sticker) => {
    if (!s.ok) return toast(`Locked: ${s.need}`);
    setSetting("pipColor", s.color); setSetting("pipAccessory", s.acc); setSetting("equippedSticker", s.id);
    toast(`${s.name} equipped`);
  };

  return (
    <Page>
      <PageHeader title="Me" right={<Link to="/settings" className="icon-btn" aria-label="Settings"><Settings /></Link>} />
      <section className="flex items-center gap-4 rounded-[36px] p-5 c-butter">
        <Pip color={settings.pipColor} accessory={settings.pipAccessory} mood="happy" size={92} />
        <div><p className="overline" style={{ color: "inherit", opacity: .7 }}>Local profile</p><h2 className="h1">{settings.nickname || "Friend"}</h2><p className="text-sm font-semibold opacity-75">Your notes stay on this device.</p></div>
      </section>

      <section className="mt-3 grid grid-cols-3 gap-3" aria-label="Stats">
        {[["Notes", notes, "blush"], ["Cards", cards, "mint"], ["Streak", st, "sky"]].map(([l, n, c]) => (
          <div key={l as string} className={cn("rounded-[28px] p-3", `c-${c}`)}><p className="numeral">{n}</p><p className="text-sm font-extrabold">{l}</p></div>
        ))}
      </section>

      <section className="surface mt-3 p-4"><div className="mb-2 flex items-center justify-between"><h2 className="h2">This week</h2><span className="caption">{week.reduce((a, b) => a + b.count, 0)} finished</span></div><Bars data={week} /></section>

      <section className="mt-3 rounded-[28px] p-4 s-lilac">
        <p className="overline mb-1 flex items-center gap-1.5"><Sparkles size={13} />Weekly reflection</p>
        <p className="text-sm font-bold">
          {reflection.notesCount} notes · {reflection.cardsDone} cards done · {reflection.wrappedDays} wrapped days
        </p>
        {reflection.topThemes.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {reflection.topThemes.map((t) => (
              <span key={t} className="chip c-none text-xs">{t}</span>
            ))}
          </div>
        )}
      </section>

      {memory && (
        <button
          type="button"
          onClick={() => (memory.kind === "card" ? openCard(memory.id) : navigate(`/?m=${memory.id}`))}
          className="mt-3 w-full rounded-[28px] p-4 text-left s-butter"
        >
          <p className="overline mb-1">Remember this?</p>
          <p className="line-clamp-2 font-bold">{memory.text}</p>
        </button>
      )}

      <section className="mt-5">
        <h2 className="h2 mb-2">Sticker shelf</h2>
        <div className="grid grid-cols-3 gap-3">
          {stickers.map((s) => (
            <button key={s.id} onClick={() => equip(s)} aria-description={s.ok ? (settings.equippedSticker === s.id ? "Equipped" : "Tap to equip") : "Locked"} className="surface flex flex-col items-center gap-1 p-2" style={{ outline: settings.equippedSticker === s.id ? "3px solid var(--ink)" : "none" }}>
              <div style={{ opacity: s.ok ? 1 : 0.35, filter: s.ok ? "none" : "grayscale(1)" }}><Pip size={64} mood={s.mood} color={s.color} accessory={s.acc} animate={false} /></div>
              <span className="text-xs font-extrabold">{s.name}</span><span className="caption !text-[0.7rem]">{s.ok ? (settings.equippedSticker === s.id ? "Equipped" : "Owned") : s.need}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="mt-5">
        <h2 className="h2 mb-2 flex items-center gap-2"><Award size={20} />Achievements</h2>
        <div className="flex flex-wrap gap-2">{badges.map((b) => <span key={b.t} className={cn("chip", b.ok ? `c-${b.c}` : "c-none text-ink2")}>{b.ok ? "★" : "🔒"} {b.t}</span>)}</div>
      </section>

      <section className="mt-5 grid grid-cols-2 gap-3">
        <Link to="/settings" className="flex min-h-16 items-center gap-2 rounded-[24px] p-4 font-extrabold s-mint"><Settings size={20} />Settings</Link>
        <Link to="/settings#backup" className="flex min-h-16 items-center gap-2 rounded-[24px] p-4 font-extrabold s-sky"><Save size={20} />Backup</Link>
        <Link to="/pro" className="flex min-h-16 items-center gap-2 rounded-[24px] p-4 font-extrabold s-butter"><Crown size={20} />Pip Pro</Link>
        <Link to="/settings#help" className="flex min-h-16 items-center gap-2 rounded-[24px] p-4 font-extrabold s-lilac"><HelpCircle size={20} />Help</Link>
      </section>
    </Page>
  );
}
