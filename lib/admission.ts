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

/**
 * The least a candidate must have paid, in total, to count as registered —
 * ₹3,000. Anything paid below this (e.g. a ₹1,000 advance) is still
 * recorded and invoiced like any other payment, but the enrollment stays
 * "pending" until the running total reaches this amount. Safe to import
 * client-side.
 */
export const REGISTRATION_MINIMUM_PAISE = 300_000;

/** What the public "Register for ₹3,000" button on a course page charges, unless a sales exec already set a different registration fee for that candidate. */
export const STANDARD_REGISTRATION_FEE_PAISE = REGISTRATION_MINIMUM_PAISE;

/** The status implied by payment progress alone — fully paid, registered (at least REGISTRATION_MINIMUM_PAISE paid), or still pending (nothing paid, or only an advance below the minimum). */
export function paymentDerivedStatus(
  amountPaid: number,
  totalFee: number,
): "pending" | "registration_paid" | "fully_paid" {
  if (totalFee > 0 && amountPaid >= totalFee) return "fully_paid";
  if (amountPaid >= REGISTRATION_MINIMUM_PAISE) return "registration_paid";
  return "pending";
}
