/**
 * A candidate is now considered admitted once they've paid this percentage
 * of their total fee — not necessarily the full 100%. Admission letters go
 * out at this point, with any remaining balance chased separately via
 * payment reminders (see lib/reminderSettings.ts) rather than held back.
 */
export const ADMISSION_THRESHOLD_PERCENT = 50;

/** Whether amountPaid has crossed the admission threshold for totalFee. Safe to import client-side — no dependencies. */
export function isAdmitted(amountPaid: number, totalFee: number): boolean {
  if (totalFee <= 0) return amountPaid > 0;
  return amountPaid * 100 >= totalFee * ADMISSION_THRESHOLD_PERCENT;
}
