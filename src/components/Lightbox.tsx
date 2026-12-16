import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Share2, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import { IconButton } from "./ui";
import { MediaImage } from "./MediaImage";
import { loadMediaUrl } from "@/data/media";
import { useApp } from "@/lib/store";
import { download } from "@/lib/utils";
import { toast } from "sonner";

type Props = {
  images: string[];
  index: number | null;
  onClose: () => void;
  onChangeIndex: (i: number) => void;
  onDelete?: (i: number) => void;
};

export function Lightbox({ images, index, onClose, onChangeIndex, onDelete }: Props) {
  const profileId = useApp((s) => s.profileId);
  const [zoom, setZoom] = useState(1);
  const startX = useRef<number | null>(null);

  useEffect(() => {
    setZoom(1);
  }, [index]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && index > 0) onChangeIndex(index - 1);
      if (e.key === "ArrowRight" && index < images.length - 1) onChangeIndex(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, images.length, onClose, onChangeIndex]);

  if (index === null || !images[index]) return null;
  const current = images[index];

  const shareCurrent = async () => {
    const resolved = (await loadMediaUrl(profileId, current, false)) || current;
    try {
      if (navigator.share) {
        const res = await fetch(resolved);
        const blob = await res.blob();
        const file = new File([blob], `pip-photo-${index + 1}.jpg`, { type: blob.type || "image/jpeg" });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] });
          return;
        }
      }
      download(resolved, `pip-photo-${index + 1}.jpg`);
      toast("Photo saved");
    } catch {
      download(resolved, `pip-photo-${index + 1}.jpg`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      onPointerDown={(e) => {
        if (zoom === 1) startX.current = e.clientX;
      }}
      onPointerUp={(e) => {
        if (startX.current === null || zoom !== 1) return;
        const dx = e.clientX - startX.current;
        startX.current = null;
        if (dx < -60 && index < images.length - 1) onChangeIndex(index + 1);
        if (dx > 60 && index > 0) onChangeIndex(index - 1);
      }}
    >
      <div className="flex items-center justify-between px-4 pt-[calc(var(--safe-t)+12px)] pb-2">
        <span className="text-sm font-bold opacity-80">
          {index + 1} / {images.length}
        </span>
        <div className="flex items-center gap-1.5">
          <IconButton
            label="Zoom out"
            className="!bg-white/15 !text-white"
            onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))}
          >
            <ZoomOut size={18} />
          </IconButton>
          <IconButton
            label="Zoom in"
            className="!bg-white/15 !text-white"
            onClick={() => setZoom((z) => Math.min(3, +(z + 0.5).toFixed(1)))}
          >
            <ZoomIn size={18} />
          </IconButton>
          <IconButton label="Share photo" className="!bg-white/15 !text-white" onClick={() => void shareCurrent()}>
            <Share2 size={18} />
          </IconButton>
          {onDelete && (
            <IconButton
              label="Delete photo"
              className="!bg-white/15 !text-white"
              onClick={() => {
                onDelete(index);
                if (images.length <= 1) onClose();
                else if (index >= images.length - 1) onChangeIndex(index - 1);
              }}
            >
              <Trash2 size={18} />
            </IconButton>
          )}
          <IconButton label="Close viewer" className="!bg-white/15 !text-white" onClick={onClose}>
            <X size={20} />
          </IconButton>
        </div>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-auto p-4">
        {index > 0 && (
          <IconButton
            label="Previous image"
            className="absolute left-3 z-10 !bg-white/15 !text-white"
            onClick={() => onChangeIndex(index - 1)}
          >
            <ChevronLeft />
          </IconButton>
        )}
        <div
          className="transition-transform duration-150"
          style={{ transform: `scale(${zoom})` }}
          onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
        >
          <MediaImage src={current} alt={`Photo ${index + 1}`} loading="eager" preferThumb={false} className="max-h-[80dvh] max-w-[92vw] rounded-2xl object-contain" />
        </div>
        {index < images.length - 1 && (
          <IconButton
            label="Next image"
            className="absolute right-3 z-10 !bg-white/15 !text-white"
            onClick={() => onChangeIndex(index + 1)}
          >
            <ChevronRight />
          </IconButton>
        )}
      </div>
    </div>
  );
}
