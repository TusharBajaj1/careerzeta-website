"use client";

import { useState } from "react";

import { MonthRangeControls, sliceMonthRange } from "@/components/admin/MonthRangeFilter";
import { formatPaiseAsInr } from "@/lib/money";
import type { MonthlyTrendPoint } from "@/lib/monthlyTrend";

const CHART_HEIGHT = 120;

/** Serializable (unlike a function prop) so a Server Component can pass this across to this Client Component. */
export type TrendValueFormat = "count" | "revenue";

function formatBarValue(kind: TrendValueFormat, n: number): string {
  return kind === "revenue" ? `₹${(n / 10000000).toFixed(1)}L` : String(n);
}

function formatTotalValue(kind: TrendValueFormat, n: number): string {
  return kind === "revenue" ? formatPaiseAsInr(n) : String(n);
}

export default function MonthlyTrendChart({
  title,
  data,
  valueFormat = "count",
}: {
  title: string;
  data: MonthlyTrendPoint[];
  /** "count" (default) for plain growth numbers, "revenue" for ₹ paise amounts. */
  valueFormat?: TrendValueFormat;
}) {
  const [fromMonth, setFromMonth] = useState(data[0]?.month ?? "");
  const [toMonth, setToMonth] = useState(data[data.length - 1]?.month ?? "");
  const filtered = sliceMonthRange(data, fromMonth, toMonth);

  const max = Math.max(...filtered.map((d) => d.count), 1);
  const total = filtered.reduce((sum, d) => sum + d.count, 0);

  return (
    <div className="mt-6 rounded-2xl border-2 border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold tracking-wide uppercase opacity-60">{title}</div>
        <div className="flex flex-wrap items-center gap-3">
          <MonthRangeControls
            data={data}
            fromMonth={fromMonth}
            toMonth={toMonth}
            onFromChange={setFromMonth}
            onToChange={setToMonth}
          />
          <span className="text-xs whitespace-nowrap opacity-50">
            {formatTotalValue(valueFormat, total)} over {filtered.length} month{filtered.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {total === 0 ? (
        <p className="mt-6 text-sm opacity-60">No data yet for this period.</p>
      ) : (
        <div className="mt-4 flex items-end gap-1.5 sm:gap-2.5">
          {filtered.map((d) => {
            const barHeight = d.count > 0 ? Math.max(Math.round((d.count / max) * CHART_HEIGHT), 6) : 2;
            return (
              <div key={d.month} className="flex flex-1 flex-col items-center justify-end gap-1.5">
                <span className="text-[11px] font-bold whitespace-nowrap opacity-70">
                  {d.count > 0 ? formatBarValue(valueFormat, d.count) : ""}
                </span>
                <div
                  className={`w-full rounded-t-md ${d.count > 0 ? "bg-sky-400" : "bg-slate-100"}`}
                  style={{ height: barHeight }}
                  title={`${d.label}: ${formatBarValue(valueFormat, d.count)}`}
                />
                <span className="text-[10px] whitespace-nowrap opacity-50">{d.label}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
