/** One bucket in a rolling month-by-month trend — e.g. for admin growth/revenue charts. */
export type MonthlyTrendPoint = {
  /** "2026-03" — stable sort/dedupe key. */
  month: string;
  /** "Mar '26" — what's actually shown. */
  label: string;
  /** A count (growth charts) or a ₹ paise amount (revenue charts) — whatever this trend is of. */
  count: number;
};

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** The last `monthsBack` calendar months (including the current, partial one), oldest first. */
function lastMonths(monthsBack: number): { month: string; label: string }[] {
  const now = new Date();
  const months: { month: string; label: string }[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ month: monthKey(d), label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }) });
  }
  return months;
}

/**
 * Buckets a list of dates into the last `monthsBack` calendar months,
 * always returning one point per month even where the count is zero — a
 * gap in activity should show as a flat month, not a missing bar.
 */
export function bucketByMonth(dates: Date[], monthsBack = 12): MonthlyTrendPoint[] {
  const counts = new Map<string, number>();
  for (const d of dates) {
    const key = monthKey(d);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return lastMonths(monthsBack).map(({ month, label }) => ({ month, label, count: counts.get(month) ?? 0 }));
}

/** Same as bucketByMonth, but sums an amount per entry instead of counting occurrences — e.g. monthly revenue. */
export function sumByMonth(entries: { date: Date; amount: number }[], monthsBack = 12): MonthlyTrendPoint[] {
  const sums = new Map<string, number>();
  for (const e of entries) {
    const key = monthKey(e.date);
    sums.set(key, (sums.get(key) ?? 0) + e.amount);
  }

  return lastMonths(monthsBack).map(({ month, label }) => ({ month, label, count: sums.get(month) ?? 0 }));
}
