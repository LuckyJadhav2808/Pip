import { useEffect, useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { ArrowRight, ChevronLeft, Loader2, X } from "lucide-react";
import { COLORS, PASTELS, type ColorKey, type PipMood } from "@/lib/types";
import { cn, haptic } from "@/lib/utils";
import { Pip, MyPip } from "./Pip";
import { useApp } from "@/lib/store";

/* ------------------------------- buttons --------------------------------- */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "soft" | "danger" | "ghost";
  arrow?: boolean;
  loading?: boolean;
  small?: boolean;
};

export function Button({ variant = "primary", arrow, loading, small, className, children, disabled, onClick, ...rest }: BtnProps) {
  const showArrow = arrow ?? (variant === "primary" || variant === "secondary");
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      onClick={(e) => {
        haptic("light");
        onClick?.(e);
      }}
      className={cn("btn", `btn-${variant === "ghost" ? "soft" : variant}`, small && "btn-sm", className)}
    >
      {loading && <Loader2 className="animate-spin" size={18} aria-hidden />}
      {children}
      {showArrow && !loading && (
        <span className="badge" aria-hidden>
          <ArrowRight size={small ? 15 : 18} strokeWidth={2.5} />
        </span>
      )}
    </button>
  );
}

export function IconButton({ label, children, solid, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; solid?: boolean }) {
  return (
    <button aria-label={label} title={label} {...rest} className={cn("icon-btn", solid && "solid", className)}>
      {children}
    </button>
  );
}

export function Chip({ children, on, onClick, className, color, icon }: { children: ReactNode; on?: boolean; onClick?: () => void; className?: string; color?: ColorKey; icon?: ReactNode }) {
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      {...(onClick ? { onClick, "aria-pressed": !!on, type: "button" as const } : {})}
      className={cn("chip", on && onClick && "on", color && color !== "none" && !on && `c-${color}`, className)}
    >
      {icon}
      {children}
    </Tag>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  const id = useId();
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => { haptic("light"); onChange(o.value); }}>
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="thumb" style={{ inset: 0, top: 0, bottom: 0 }} transition={{ type: "spring", stiffness: 380, damping: 28 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span className="toggle-wrap">
      <button type="button" role="switch" aria-checked={checked} aria-label={label} className="toggle" onClick={() => { haptic("light"); onChange(!checked); }} />
    </span>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} className="check-hit" onClick={(e) => { e.stopPropagation(); haptic("light"); onChange(!checked); }}>
      <span className="check" aria-checked={checked}>{checked && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>}</span>
    </button>
  );
}

export function ColorPicker({ value, onChange, allowNone = true }: { value: ColorKey; onChange: (c: ColorKey) => void; allowNone?: boolean }) {
  const list = allowNone ? COLORS : PASTELS;
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color">
      {list.map((c) => (
        <button key={c} role="radio" aria-checked={value === c} aria-label={c === "none" ? "No color" : c} onClick={() => { haptic("light"); onChange(c); }}
          className="grid h-11 w-11 place-items-center rounded-full" style={{ boxShadow: value === c ? "0 0 0 3px var(--ink)" : "none" }}>
          <span className={cn("block h-8 w-8 rounded-full", `dot-${c}`)} />
        </button>
      ))}
    </div>
  );
}

/* -------------------------------- layout --------------------------------- */
export function PageHeader({ title, back, right, overline, children }: { title: string; back?: boolean | string; right?: ReactNode; overline?: string; children?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-20 -mx-4 mb-2 px-4 pb-2 pt-[calc(var(--safe-t)+14px)] backdrop-blur-md" style={{ background: "color-mix(in srgb, var(--cream) 82%, transparent)" }}>
      <div className="flex items-center gap-3">
        {back && (typeof back === "string" ? (
          <Link to={back} aria-label="Back" className="icon-btn"><ChevronLeft /></Link>
        ) : (
          <IconButton label="Back" onClick={() => navigate(-1)}><ChevronLeft /></IconButton>
        ))}
        <div className="min-w-0 flex-1">
          {overline && <p className="overline">{overline}</p>}
          <h1 className="h1 truncate">{title}</h1>
        </div>
        {right}
      </div>
      {children}
    </header>
  );
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn("px-4 pb-40", className)}>{children}</main>;
}

export function EmptyState({ mood = "happy", title, body, action }: { mood?: PipMood; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <MyPip mood={mood} size={104} />
      <h2 className="h2">{title}</h2>
      {body && <p className="max-w-[28ch] text-ink2">{body}</p>}
      {action}
    </div>
  );
}

