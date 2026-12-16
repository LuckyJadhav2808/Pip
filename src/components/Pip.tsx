import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import type { PipAccessory, PipColor, PipMood } from "@/lib/types";
import { useApp } from "@/lib/store";
import { haptic } from "@/lib/utils";
import { playSound } from "@/lib/sound";
import { fireConfetti } from "@/lib/stats";

type Props = {
  mood?: PipMood;
  color?: PipColor;
  accessory?: PipAccessory;
  size?: number;
  animate?: boolean;
  className?: string;
  label?: string;
};

const INK = "#111111";

export function Pip({ mood = "happy", color = "butter", accessory = "none", size = 96, animate = true, className, label }: Props) {
  const id = useId();
  const reduce = useApp((s) => s.settings.reduceMotion);
  const live = animate && !reduce;
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [offscreen, setOffscreen] = useState(false);
  const [tickled, setTickled] = useState(false);
  const taps = useRef<{ count: number; last: number }>({ count: 0, last: 0 });
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!live || offscreen) return;
    const onMove = (e: PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 160) * 3.2;
      setLook({ x: (dx / d) * k, y: (dy / d) * k });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [live, offscreen]);

  const onTapPip = () => {
    if (!animate) return;
    const now = Date.now();
    taps.current.count = now - taps.current.last < 900 ? taps.current.count + 1 : 1;
    taps.current.last = now;
    haptic("light");
    playSound("pop");
    if (taps.current.count >= 5) {
      taps.current.count = 0;
      setTickled(true);
      void fireConfetti();
      toast("Hehe, that tickles!");
      setTimeout(() => setTickled(false), 1800);
    }
  };

  const activeMood: PipMood = tickled ? "party" : mood;

  const fill = `var(--${color})`;
  const eyeY = activeMood === "thinking" ? 58 : 62;
  const closed = activeMood === "sleepy";
  const eyeL = closed ? (
    <path d="M40 63 Q46 69 52 63" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />
  ) : (
    <ellipse cx="46" cy={eyeY} rx={activeMood === "shy" ? 4.2 : 5} ry={activeMood === "shy" ? 6 : 7.5} fill={INK} />
  );
  const eyeR = closed ? (
    <path d="M68 63 Q74 69 80 63" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />
  ) : activeMood === "wink" ? (
    <path d="M68 64 Q74 57 80 64" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />
  ) : (
    <ellipse cx="74" cy={eyeY} rx={activeMood === "shy" ? 4.2 : 5} ry={activeMood === "shy" ? 6 : 7.5} fill={INK} />
  );

  const mouth: Record<PipMood, React.ReactNode> = {
    happy: <path d="M52 80 Q60 89 68 80" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />,
    wink: <path d="M52 80 Q60 89 68 80" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />,
    sleepy: <ellipse cx="60" cy="82" rx="3.5" ry="4" fill={INK} />,
    thinking: <path d="M54 82 H67" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />,
    party: <path d="M50 77 Q60 96 70 77 Z" fill={INK} stroke={INK} strokeWidth="2" strokeLinejoin="round" />,
    shy: <path d="M54 82 Q57 79 60 82 Q63 85 66 82" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />,
    focus: <path d="M54 82 H66" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />,
    sad: <path d="M52 87 Q60 77 68 87" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />,
  };

  return (
    <svg
      ref={ref}
      viewBox="0 -14 120 134"
      width={size}
      height={size * (134 / 120)}
      role="img"
      aria-label={label ?? `Pip the mascot, feeling ${activeMood}`}
      data-offscreen={offscreen ? "true" : undefined}
      onClick={onTapPip}
      className={`${live ? "" : "pip-static"} ${className ?? ""}`}
      style={{ overflow: "visible", flex: "none" }}
    >
      <g className="pip-body">
        {/* speech tail */}
        <path d="M30 90 L16 112 L50 100 Z" fill={fill} stroke="rgba(17,17,17,.08)" strokeWidth="1" strokeLinejoin="round" />
        {/* blob body */}
        <path
          d="M18 62 C14 30 44 12 68 14 C98 16 110 42 105 68 C100 95 80 108 58 105 C38 103 21 92 18 62 Z"
          fill={fill}
          stroke="rgba(17,17,17,.08)"
          strokeWidth="1"
        />
        {/* folded note-corner ear */}
        <path d="M86 17 C98 22 106 32 108 44 L92 40 Z" fill="rgba(17,17,17,.14)" />
        <path d="M86 17 L92 40 L108 44" fill="none" stroke="rgba(17,17,17,.12)" strokeWidth="1.2" strokeLinejoin="round" />
        {/* shine */}
        <path d="M30 48 C32 36 40 28 50 24" stroke="rgba(255,255,255,.7)" strokeWidth="5" strokeLinecap="round" fill="none" />

        {(activeMood === "shy" || activeMood === "party") && (
          <>
            <ellipse cx="36" cy="76" rx="7" ry="4.5" fill="#ff8aa0" opacity=".55" />
            <ellipse cx="84" cy="76" rx="7" ry="4.5" fill="#ff8aa0" opacity=".55" />
          </>
        )}

        <g transform={`translate(${look.x} ${look.y})`}>
          <g className="pip-eye">{eyeL}</g>
          <g className="pip-eye">{eyeR}</g>
        </g>
        {activeMood === "focus" && (
          <>
            <path d="M38 50 L54 53" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            <path d="M82 50 L66 53" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
          </>
        )}
        {mouth[activeMood]}
        {activeMood === "sad" && <path d="M82 70 Q85 76 82 80 Q79 76 82 70 Z" fill="#5aa9ff" />}
        {activeMood === "sleepy" && (
          <text x="92" y="30" fontSize="16" fontWeight="800" fill={INK} fontFamily="var(--font-display)" style={live ? { animation: "floatz 3s infinite" } : undefined}>
            z
          </text>
        )}
        {activeMood === "thinking" && (
          <>
            <circle cx="96" cy="8" r="3" fill={INK} opacity=".7" />
            <circle cx="104" cy="-2" r="4.5" fill={INK} opacity=".7" />
          </>
        )}
        {activeMood === "party" && (
          <>
            <circle cx="10" cy="20" r="3" fill="var(--blush)" />
            <circle cx="112" cy="12" r="3" fill="var(--sky)" />
            <rect x="4" y="50" width="6" height="3" rx="1.5" fill="var(--lime)" transform="rotate(30 7 51)" />
            <rect x="110" y="56" width="6" height="3" rx="1.5" fill="var(--lilac)" transform="rotate(-30 113 57)" />
          </>
        )}

        {accessory === "cap" && (
          <g>
            <path d="M28 40 C32 14 88 10 94 38 Z" fill={INK} />
            <path d="M88 36 C104 36 112 40 112 44 C100 44 90 42 82 40 Z" fill={INK} />
            <circle cx="62" cy="14" r="3" fill="var(--lime)" />
          </g>
        )}
        {accessory === "partyhat" && (
          <g>
            <path d="M40 30 L62 -12 L84 30 Z" fill="var(--lilac)" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M48 18 L76 22 M54 6 L70 9" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="62" cy="-13" r="5" fill="var(--lime)" stroke={INK} strokeWidth="2" />
          </g>
        )}
        {accessory === "sunglasses" && (
          <g>
            <rect x="34" y="52" width="24" height="20" rx="8" fill={INK} />
            <rect x="62" y="52" width="24" height="20" rx="8" fill={INK} />
            <path d="M58 60 H62" stroke={INK} strokeWidth="3" />
            <path d="M39 57 L46 57" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".5" />
          </g>
        )}
        {accessory === "headphones" && (
          <g>
            <path d="M22 62 C16 14 104 8 102 58" stroke={INK} strokeWidth="6" strokeLinecap="round" fill="none" />
            <rect x="12" y="54" width="14" height="26" rx="7" fill="var(--lime)" stroke={INK} strokeWidth="3" />
            <rect x="96" y="52" width="14" height="26" rx="7" fill="var(--lime)" stroke={INK} strokeWidth="3" />
          </g>
        )}
      </g>
      <title id={id}>{label ?? `Pip ${activeMood}`}</title>
    </svg>
  );
}

/** Pip using the user's chosen look. */
export function MyPip(props: Omit<Props, "color" | "accessory">) {
  const { pipColor, pipAccessory } = useApp((s) => s.settings);
  return <Pip {...props} color={pipColor} accessory={pipAccessory} />;
}
