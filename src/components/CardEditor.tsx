"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Archive, Bold, Bell, Copy, Eye, ImagePlus, Italic, Link2, List, Plus, Share2, Trash2, X, Pencil } from "lucide-react";
import { useApp, archiveItem, boardColumns, duplicateCard, moveCardTo, softDelete } from "@/lib/store";
import { Button, Checkbox, Chip, ColorPicker, IconButton, ProgressRing, Sheet } from "./ui";
import { Markdown } from "./Markdown";
import { MediaImage } from "./MediaImage";
import { Lightbox } from "./Lightbox";
import { ShareSheet } from "./ShareSheet";
import { ReminderSheet } from "./ReminderSheet";
import { createThumbnailDataUrl, saveMediaDataUrl } from "@/data/media";
import { cardText, related } from "@/lib/smart";
import { downscaleImage, nowIso, uid } from "@/lib/utils";
import { say } from "@/copy/pip";
import type { Card } from "@/lib/types";

export function CardEditorHost() {
  const cardId = useApp((s) => s.cardId);
  const card = useApp((s) => s.data.cards.find((c) => c.id === s.cardId));
  const openCard = useApp((s) => s.openCard);
  return <CardEditorSheet key={cardId ?? "none"} card={card} open={!!cardId && !!card} onClose={() => openCard(null)} />;
}

