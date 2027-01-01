import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { accountingSettings } from "@/lib/db/schema";

const SETTINGS_ROW_ID = 1;

/** The single global accounting-close point, or null if nothing's been closed yet. */
export async function getBooksClosedThrough(): Promise<Date | null> {
  const [row] = await db
    .select({ booksClosedThrough: accountingSettings.booksClosedThrough })
    .from(accountingSettings)
    .where(eq(accountingSettings.id, SETTINGS_ROW_ID))
    .limit(1);
  return row?.booksClosedThrough ?? null;
}

/**
 * Moves the close point forward. Moving it back (reopening invoices) needs
 * allowEarlier, which only the admin's explicit "Move close date back"
 * control sends, after a confirmation — for fixing a mistaken close. Upserts the
 * single settings row since there's nothing to update the first time this
 * is ever called.
 */
export async function closeBooksThrough(
  date: Date,
  options: { allowEarlier?: boolean } = {},
): Promise<{ ok: boolean; error?: string }> {
  // Closing through a future date would lock today's invoices before
  // they're even issued (what happened with an accidental "1 Jan 2027"
  // close on 30 Dec 2026). Allow up to the end of today in India, with a
  // day of slack for the browser's end-of-day timestamp.
  if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    return { ok: false, error: "date_in_future" };
  }
  const current = await getBooksClosedThrough();
  if (current && !options.allowEarlier && date.getTime() <= current.getTime()) {
    return { ok: false, error: "must_be_later_than_current" };
  }
  if (current && options.allowEarlier && date.getTime() >= current.getTime()) {
    return { ok: false, error: "must_be_earlier_than_current" };
  }

  await db
    .insert(accountingSettings)
    .values({ id: SETTINGS_ROW_ID, booksClosedThrough: date, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: accountingSettings.id,
      set: { booksClosedThrough: date, updatedAt: new Date() },
    });

  return { ok: true };
}

/** An invoice issued on or before the close point is booked — no more regenerating, refreshing, or cancelling it; a correction past this point is a credit-note question for accounting. */
export function isInvoiceLocked(issuedAt: Date, booksClosedThrough: Date | null): boolean {
  return booksClosedThrough !== null && issuedAt.getTime() <= booksClosedThrough.getTime();
}
