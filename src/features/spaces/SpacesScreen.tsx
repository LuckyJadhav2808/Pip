import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { useApp } from "@/lib/store";
import { Button, EmptyState, IconButton, Page, PageHeader, Sheet } from "@/components/ui";
import { cn, nowIso, uid } from "@/lib/utils";
import type { Space } from "@/lib/types";
import { say } from "@/copy/pip";

export const SPACE_TEMPLATES: { key: Space["template"]; label: string; blurb: string }[] = [
  { key: "desk", label: "Desk", blurb: "Warm wood, sticky notes" },
  { key: "cork", label: "Cork Board", blurb: "Pins and tape" },
  { key: "fridge", label: "Fridge", blurb: "Magnets and reminders" },
  { key: "wall", label: "Wall", blurb: "Big and airy" },
  { key: "canvas", label: "Canvas", blurb: "Pan, zoom and link ideas" },
];

export function SpacesScreen() {
  const { data, settings, add } = useApp();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [tpl, setTpl] = useState<Space["template"]>("desk");
  const spaces = data.spaces.filter((s) => !s.deletedAt).sort((a, b) => a.position - b.position);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("new")) setOpen(true);
  }, []);

  const create = () => {
    const now = nowIso();
    const s: Space = { id: uid(), name: name.trim() || SPACE_TEMPLATES.find((t) => t.key === tpl)!.label, template: tpl, position: spaces.length + 1, deletedAt: null, createdAt: now, updatedAt: now };
    add("spaces", s);
    if (tpl !== "canvas") {
      add("spaceItems", {
        id: uid(), spaceId: s.id, kind: "note", text: "Pin ideas, reminders, or chat notes here", color: "butter",
        x: 24, y: 28, rot: -2, scale: 1, z: 1, cardId: null, linksTo: [], createdAt: now, updatedAt: now,
      });
      add("spaceItems", {
        id: uid(), spaceId: s.id, kind: "note", text: "Double-tap any sticky to edit • Drag to move", color: "mint",
        x: 192, y: 56, rot: 2, scale: 1, z: 2, cardId: null, linksTo: [], createdAt: now, updatedAt: now,
      });
    }
    setOpen(false); setName("");
    navigate(`/spaces/${s.id}`);
  };

  return (
    <Page>
      <PageHeader title="Spaces" overline="Make it yours" right={<IconButton label="New space" solid onClick={() => setOpen(true)}><Plus /></IconButton>} />
      {spaces.length === 0 && <EmptyState mood="shy" title="A blank desk" body={say("emptySpaces", settings.chatter)} action={<Button onClick={() => setOpen(true)}>Create a space</Button>} />}
      <div className="grid grid-cols-2 gap-3">
        {spaces.map((s) => {
          const items = data.spaceItems.filter((i) => i.spaceId === s.id);
          return (
            <Link key={s.id} to={`/spaces/${s.id}`} className="surface overflow-hidden" aria-label={s.name}>
              <div className={cn("relative h-36 overflow-hidden", `tex-${s.template}`)}>
                {items.slice(0, 6).map((i) => (
                  <span key={i.id} className={cn("absolute block h-8 w-8 rounded-md shadow", i.kind === "note" ? `c-${i.color}` : "")} style={{ left: `${Math.min(80, (i.x / 380) * 100)}%`, top: `${Math.min(70, (i.y / 600) * 100)}%`, transform: `rotate(${i.rot}deg)` }}>{i.kind === "sticker" && !i.text.startsWith("pip:") ? i.text : ""}</span>
                ))}
              </div>
              <div className="p-3"><p className="font-extrabold">{s.name}</p><p className="caption">{items.length} items · {s.template}</p></div>
            </Link>
          );
        })}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="New space" footer={<Button className="w-full" onClick={create}>Create</Button>}>
        <input className="input mb-4" placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Space name" />
        <div className="grid grid-cols-2 gap-3">
          {SPACE_TEMPLATES.map((t) => (
            <button key={t.key} aria-pressed={tpl === t.key} onClick={() => setTpl(t.key)} className="overflow-hidden rounded-[24px] text-left" style={{ boxShadow: tpl === t.key ? "0 0 0 3px var(--ink)" : "var(--shadow)" }}>
              <div className={cn("h-20", `tex-${t.key}`)} />
              <div className="bg-[var(--paper)] p-2"><p className="font-extrabold">{t.label}</p><p className="caption">{t.blurb}</p></div>
            </button>
          ))}
        </div>
      </Sheet>
    </Page>
  );
}
