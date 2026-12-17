"use client";

import type { MonthlyTrendPoint } from "@/lib/monthlyTrend";

/**
 * From/To month dropdowns shared by the admin trend charts — the server
 * always computes the full span (first real record through the current
 * month, growing on its own as new months pass); this just lets the admin
 * narrow which part of that span is actually displayed, once there's
 * enough history for narrowing to mean anything.
 */
export function MonthRangeControls({
  data,
  fromMonth,
  toMonth,
  onFromChange,
  onToChange,
}: {
  data: MonthlyTrendPoint[];
  fromMonth: string;
  toMonth: string;
  onFromChange: (month: string) => void;
  onToChange: (month: string) => void;
}) {
  if (data.length <= 1) return null;

  return (
    <div className="flex items-center gap-1.5 text-xs">
      <select
        value={fromMonth}
        onChange={(e) => onFromChange(e.target.value)}
        className="rounded-md border-2 border-line bg-white px-1.5 py-1 text-xs font-semibold"
        aria-label="From month"
      >
        {data.map((d) => (
          <option key={d.month} value={d.month}>
            {d.label}
          </option>
        ))}
      </select>
      <span className="opacity-50">to</span>
      <select
        value={toMonth}
        onChange={(e) => onToChange(e.target.value)}
        className="rounded-md border-2 border-line bg-white px-1.5 py-1 text-xs font-semibold"
        aria-label="To month"
      >
        {data.map((d) => (
          <option key={d.month} value={d.month}>
            {d.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Slices `data` to [fromMonth, toMonth] inclusive; falls back to the full range if either selection is invalid or out of order. */
export function sliceMonthRange<T extends { month: string }>(data: T[], fromMonth: string, toMonth: string): T[] {
  const fromIdx = data.findIndex((d) => d.month === fromMonth);
  const toIdx = data.findIndex((d) => d.month === toMonth);
  if (fromIdx === -1 || toIdx === -1 || fromIdx > toIdx) return data;
  return data.slice(fromIdx, toIdx + 1);
}
