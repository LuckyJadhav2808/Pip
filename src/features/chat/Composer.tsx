import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  ArrowUp,
  Bell,
  Camera as CameraIcon,
  CheckSquare,
  Clipboard,
  FileText,
  ImagePlus,
  Layers,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { appendPosition, newCard, newMessage, useApp } from "@/lib/store";
import { Chip, IconButton, Sheet } from "@/components/ui";
import { MediaImage } from "@/components/MediaImage";
import { ReminderSheet } from "@/components/ReminderSheet";
import { detectChecklist, detectNaturalReminder, messageText, suggestTag } from "@/lib/smart";
import { summarizeToday } from "@/lib/nlp";
import { createThumbnailDataUrl, saveMediaDataUrl } from "@/data/media";
import { defaultTarget } from "./MessageMenu";
import type { FileAttachment, Message } from "@/lib/types";
import { haptic, nowIso, uid } from "@/lib/utils";
import { say } from "@/copy/pip";

const SLASH_COMMANDS = [
  { cmd: "/todo", hint: "Start a checklist" },
  { cmd: "/remind", hint: "Send & set a reminder" },
  { cmd: "/board", hint: "Send straight as a card" },
  { cmd: "/tag", hint: "Insert #tag" },
  { cmd: "/summarize", hint: "Recap today's notes & cards" },
] as const;

