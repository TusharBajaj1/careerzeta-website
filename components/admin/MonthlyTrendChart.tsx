import type { MonthlyTrendPoint } from "@/lib/monthlyTrend";

const CHART_HEIGHT = 120;

/**
 * Plain bar chart, no client JS or charting library — every bar's height is
 * computed server-side from the data, since nothing here is interactive.
 */
export default function MonthlyTrendChart({
  title,
  data,
  formatValue = (n) => String(n),
  formatTotal = formatValue,
}: {
  title: string;
  data: MonthlyTrendPoint[];
  /** How each bar's value is labeled — plain integer by default; pass a ₹ formatter for revenue charts. */
  formatValue?: (n: number) => string;
  /** How the "N in the last 12 months" total is labeled — defaults to the same formatter as the bars. */
  formatTotal?: (n: number) => string;
}) {
  const max = Math.max(...data.map((d) => d.count), 1);
  const total = data.reduce((sum, d) => sum + d.count, 0);

  return (
    <div className="mt-6 rounded-2xl border-2 border-line bg-white p-5">
      <div className="flex items-center justify-between">
        <div className="text-xs font-bold tracking-wide uppercase opacity-60">{title}</div>
        <div className="text-xs opacity-50">
          {formatTotal(total)} in the last {data.length} months
        </div>
      </div>

      {total === 0 ? (
        <p className="mt-6 text-sm opacity-60">No data yet for this period.</p>
      ) : (
        <div className="mt-4 flex items-end gap-1.5 sm:gap-2.5">
          {data.map((d) => {
            const barHeight = d.count > 0 ? Math.max(Math.round((d.count / max) * CHART_HEIGHT), 6) : 2;
            return (
              <div key={d.month} className="flex flex-1 flex-col items-center justify-end gap-1.5">
                <span className="text-[11px] font-bold whitespace-nowrap opacity-70">
                  {d.count > 0 ? formatValue(d.count) : ""}
                </span>
                <div
                  className={`w-full rounded-t-md ${d.count > 0 ? "bg-sky-400" : "bg-slate-100"}`}
                  style={{ height: barHeight }}
                  title={`${d.label}: ${formatValue(d.count)}`}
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
