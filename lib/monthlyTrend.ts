/** One bucket in a rolling month-by-month trend — e.g. for admin growth charts. */
export type MonthlyTrendPoint = {
  /** "2026-03" — stable sort/dedupe key. */
  month: string;
  /** "Mar '26" — what's actually shown. */
  label: string;
  count: number;
};

/**
 * Buckets a list of dates into the last `monthsBack` calendar months
 * (including the current, partial one), always returning one point per
 * month even where the count is zero — a gap in activity should show as a
 * flat month, not a missing bar.
 */
export function bucketByMonth(dates: Date[], monthsBack = 12): MonthlyTrendPoint[] {
  const counts = new Map<string, number>();
  for (const d of dates) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const now = new Date();
  const points: MonthlyTrendPoint[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    points.push({
      month: key,
      label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }),
      count: counts.get(key) ?? 0,
    });
  }
  return points;
}
