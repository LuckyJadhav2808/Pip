"use client";
import { addMonths, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek, eachDayOfInterval, isToday } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ColorKey } from "@/lib/types";
import { dayKey, cn } from "@/lib/utils";
import { IconButton } from "./ui";

export function MonthGrid({ month, onMonth, marks, selected, onSelect }: { month: Date; onMonth: (d: Date) => void; marks: Record<string, ColorKey[]>; selected: Date; onSelect: (d: Date) => void }) {
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month)), end: endOfWeek(endOfMonth(month)) });
  return (
    <div className="surface p-3">
      <div className="mb-2 flex items-center justify-between">
        <IconButton label="Previous month" onClick={() => onMonth(addMonths(month, -1))}><ChevronLeft /></IconButton>
        <h2 className="h2" aria-live="polite">{format(month, "MMMM yyyy")}</h2>
        <IconButton label="Next month" onClick={() => onMonth(addMonths(month, 1))}><ChevronRight /></IconButton>
      </div>
      <div className="grid grid-cols-7 text-center" role="grid" aria-label={format(month, "MMMM yyyy")}>
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="overline py-1">{d}</span>)}
        {days.map((d) => {
          const k = dayKey(d);
          const dots = marks[k] ?? [];
          const sel = isSameDay(d, selected);
          return (
            <button key={k} role="gridcell" aria-selected={sel} aria-label={`${format(d, "EEEE d MMMM")}${dots.length ? `, ${dots.length} items` : ""}`} onClick={() => onSelect(d)}
              className={cn("relative mx-auto my-0.5 grid h-11 w-11 place-items-center rounded-full font-bold", !isSameMonth(d, month) && "opacity-35", sel && "bg-[var(--ink)] text-[var(--on-ink)]", !sel && isToday(d) && "c-butter")}>
              {format(d, "d")}
              {dots.length > 0 && (
                <span className="absolute bottom-0.5 flex gap-0.5">
                  {dots.slice(0, 3).map((c, i) => <span key={i} className={cn("h-1.5 w-1.5 rounded-full", sel ? "bg-[var(--lime)]" : `dot-${c === "none" ? "sky" : c}`)} style={!sel ? { boxShadow: "0 0 0 1px rgba(17,17,17,.25)" } : undefined} />)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
