import Link from "next/link";
import { desc, eq, isNotNull } from "drizzle-orm";

import InvoicesClient from "@/components/admin/InvoicesClient";
import MonthlyTrendChart from "@/components/admin/MonthlyTrendChart";
import { getBooksClosedThrough } from "@/lib/accountingLock";
import { db } from "@/lib/db";
import { creditNotes, enrollments, payments } from "@/lib/db/schema";
import { computeGst } from "@/lib/invoice";
import { formatPaiseAsInr } from "@/lib/money";
import { sumByMonth } from "@/lib/monthlyTrend";

/** Admin pages read live data on every request — never statically prerendered/cached. */
export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage() {
  const rows = await db
    .select({
      id: payments.id,
      enrollmentId: payments.enrollmentId,
      type: payments.type,
      amount: payments.amount,
      invoiceNumber: payments.invoiceNumber,
      invoicePdfUrl: payments.invoicePdfUrl,
      invoiceSent: payments.invoiceSent,
      invoiceCancelled: payments.invoiceCancelled,
      invoiceCancelledAt: payments.invoiceCancelledAt,
      paidAt: payments.paidAt,
      createdAt: payments.createdAt,
      candidateName: enrollments.candidateName,
      candidateEmail: enrollments.candidateEmail,
      programSlug: enrollments.programSlug,
      creditNoteNumber: creditNotes.creditNoteNumber,
      creditNoteSent: creditNotes.sent,
    })
    .from(payments)
    .innerJoin(enrollments, eq(payments.enrollmentId, enrollments.id))
    .leftJoin(creditNotes, eq(creditNotes.paymentId, payments.id))
    .where(isNotNull(payments.invoiceNumber))
    .orderBy(desc(payments.id));

  const initialInvoices = rows.map((row) => ({
    ...row,
    invoiceNumber: row.invoiceNumber!,
    invoiceCancelledAt: row.invoiceCancelledAt ? row.invoiceCancelledAt.toISOString() : null,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    creditNoteSent: row.creditNoteSent ?? false,
  }));

  const booksClosedThrough = await getBooksClosedThrough();

  // Taxable value (GST excluded), not the GST-inclusive amount — the GST
  // portion is collected on the government's behalf, not actual revenue.
  // Matches the existing "Total Revenue" box: cancelled invoices excluded,
  // credit notes not netted out (same definition, so the two numbers agree).
  const revenueTrend = sumByMonth(
    rows
      .filter((r) => !r.invoiceCancelled)
      .map((r) => ({
        date: r.paidAt ?? r.createdAt,
        amount: computeGst(r.amount, null).taxableValuePaise,
      })),
  );

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-16">
      <Link href="/admin" className="text-sm text-sky-700 hover:underline">
        ← Admin
      </Link>

      <MonthlyTrendChart
        title="Revenue by Month (excl. GST)"
        data={revenueTrend}
        formatValue={(paise) => `₹${(paise / 10000000).toFixed(1)}L`}
        formatTotal={formatPaiseAsInr}
      />

      <InvoicesClient
        initialInvoices={initialInvoices}
        initialBooksClosedThrough={booksClosedThrough ? booksClosedThrough.toISOString() : null}
      />
    </div>
  );
}