function CardEditorSheet({ card, open, onClose }: { card?: Card; open: boolean; onClose: () => void }) {
  const { data, update, settings, openCard, profileId } = useApp();
  const [title, setTitle] = useState(card?.title ?? "");
  const [body, setBody] = useState(card?.body ?? "");
  const [preview, setPreview] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [newItem, setNewItem] = useState("");
  const [share, setShare] = useState(false);
  const [rem, setRem] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const latest = useRef({ title, body });
  latest.current = { title, body };

  useEffect(() => {
    if (!card) return;
    const t = setTimeout(() => {
      if (title !== card.title || body !== card.body) update("cards", card.id, { title, body });
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, body]);

  const relatedCards = useMemo(() => {
    if (!card || !settings.smart || !settings.smartRelated) return [];
    const pool = data.cards.filter((c) => !c.deletedAt).map((c) => ({ id: c.id, text: cardText(c) }));
    return related(card.id, cardText(card), pool, 3);
  }, [card, data.cards, settings.smart, settings.smartRelated]);

  const backlinks = useMemo(() => {
    const t = card?.title.trim().toLowerCase();
    if (!t) return [];
    const needle = `[[${t}]]`;
    const cards = data.cards
      .filter((c) => !c.deletedAt && c.id !== card!.id && c.body.toLowerCase().includes(needle))
      .map((c) => ({ id: c.id, label: c.title || "Untitled card", kind: "card" as const }));
    const msgs = data.messages
      .filter((m) => !m.deletedAt && m.body.toLowerCase().includes(needle))
      .map((m) => ({ id: m.id, label: m.body.slice(0, 40), kind: "message" as const }));
    return [...cards, ...msgs];
  }, [card, data.cards, data.messages]);

  if (!card) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;

  const close = () => {
    const { title: t, body: b } = latest.current;
    if (t !== card.title || b !== card.body) update("cards", card.id, { title: t, body: b });
    onClose();
  };
  const patch = (p: Partial<Card>) => update("cards", card.id, p);
  const done = card.checklist.filter((c) => c.done).length;
  const boards = data.boards.filter((b) => !b.deletedAt && !b.archived);
  const cols = card.boardId ? boardColumns(card.boardId) : [];

  const wrap = (before: string, after = before) => {
    const el = bodyRef.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const next = body.slice(0, s) + before + (body.slice(s, e) || "text") + after + body.slice(e);
    setBody(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + before.length, s + before.length + (e - s || 4)); });
  };
  const bullet = () => {
    const el = bodyRef.current;
    const pos = el?.selectionStart ?? body.length;
    const lineStart = body.lastIndexOf("\n", pos - 1) + 1;
    setBody(body.slice(0, lineStart) + "- " + body.slice(lineStart));
  };
  const addImages = async (files: FileList | File[]) => {
    const imgs: string[] = [];
    for (const f of Array.from(files)) {
      if (f.type.startsWith("image/")) {
        const raw = await downscaleImage(f, settings.imageMax);
        const thumb = await createThumbnailDataUrl(raw, 320);
        imgs.push(await saveMediaDataUrl(profileId, thumb || raw));
      }
    }
    if (imgs.length) patch({ images: [...card.images, ...imgs] });
  };
  const addTag = () => {
    const t = tagInput.trim().replace(/^#/, "").toLowerCase();
    if (t && !card.tags.includes(t)) patch({ tags: [...card.tags, t] });
    setTagInput("");
  };
  const addItem = () => {
    if (!newItem.trim()) return;
    patch({ checklist: [...card.checklist, { id: uid(), text: newItem.trim(), done: false }] });
    setNewItem("");
  };

  return (
    <>
      <Sheet open={open} onClose={close} tall title="Card">
        <div className="flex flex-col gap-5 pb-4">
          <div className="flex items-start gap-2">
            <Checkbox checked={!!card.doneAt} label="Mark done" onChange={(v) => { patch({ doneAt: v ? nowIso() : null }); if (v) toast(say("done", settings.chatter) || "Done"); }} />
            <input className="w-full bg-transparent py-2 font-display text-2xl font-semibold outline-none placeholder:text-[var(--ink-3)]" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
          </div>

          <section aria-label="Notes">
            <div className="mb-2 flex items-center gap-1">
              <IconButton label="Bold" onClick={() => wrap("**")}><Bold size={18} /></IconButton>
              <IconButton label="Italic" onClick={() => wrap("*")}><Italic size={18} /></IconButton>
              <IconButton label="Bulleted list" onClick={bullet}><List size={18} /></IconButton>
              <IconButton label="Link" onClick={() => wrap("[", "](https://)")}><Link2 size={18} /></IconButton>
              <IconButton label="Add image" onClick={() => fileRef.current?.click()}><ImagePlus size={18} /></IconButton>
              <span className="flex-1" />
              <IconButton label={preview ? "Edit" : "Preview"} onClick={() => setPreview(!preview)}>{preview ? <Pencil size={18} /> : <Eye size={18} />}</IconButton>
            </div>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && addImages(e.target.files)} />
            {preview && settings.markdown ? (
              <div className={`min-h-28 rounded-[20px] p-4 s-${card.color}`}>
                <Markdown
                  text={body || "Nothing here yet."}
                  onWikiLink={(targetTitle) => {
                    const found = data.cards.find((c) => !c.deletedAt && c.title.trim().toLowerCase() === targetTitle.toLowerCase());
                    if (found) {
                      close();
                      setTimeout(() => openCard(found.id), 350);
                    } else {
                      toast(`No card named "${targetTitle}"`);
                    }
                  }}
                />
              </div>
            ) : (
              <textarea ref={bodyRef} className="input min-h-32" placeholder="Add details. Markdown works: **bold**, *italic*, - lists" value={body} onChange={(e) => setBody(e.target.value)}
                onPaste={(e) => { const files = Array.from(e.clipboardData.files); if (files.length) { e.preventDefault(); void addImages(files); } }} aria-label="Details" />
            )}
          </section>

          {card.images.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {card.images.map((src, i) => (
                <div key={i} className="relative aspect-square overflow-hidden rounded-[20px]">
                  <button type="button" className="h-full w-full p-0" onClick={() => setLightboxIdx(i)} aria-label={`View attachment ${i + 1}`}>
                    <MediaImage src={src} alt={`Attachment ${i + 1}`} className="h-full w-full object-cover" />
                  </button>
                  <button aria-label="Remove image" className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white" onClick={() => patch({ images: card.images.filter((_, j) => j !== i) })}><X size={16} /></button>
                </div>
              ))}
            </div>
          )}

          <section aria-label="Checklist">
            <div className="mb-2 flex items-center gap-3">
              <ProgressRing value={card.checklist.length ? done / card.checklist.length : 0} size={40}>{card.checklist.length ? `${done}` : "·"}</ProgressRing>
              <h3 className="h2">Checklist</h3>
            </div>
            {card.checklist.map((it) => (
              <div key={it.id} className="flex items-center">
                <Checkbox checked={it.done} label={it.text} onChange={(v) => patch({ checklist: card.checklist.map((x) => (x.id === it.id ? { ...x, done: v } : x)) })} />
                <input className="min-h-11 flex-1 bg-transparent outline-none" style={{ textDecoration: it.done ? "line-through" : "none", opacity: it.done ? 0.55 : 1 }} value={it.text} aria-label="Checklist item"
                  onChange={(e) => patch({ checklist: card.checklist.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)) })} />
                <IconButton label="Remove item" onClick={() => patch({ checklist: card.checklist.filter((x) => x.id !== it.id) })}><X size={16} /></IconButton>
              </div>
            ))}
            <div className="flex gap-2">
              <input className="input" placeholder="Add an item" value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addItem()} aria-label="New checklist item" />
              <IconButton label="Add item" solid onClick={addItem}><Plus /></IconButton>
            </div>
          </section>

          <section aria-label="Color"><p className="overline mb-2">Color</p><ColorPicker value={card.color} onChange={(c) => patch({ color: c })} /></section>

          <section aria-label="Tags">
            <p className="overline mb-2">Tags</p>
            <div className="mb-2 flex flex-wrap gap-2">
              {card.tags.map((t) => <Chip key={t} className="tag-chip c-lilac" onClick={() => patch({ tags: card.tags.filter((x) => x !== t) })} icon={<span>#</span>}>{t}<X size={12} /></Chip>)}
            </div>
            <input className="input" placeholder="Add tag, press Enter" value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTag()} aria-label="New tag" />
          </section>

          <section aria-label="Due date" className="flex flex-col gap-2">
            <p className="overline">Due</p>
            <div className="flex gap-2">
              <input type="datetime-local" className="input" value={card.dueAt ? format(new Date(card.dueAt), "yyyy-MM-dd'T'HH:mm") : ""} onChange={(e) => patch({ dueAt: e.target.value ? new Date(e.target.value).toISOString() : null })} aria-label="Due date" />
              {card.dueAt && <IconButton label="Clear due date" onClick={() => patch({ dueAt: null })}><X /></IconButton>}
            </div>
            <Button small variant="soft" arrow={false} onClick={() => setRem(true)}><Bell size={16} />Remind me</Button>
          </section>

          <section aria-label="Placement" className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1"><span className="overline">Board</span>
              <select className="input" value={card.boardId ?? ""} onChange={(e) => { const b = e.target.value || null; const c = b ? boardColumns(b)[0]?.id ?? null : null; moveCardTo(card.id, b, c); }}>
                <option value="">Inbox (no board)</option>
                {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></label>
            <label className="flex flex-col gap-1"><span className="overline">Move to…</span>
              <select className="input" disabled={!card.boardId} value={card.columnId ?? ""} onChange={(e) => moveCardTo(card.id, card.boardId, e.target.value)}>
                {cols.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
          </section>

          {backlinks.length > 0 && (
            <section aria-label="Backlinks" className="rounded-[24px] p-4 s-sky">
              <p className="overline mb-2">Backlinks</p>
              <div className="flex flex-col gap-1">
                {backlinks.map((b) =>
                  b.kind === "card" ? (
                    <button key={b.id} className="min-h-11 text-left font-bold underline" onClick={() => { close(); setTimeout(() => openCard(b.id), 350); }}>
                      {b.label}
                    </button>
                  ) : (
                    <p key={b.id} className="py-1 text-sm font-semibold text-ink2">Chat: {b.label}</p>
                  ),
                )}
              </div>
            </section>
          )}
          {relatedCards.length > 0 && (
            <section aria-label="Related" className="rounded-[24px] p-4 s-mint">
              <p className="overline mb-2">Related · similar wording</p>
              <div className="flex flex-col gap-1">
                {relatedCards.map((r) => {
                  const c = data.cards.find((x) => x.id === r.item.id);
                  return c ? <button key={c.id} className="min-h-11 text-left font-bold underline" onClick={() => { close(); setTimeout(() => openCard(c.id), 350); }}>{c.title || "Untitled"}</button> : null;
                })}
              </div>
            </section>
          )}

          <p className="caption">Created {format(new Date(card.createdAt), "MMM d, h:mm a")} · Updated {format(new Date(card.updatedAt), "MMM d, h:mm a")}</p>

          <div className="flex flex-wrap gap-2">
            <Button small variant="soft" arrow={false} onClick={() => { const c = duplicateCard(card); toast("Duplicated"); close(); setTimeout(() => openCard(c.id), 350); }}><Copy size={16} />Duplicate</Button>
            <Button small variant="soft" arrow={false} onClick={() => setShare(true)}><Share2 size={16} />Share</Button>
            <Button small variant="soft" arrow={false} onClick={() => { archiveItem("cards", card.id); close(); }}><Archive size={16} />Archive</Button>
            <Button small variant="danger" arrow={false} onClick={() => { softDelete("cards", card.id); close(); }}><Trash2 size={16} />Delete</Button>
          </div>
        </div>
      </Sheet>
      <ShareSheet open={share} onClose={() => setShare(false)} title={card.title} body={card.body || card.checklist.map((c) => `${c.done ? "✓" : "○"} ${c.text}`).join("\n")} />
      <ReminderSheet open={rem} onClose={() => setRem(false)} title={card.title} refType="card" refId={card.id} />
      <Lightbox
        images={card.images}
        index={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onChangeIndex={setLightboxIdx}
        onDelete={(idx) => patch({ images: card.images.filter((_, j) => j !== idx) })}
      />
    </>
  );
}
