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

/** Calendar months from `earliest` through the current (partial) month, inclusive, oldest first. */
function monthsFrom(earliest: Date): { month: string; label: string }[] {
  const now = new Date();
  const months: { month: string; label: string }[] = [];
  const cursor = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 1);
  while (cursor <= end) {
    months.push({
      month: monthKey(cursor),
      label: cursor.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }),
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}

/**
 * Buckets a list of dates by calendar month, always returning one point per
 * month even where the count is zero — a quiet month shows as a gap, not a
 * missing bar. Starts from the earliest date actually passed in (so a
 * business that started in November doesn't show ten empty months before
 * it), through the current month. An explicit `monthsBack` instead shows a
 * fixed rolling window ending now, regardless of when the data starts.
 */
export function bucketByMonth(dates: Date[], monthsBack?: number): MonthlyTrendPoint[] {
  const counts = new Map<string, number>();
  for (const d of dates) {
    const key = monthKey(d);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const months = resolveMonths(dates, monthsBack);
  return months.map(({ month, label }) => ({ month, label, count: counts.get(month) ?? 0 }));
}

/** Same as bucketByMonth, but sums an amount per entry instead of counting occurrences — e.g. monthly revenue. */
export function sumByMonth(entries: { date: Date; amount: number }[], monthsBack?: number): MonthlyTrendPoint[] {
  const sums = new Map<string, number>();
  for (const e of entries) {
    const key = monthKey(e.date);
    sums.set(key, (sums.get(key) ?? 0) + e.amount);
  }

  const months = resolveMonths(
    entries.map((e) => e.date),
    monthsBack,
  );
  return months.map(({ month, label }) => ({ month, label, count: sums.get(month) ?? 0 }));
}

function resolveMonths(dates: Date[], monthsBack?: number): { month: string; label: string }[] {
  if (monthsBack !== undefined) {
    const now = new Date();
    const months: { month: string; label: string }[] = [];
    for (let i = monthsBack - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ month: monthKey(d), label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }) });
    }
    return months;
  }

  if (dates.length === 0) {
    const now = new Date();
    return [{ month: monthKey(now), label: now.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }) }];
  }

  const earliest = dates.reduce((a, b) => (a < b ? a : b));
  return monthsFrom(earliest);
}
