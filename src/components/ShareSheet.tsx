"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { toPng } from "html-to-image";
import { Copy, Download, Share2 } from "lucide-react";
import { Button, Chip, Sheet, Toggle } from "./ui";
import { Pip } from "./Pip";
import { useApp } from "@/lib/store";
import { download } from "@/lib/utils";

const STYLES = ["Sticky", "Paper", "Pastel", "Dark"] as const;

export function ShareSheet({ open, onClose, title, body }: { open: boolean; onClose: () => void; title?: string; body: string }) {
  const [style, setStyle] = useState<(typeof STYLES)[number]>("Sticky");
  const [sticker, setSticker] = useState(true);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { pipColor, pipAccessory } = useApp((s) => s.settings);

  const cls = { Sticky: "c-butter -rotate-1", Paper: "bg-white text-[#111] border border-black/10", Pastel: "c-blush", Dark: "bg-[#17150f] text-[#f7f3ef]" }[style];

  const render = async () => {
    if (!ref.current) throw new Error("no node");
    return toPng(ref.current, { pixelRatio: 2, cacheBust: true, backgroundColor: "transparent" });
  };
  const share = async () => {
    setBusy(true);
    try {
      const url = await render();
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], "pip-note.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: title || "Pip note" });
      else {
        download("pip-note.png", blob, "image/png");
        toast("Saved as PNG");
      }
    } catch {
      toast.error("Couldn't make the image");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Share card" tall footer={
      <div className="flex gap-2">
        <Button variant="soft" arrow={false} onClick={async () => { await navigator.clipboard?.writeText(`${title ? title + "\n" : ""}${body}`); toast("Copied"); }}><Copy size={18} />Copy</Button>
        <Button variant="soft" arrow={false} loading={busy} onClick={async () => { const u = await render(); const b = await (await fetch(u)).blob(); download("pip-note.png", b, "image/png"); }}><Download size={18} />Save</Button>
        <Button className="flex-1" loading={busy} onClick={share}><Share2 size={18} />Share</Button>
      </div>
    }>
      <div className="mb-4 flex flex-wrap gap-2">{STYLES.map((s) => <Chip key={s} on={style === s} onClick={() => setStyle(s)}>{s}</Chip>)}</div>
      <div className="mb-4 flex items-center justify-between"><span className="font-bold">Pip sticker &amp; watermark</span><Toggle label="Pip sticker" checked={sticker} onChange={setSticker} /></div>
      <div className="flex justify-center rounded-[28px] p-6 s-lilac">
        <div ref={ref} className={`relative w-full max-w-[320px] rounded-[28px] p-6 pb-10 shadow-lg ${cls}`}>
          {title && <h3 className="font-display mb-2 text-2xl font-semibold">{title}</h3>}
          <p className="whitespace-pre-wrap text-lg font-semibold">{body}</p>
          {sticker && (
            <div className="absolute -bottom-6 right-3 flex items-end gap-2">
              <span className="mb-2 rounded-full bg-black/10 px-2 py-0.5 text-xs font-extrabold">made with Pip</span>
              <Pip size={64} color={pipColor} accessory={pipAccessory} animate={false} mood="wink" />
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