export function Composer({
  editing,
  replyTo,
  onDone,
}: {
  editing: Message | null;
  replyTo: Message | null;
  onDone: () => void;
}) {
  const { data, add, update, settings, openCard, profileId } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [text, setText] = useState("");
  const [imgs, setImgs] = useState<string[]>([]);
  const [files, setFiles] = useState<FileAttachment[]>([]);
  const [listMode, setListMode] = useState(false);
  const [remOpen, setRemOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [sendMenuOpen, setSendMenuOpen] = useState(false);
  const [clipText, setClipText] = useState<string | null>(null);
  const [dismissedClip, setDismissedClip] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const [sending, setSending] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sendPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

  useEffect(() => {
    if (searchParams.get("capture") === "1") {
      setTimeout(() => inputRef.current?.focus(), 120);
      searchParams.delete("capture");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (editing) {
      setText(editing.body);
      setImgs(editing.images);
      setFiles(editing.files ?? []);
      inputRef.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text, listMode]);

  const checkClipboard = async () => {
    try {
      if (!navigator.clipboard?.readText) return;
      const raw = (await navigator.clipboard.readText()).trim();
      if (raw && raw.length >= 4 && raw.length <= 280 && raw !== dismissedClip && raw !== text.trim()) {
        setClipText(raw);
      }
    } catch {
      // Clipboard permission not granted; ignore silently
    }
  };

  const smart = settings.smart;
  const [debouncedText, setDebouncedText] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedText(text), 180);
    return () => clearTimeout(t);
  }, [text]);

  const tagSuggestion = useMemo(
    () =>
      smart && settings.smartTags && debouncedText.length > 5
        ? suggestTag(
            debouncedText,
            data.messages.slice(-150).map((m) => ({ id: m.id, text: messageText(m), tags: m.tags })),
          )
        : null,
    [smart, settings.smartTags, debouncedText, data.messages],
  );
  const detectedDate = useMemo(
    () => (smart && settings.smartReminders && text.length > 4 ? detectNaturalReminder(text) : null),
    [smart, settings.smartReminders, text],
  );
  const canList = useMemo(
    () => smart && settings.smartChecklist && !listMode && (detectChecklist(text)?.length ?? 0) >= 3,
    [smart, settings.smartChecklist, listMode, text],
  );

  // /slash command palette (visible while typing the command token)
  const slashMatches = useMemo(() => {
    if (!text.startsWith("/") || /\s/.test(text)) return [];
    const q = text.toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.cmd.startsWith(q));
  }, [text]);

  // [[wiki-links]] autocomplete
  const wikiMatch = useMemo(() => {
    const m = text.match(/\[\[([^\]]*)$/);
    if (!m) return null;
    const q = m[1].trim().toLowerCase();
    const candidates = data.cards
      .filter((c) => !c.deletedAt && !c.archived && c.title.trim())
      .filter((c) => !q || c.title.toLowerCase().includes(q))
      .slice(0, 5);
    return { query: m[1], candidates };
  }, [text, data.cards]);

  const send = async (opts?: { asCard?: boolean; openRemind?: boolean }) => {
    const body = text.trim();
    if (!body && imgs.length === 0 && files.length === 0) return;
    if (sending) return;
    setSending(true);
    try {
      const checklistItems = listMode
        ? body
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean)
            .map((t) => ({ id: uid(), text: t, done: false }))
        : [];
      const kind: Message["kind"] = checklistItems.length ? "checklist" : "text";

      if (editing) {
        update("messages", editing.id, {
          body,
          images: imgs,
          files,
          tags: [...new Set((body.match(/#([a-z0-9_-]+)/gi) ?? []).map((s) => s.slice(1).toLowerCase()))],
        });
        const nextTitle = (body || checklistItems[0]?.text || "Reminder").slice(0, 60);
        data.reminders
          .filter((r) => r.refType === "message" && r.refId === editing.id)
          .forEach((r) => update("reminders", r.id, { title: nextTitle }));
        toast("Updated");
        onDone();
      } else if (/^\/summarize(\s+today)?$/i.test(body)) {
        const recap = summarizeToday(data);
        add("messages", newMessage({ body: recap, color: "lilac" }));
        toast("Today's recap added");
      } else if (/^\/remind(\s+|$)/i.test(body)) {
        const remBody = body.replace(/^\/remind\s*/i, "").trim();
        if (!remBody) {
          setText("");
          setRemOpen(true);
          return;
        }
        const parsed = detectNaturalReminder(remBody);
        const when = parsed?.date ?? new Date(Date.now() + 3600_000);
        const msg = newMessage({
          body: remBody,
          color: settings.defaultColor,
          replyTo: replyTo?.id ?? null,
        });
        add("messages", msg);
        const now = nowIso();
        add("reminders", {
          id: uid(),
          title: remBody.slice(0, 60),
          remindAt: when.toISOString(),
          repeat: parsed?.repeat ?? "none",
          done: false,
          refType: "message",
          refId: msg.id,
          createdAt: now,
          updatedAt: now,
        });
        toast(say("reminder", settings.chatter) || "Reminder set", {
          description: format(when, "EEE d MMM, h:mm a"),
        });
      } else if (/^(what did i save|find my|show me)\b/i.test(body)) {
        const q = body
          .replace(/^(what did i save( about)?|find my|show me)\s+/i, "")
          .replace(/\?+$/, "")
          .trim();
        navigate(`/search?q=${encodeURIComponent(q || body)}`);
      } else {
        const msg = newMessage({
          body: listMode ? "" : body,
          kind,
          images: imgs,
          files,
          checklist: checklistItems,
          color: settings.defaultColor,
          replyTo: replyTo?.id ?? null,
        });

        if (opts?.asCard) {
          const target = defaultTarget();
          const card = newCard({
            title: (body || checklistItems[0]?.text || files[0]?.name || "Note").split("\n")[0].slice(0, 48),
            body: listMode ? "" : body,
            checklist: checklistItems,
            images: imgs,
            files,
            tags: msg.tags,
            color: msg.color,
            boardId: target.boardId,
            columnId: target.columnId,
            position: appendPosition(target.columnId),
          });
          add("cards", card);
          msg.cardId = card.id;
          add("messages", msg);
          toast(say("card", settings.chatter) || "Card created", {
            action: { label: "View", onClick: () => openCard(card.id) },
          });
        } else {
          add("messages", msg);
          if (opts?.openRemind) {
            const when = detectedDate?.date ?? new Date(Date.now() + 3600_000);
            const now = nowIso();
            add("reminders", {
              id: uid(),
              title: body.slice(0, 60) || "Reminder",
              remindAt: when.toISOString(),
              repeat: detectedDate?.repeat ?? "none",
              done: false,
              refType: "message",
              refId: msg.id,
              createdAt: now,
              updatedAt: now,
            });
            toast(say("reminder", settings.chatter) || "Reminder set");
          } else {
            if (detectedDate && detectedDate.repeat !== "none") {
              const now = nowIso();
              add("reminders", {
                id: uid(),
                title: body.slice(0, 60) || "Reminder",
                remindAt: detectedDate.date.toISOString(),
                repeat: detectedDate.repeat,
                done: false,
                refType: "message",
                refId: msg.id,
                createdAt: now,
                updatedAt: now,
              });
              toast(`Recurring reminder set (${detectedDate.label})`);
            } else {
              const line = say("saved", settings.chatter);
              if (line) toast(line);
            }
          }
        }
        void haptic("light");
      }
      setText("");
      setImgs([]);
      setFiles([]);
      setListMode(false);
      setDismissed(false);
      setClipText(null);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save note");
    } finally {
      setSending(false);
    }
  };

  const storeImageDataUrl = async (rawDataUrl: string) => {
    const thumb = await createThumbnailDataUrl(rawDataUrl, 320);
    const ref = await saveMediaDataUrl(profileId, thumb || rawDataUrl);
    setImgs((p) => [...p, ref]);
  };

  const onPickPhotos = async (fl: FileList | null) => {
    if (!fl) return;
    for (const f of Array.from(fl).slice(0, 6)) {
      const dataUrl = await downscaleImage(f, 1400);
      await storeImageDataUrl(dataUrl);
    }
  };

  const onPickFiles = async (fl: FileList | null) => {
    if (!fl) return;
    for (const f of Array.from(fl).slice(0, 4)) {
      if (f.size > 15 * 1024 * 1024) {
        toast.error(`${f.name} is over 15 MB`);
        continue;
      }
      const dataUrl = await readAsDataUrl(f);
      const ref = await saveMediaDataUrl(profileId, dataUrl);
      setFiles((prev) => [
        ...prev,
        { id: uid(), name: f.name, mime: f.type || "application/octet-stream", size: f.size, ref },
      ]);
    }
  };

  const takePhoto = async () => {
    setAttachOpen(false);
    try {
      if (Capacitor.isNativePlatform()) {
        const photo = await Camera.getPhoto({
          quality: 85,
          allowEditing: false,
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Camera,
        });
        if (photo.dataUrl) await storeImageDataUrl(photo.dataUrl);
      } else {
        photoRef.current?.click();
      }
    } catch {
      toast("Camera unavailable");
    }
  };

  const applySlash = (cmd: (typeof SLASH_COMMANDS)[number]["cmd"]) => {
    if (cmd === "/todo") {
      setListMode(true);
      setText("");
    } else if (cmd === "/remind") {
      const rest = text.replace(/^\/\S*\s*/, "").trim();
      setText(rest);
      setRemOpen(true);
    } else if (cmd === "/board") {
      setText("");
      toast("Tip: long-press Send to post straight as a card");
    } else if (cmd === "/tag") {
      setText("#");
    } else if (cmd === "/summarize") {
      setText("/summarize today");
    }
    inputRef.current?.focus();
  };

  const insertWikiLink = (title: string) => {
    setText((prev) => prev.replace(/\[\[([^\]]*)$/, `[[${title}]] `));
    inputRef.current?.focus();
  };

  const hasContent = text.trim().length > 0 || imgs.length > 0 || files.length > 0;

  return (
    <div
      role="region"
      aria-label="Composer"
      className="fixed left-1/2 z-30 w-[min(100%,560px)] -translate-x-1/2 px-3"
      style={{ bottom: "calc(92px + var(--safe-b))" }}
    >
      {/* Slash commands floating palette */}
      {!dismissed && slashMatches.length > 0 && (
        <div
          role="listbox"
          aria-label="Slash commands"
          className="mb-2 overflow-hidden rounded-2xl border border-[var(--hair)] bg-[var(--paper)] p-1.5 shadow-[var(--shadow-lg)]"
        >
          <p className="px-2.5 pb-1 pt-0.5 text-[11px] font-extrabold uppercase tracking-wider text-ink2">
            Commands
          </p>
          <div className="flex flex-col gap-1">
            {slashMatches.map((c) => (
              <button
                key={c.cmd}
                type="button"
                role="option"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => applySlash(c.cmd)}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--cream)] active:bg-[var(--cream)]"
              >
                <span className="rounded-lg bg-[var(--ink)] px-2 py-0.5 font-mono text-xs font-extrabold text-[var(--cream)]">
                  {c.cmd}
                </span>
                <span className="flex-1 text-sm font-bold text-ink">{c.hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Smart / clipboard / wiki-link suggestions */}
      {!dismissed && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1">
          {clipText && (
            <Chip
              color="butter"
              icon={<Clipboard size={13} />}
              onClick={() => {
                setText((p) => (p ? `${p}\n${clipText}` : clipText));
                setDismissedClip(clipText);
                setClipText(null);
              }}
            >
              Save copied text?
            </Chip>
          )}
          {wikiMatch?.candidates.map((c) => (
            <Chip key={c.id} color="sky" onClick={() => insertWikiLink(c.title)}>
              [[{c.title.slice(0, 24)}]]
            </Chip>
          ))}
          {detectedDate && (
            <Chip
              color="sky"
              icon={<Bell size={13} />}
              onClick={() => {
                const now = nowIso();
                add("reminders", {
                  id: uid(),
                  title: text.trim().slice(0, 60),
                  remindAt: detectedDate.date.toISOString(),
                  repeat: detectedDate.repeat,
                  done: false,
                  refType: "message",
                  refId: "",
                  createdAt: now,
                  updatedAt: now,
                });
                toast(say("reminder", settings.chatter) || "Reminder set");
                setDismissed(true);
              }}
            >
              Remind {detectedDate.label}{detectedDate.repeat !== "none" ? ` (${detectedDate.repeat})` : ""}
            </Chip>
          )}
          {tagSuggestion && (
            <Chip
              color="lilac"
              icon={<Sparkles size={12} />}
              onClick={() => setText((p) => `${p.trim()} #${tagSuggestion.tag}`)}
            >
              +{tagSuggestion.tag}
            </Chip>
          )}
          {canList && (
            <Chip color="mint" icon={<CheckSquare size={12} />} onClick={() => setListMode(true)}>
              Turn into checklist
            </Chip>
          )}
        </div>
      )}

      {(replyTo || editing) && (
        <div className="mb-1.5 flex items-center justify-between rounded-2xl bg-[var(--paper)] px-3 py-1.5 text-sm shadow">
          <span className="truncate font-bold text-ink2">
            {editing ? "Editing note" : `Replying to: ${replyTo?.body.slice(0, 40) || "note"}`}
          </span>
          <button aria-label="Cancel" onClick={onDone} className="p-1">
            <X size={16} />
          </button>
        </div>
      )}

      {(imgs.length > 0 || files.length > 0) && (
        <div className="mb-1.5 flex flex-wrap items-center gap-2 px-1">
          {imgs.map((s, i) => (
            <div key={`img-${i}`} className="relative h-14 w-14 overflow-hidden rounded-2xl border-2 border-white shadow">
              <MediaImage src={s} alt="" loading="eager" className="h-full w-full object-cover" />
              <button
                aria-label="Remove image"
                onClick={() => setImgs((p) => p.filter((_, j) => j !== i))}
                className="absolute right-0.5 top-0.5 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white"
              >
                <X size={12} />
              </button>
            </div>
          ))}
          {files.map((f, i) => (
            <span key={f.id} className="chip c-sky">
              <FileText size={13} />
              <span className="max-w-[120px] truncate">{f.name}</span>
              <button aria-label={`Remove ${f.name}`} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-end gap-1.5 rounded-[28px] border border-[var(--hair)] bg-[var(--paper)] p-1.5 shadow-[var(--shadow)]">
        <IconButton label="Add attachment or tool" onPointerDown={(e) => e.preventDefault()} onClick={() => setAttachOpen(true)}>
          <Plus size={20} />
        </IconButton>
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void onPickPhotos(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            void onPickFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          onFocus={() => void checkClipboard()}
          onChange={(e) => {
            setText(e.target.value);
            setDismissed(false);
          }}
          onPaste={(e) => {
            const img = Array.from(e.clipboardData.items).find((it) => it.type.startsWith("image/"));
            const f = img?.getAsFile();
            if (f) {
              e.preventDefault();
              void downscaleImage(f, 1400).then((d) => storeImageDataUrl(d));
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && settings.enterToSend) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={listMode ? "One item per line…" : "Write a note…"}
          aria-label="Message"
          className="max-h-32 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-[16px] leading-normal outline-none placeholder:text-ink2"
        />

        <IconButton
          label={listMode ? "Plain text" : "Checklist"}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => setListMode((v) => !v)}
          className={listMode ? "!bg-[var(--mint)] !text-black" : ""}
        >
          <CheckSquare size={18} />
        </IconButton>

        <IconButton
          label="Send"
          solid
          disabled={!hasContent || sending}
          onPointerDown={(e) => {
            e.preventDefault();
            if (!hasContent) return;
            longPressedRef.current = false;
            sendPressTimer.current = setTimeout(() => {
              longPressedRef.current = true;
              void haptic("medium");
              setSendMenuOpen(true);
            }, 450);
          }}
          onPointerUp={() => {
            if (sendPressTimer.current) {
              clearTimeout(sendPressTimer.current);
              sendPressTimer.current = null;
            }
          }}
          onPointerCancel={() => {
            if (sendPressTimer.current) {
              clearTimeout(sendPressTimer.current);
              sendPressTimer.current = null;
            }
          }}
          onPointerLeave={() => {
            if (sendPressTimer.current) {
              clearTimeout(sendPressTimer.current);
              sendPressTimer.current = null;
            }
          }}
          onClick={() => {
            if (longPressedRef.current) {
              longPressedRef.current = false;
              return;
            }
            void send();
          }}
        >
          <ArrowUp size={20} />
        </IconButton>
      </div>

      <Sheet open={attachOpen} onClose={() => setAttachOpen(false)} title="Attach or insert">
        <div className="grid grid-cols-3 gap-2.5">
          <button
            className="surface flex min-h-24 flex-col items-center justify-center gap-2 p-3 font-bold"
            onClick={() => void takePhoto()}
          >
            <span className="grid h-10 w-10 place-items-center rounded-2xl c-butter"><CameraIcon size={20} /></span>
            Camera
          </button>
          <button
            className="surface flex min-h-24 flex-col items-center justify-center gap-2 p-3 font-bold"
            onClick={() => {
              setAttachOpen(false);
              photoRef.current?.click();
            }}
          >
            <span className="grid h-10 w-10 place-items-center rounded-2xl c-blush"><ImagePlus size={20} /></span>
            Photos
          </button>
          <button
            className="surface flex min-h-24 flex-col items-center justify-center gap-2 p-3 font-bold"
            onClick={() => {
              setAttachOpen(false);
              fileRef.current?.click();
            }}
          >
            <span className="grid h-10 w-10 place-items-center rounded-2xl c-sky"><FileText size={20} /></span>
            File
          </button>
          <button
            className="surface flex min-h-24 flex-col items-center justify-center gap-2 p-3 font-bold"
            onClick={() => {
              setAttachOpen(false);
              setListMode(true);
              inputRef.current?.focus();
            }}
          >
            <span className="grid h-10 w-10 place-items-center rounded-2xl c-mint"><CheckSquare size={20} /></span>
            Checklist
          </button>
          <button
            className="surface flex min-h-24 flex-col items-center justify-center gap-2 p-3 font-bold"
            onClick={() => {
              setAttachOpen(false);
              setRemOpen(true);
            }}
          >
            <span className="grid h-10 w-10 place-items-center rounded-2xl c-lilac"><Bell size={20} /></span>
            Reminder
          </button>
          <button
            className="surface flex min-h-24 flex-col items-center justify-center gap-2 p-3 font-bold"
            onClick={() => {
              setAttachOpen(false);
              setText("/");
              setTimeout(() => inputRef.current?.focus(), 60);
            }}
          >
            <span className="grid h-10 w-10 place-items-center rounded-2xl c-peach font-mono text-lg font-black">/</span>
            Commands
          </button>
        </div>
      </Sheet>

      <Sheet open={sendMenuOpen} onClose={() => setSendMenuOpen(false)} title="Send options">
        <div className="flex flex-col gap-2">
          <button
            className="surface flex min-h-14 items-center gap-3 px-4 font-bold"
            onClick={() => {
              setSendMenuOpen(false);
              void send({ asCard: true });
            }}
          >
            <Layers size={18} /> Send as board card
          </button>
          <button
            className="surface flex min-h-14 items-center gap-3 px-4 font-bold"
            onClick={() => {
              setSendMenuOpen(false);
              void send({ openRemind: true });
            }}
          >
            <Bell size={18} /> Send + remind
          </button>
        </div>
      </Sheet>

      <ReminderSheet
        open={remOpen}
        onClose={() => setRemOpen(false)}
        title={text.trim() || "Reminder"}
        refType="message"
        refId=""
        onSaved={() => setText("")}
      />
    </div>
  );
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result ?? ""));
    fr.onerror = () => rej(fr.error ?? new Error("File read failed"));
    fr.readAsDataURL(file);
  });
}

function downscaleImage(file: File, maxDim: number): Promise<string> {
  return new Promise((res) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL("image/jpeg", 0.82));
    };
    img.src = url;
  });
}