export function Skeletons({ n = 4, h = 72 }: { n?: number; h?: number }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ height: h }} />)}
    </div>
  );
}

export function Tile({ children, color = "butter", size = 44 }: { children: ReactNode; color?: ColorKey; size?: number }) {
  return (
    <span className={cn("grid flex-none place-items-center rounded-[16px]", `c-${color}`)} style={{ width: size, height: size }} aria-hidden>
      {children}
    </span>
  );
}

export function ProgressRing({ value, size = 44, stroke = 6, color = "var(--ink)", children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid flex-none place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(value * 100)} percent`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--hair)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value))} style={{ transition: "stroke-dashoffset .5s" }} />
      </svg>
      {children && <span className="absolute text-xs font-extrabold">{children}</span>}
    </span>
  );
}

export function SettingRow({ icon, title, hint, children, onClick }: { icon?: ReactNode; title: string; hint?: string; children?: ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      {icon}
      <div className="min-w-0 flex-1 text-left">
        <p className="font-bold">{title}</p>
        {hint && <p className="caption">{hint}</p>}
      </div>
      {children}
    </>
  );
  return onClick ? (
    <button onClick={onClick} className="flex min-h-14 w-full items-center gap-3 py-1">{inner}</button>
  ) : (
    <div className="flex min-h-14 items-center gap-3 py-1">{inner}</div>
  );
}

/* --------------------------------- sheet ---------------------------------- */
export function Sheet({ open, onClose, title, children, tall, footer }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; tall?: boolean; footer?: ReactNode }) {
  const controls = useDragControls();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <motion.div className="absolute inset-0 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            role="dialog" aria-modal="true" aria-label={title}
            className={cn("relative flex w-full max-w-[560px] flex-col rounded-t-[36px] bg-[var(--cream)] text-[var(--ink)]", tall ? "h-[94dvh]" : "max-h-[90dvh]")}
            style={{ boxShadow: "0 -20px 50px -20px rgba(0,0,0,.4)" }}
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            drag="y" dragControls={controls} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.4 }}
            onDragEnd={(_, i) => i.offset.y > 120 && onClose()}
          >
            <div className="touch-none" onPointerDown={(e) => controls.start(e)}>
              <div className="sheet-handle" />
              <div className="flex items-center justify-between px-5 pb-2 pt-1">
                <h2 className="h2">{title}</h2>
                <IconButton label="Close" onClick={onClose}><X size={20} /></IconButton>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-6">{children}</div>
            {footer && <div className="px-5 pb-[calc(var(--safe-b)+16px)] pt-2">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function ActionList({ items }: { items: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean; hidden?: boolean }[] }) {
  return (
    <ul className="flex flex-col">
      {items.filter((i) => !i.hidden).map((i) => (
        <li key={i.label}>
          <button onClick={i.onClick} className={cn("flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 text-left font-bold", i.danger && "text-[var(--danger-text)]")}>
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]">{i.icon}</span>
            {i.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Confirm({ open, onClose, title, body, confirmLabel = "Delete", onConfirm }: { open: boolean; onClose: () => void; title: string; body: string; confirmLabel?: string; onConfirm: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-col items-center gap-3 pb-4 text-center">
        <Pip mood="shy" size={80} color="blush" />
        <p className="text-ink2">{body}</p>
        <div className="mt-2 flex w-full flex-col gap-2">
          <Button variant="danger" arrow={false} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Button>
          <Button variant="soft" onClick={onClose} arrow={false}>Cancel</Button>
        </div>
      </div>
    </Sheet>
  );
}

export function useChatter() {
  return useApp((s) => s.settings.chatter);
}

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <span className="text-sm font-bold">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="h-2 flex-1 cursor-pointer accent-[var(--ink)]"
      />
      <span className="w-9 text-right text-xs font-extrabold tabular-nums">{value}</span>
    </label>
  );
}

export function ScallopedDivider({ className }: { className?: string }) {
  return (
    <div className={cn("my-3 h-3 w-full overflow-hidden opacity-40", className)} aria-hidden>
      <svg viewBox="0 0 120 12" preserveAspectRatio="none" className="h-full w-full fill-none stroke-[var(--ink)]" strokeWidth="1.5">
        <path d="M0 6 Q 5 0, 10 6 T 20 6 T 30 6 T 40 6 T 50 6 T 60 6 T 70 6 T 80 6 T 90 6 T 100 6 T 110 6 T 120 6" />
      </svg>
    </div>
  );
}
