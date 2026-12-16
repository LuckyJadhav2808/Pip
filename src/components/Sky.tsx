import { useEffect, useRef, useState } from "react";
import { useApp } from "@/lib/store";
import { subscribeMinuteClock } from "@/lib/motion";

/** Living sky: sun/moon follow the clock, clouds drift, birds by day, stars + shooting star at night. */
export function Sky({ height = 190 }: { height?: number }) {
  const on = useApp((s) => s.settings.livingSky);
  const quality = useApp((s) => s.settings.visualQuality);
  const [hour, setHour] = useState(() => new Date().getHours() + new Date().getMinutes() / 60);
  const [offscreen, setOffscreen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setHour(d.getHours() + d.getMinutes() / 60);
    };
    tick();
    return subscribeMinuteClock(tick);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting), { threshold: 0.01 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (!on) return null;

  const isLite = quality === "lite" || (typeof document !== "undefined" && document.documentElement.dataset.quality === "lite");
  const night = hour < 5.5 || hour >= 19.5;
  const dusk = !night && (hour < 7 || hour >= 17.5);
  const top = night ? "#2b2a52" : dusk ? "#ffcfb0" : "#bfe0ff";
  const t = night ? ((hour + 4.5) % 24) / 10 : (hour - 5.5) / 14;
  const p = Math.min(1, Math.max(0, night ? (hour >= 19.5 ? hour - 19.5 : hour + 4.5) / 10 : t));
  const cx = 105 + p * 155;
  const cy = 44 - Math.sin(p * Math.PI) * 18;
  const month = new Date().getMonth();
  const isAutumnOrWinter = month >= 9 || month <= 1;

  return (
    <div
      ref={ref}
      aria-hidden
      data-offscreen={offscreen ? "true" : undefined}
      className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden"
      style={{ height, maskImage: "linear-gradient(#000 55%, transparent)", WebkitMaskImage: "linear-gradient(#000 55%, transparent)" }}
    >
      <svg viewBox="0 0 390 190" preserveAspectRatio="xMidYMin slice" width="100%" height="100%">
        <defs>
          <linearGradient id="skyg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={top} />
            <stop offset="1" stopColor={night ? "#3d3a6b" : dusk ? "#ffe8d6" : "#eaf5ff"} stopOpacity=".6" />
          </linearGradient>
        </defs>
        <rect width="390" height="190" fill="url(#skyg)" />
        {night && (
          <g>
            {(isLite
              ? [[40, 30], [150, 22], [270, 28], [330, 64]]
              : [[40, 30], [90, 60], [150, 22], [210, 50], [270, 28], [330, 64], [360, 20], [120, 90], [300, 100]]
            ).map(([x, y], i) => (
              <circle key={i} className="sky-star" cx={x} cy={y} r={i % 3 ? 1.4 : 2} fill="#fff" style={{ animationDelay: `${i * 0.4}s` }} />
            ))}
            {!isLite && (
              <g style={{ transformOrigin: "340px 20px" }} className="sky-shoot">
                <path d="M340 20 L362 6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
              </g>
            )}
          </g>
        )}
        {night ? (
          <g>
            <circle cx={cx} cy={cy} r="20" fill="#fff6d6" />
            <circle cx={cx + 8} cy={cy - 5} r="17" fill={top} />
          </g>
        ) : (
          <g>
            <circle cx={cx} cy={cy} r="30" fill="#fff3b0" opacity=".5" />
            <circle cx={cx} cy={cy} r="19" fill="#ffd84d" />
          </g>
        )}
        {!night && (
          <g fill="none" stroke="#111" strokeWidth="1.6" strokeLinecap="round" opacity=".6">
            <path className="sky-bird" d="M80 60 q6 -7 12 0 q6 -7 12 0" />
            {!isLite && <path className="sky-bird" style={{ animationDelay: ".4s" }} d="M112 78 q4 -5 8 0 q4 -5 8 0" />}
          </g>
        )}
        {!isLite && isAutumnOrWinter && (
          <g opacity="0.28" color={night ? "#fff6d6" : "#a1480f"}>
            <use href={night ? "#pip-sparkle" : "#pip-leaf"} x="24" y="18" width="14" height="14" />
            <use href={night ? "#pip-star" : "#pip-leaf"} x="342" y="28" width="12" height="12" />
          </g>
        )}
        {(isLite ? [0, 1] : [0, 1, 2]).map((i) => (
          <g key={i} className="sky-cloud" style={{ animationDuration: `${55 + i * 20}s`, animationDelay: `${-i * 19}s` }}>
            <g transform={`translate(${-60 + i * 20} ${30 + i * 38})`} fill={night ? "#5a5890" : "#fff"} opacity={night ? 0.55 : 0.9}>
              <ellipse cx="30" cy="16" rx="28" ry="11" />
              <ellipse cx="18" cy="10" rx="13" ry="10" />
              <ellipse cx="38" cy="7" rx="14" ry="11" />
            </g>
          </g>
        ))}
      </svg>
    </div>
  );
}
