import { cn } from "@/lib/utils";

export function Bars({ data }: { data: { label: string; count: number; today?: boolean }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const colors = ["butter", "blush", "mint", "sky", "lilac", "peach", "lime"];
  return (
    <div className="flex h-36 items-end justify-between gap-2" role="img" aria-label={`Weekly activity: ${data.map((d) => d.count).join(", ")}`}>
      {data.map((d, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-xs font-extrabold">{d.count || ""}</span>
          <div className={cn("w-full rounded-full", `c-${colors[i % 7]}`)} style={{ height: `${Math.max(10, (d.count / max) * 90)}px`, outline: d.today ? "2.5px solid var(--ink)" : "none", outlineOffset: 2 }} />
          <span className={cn("text-xs font-bold", d.today ? "text-[var(--ink)]" : "text-ink3")}>{d.label}</span>
        </div>
      ))}
    </div>
  );
}
