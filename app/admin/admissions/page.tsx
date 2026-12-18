import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";

import AdmissionsClient from "@/components/admin/AdmissionsClient";
import MonthlyTrendChart from "@/components/admin/MonthlyTrendChart";
import { isAdmitted } from "@/lib/admission";
import { db } from "@/lib/db";
import { enrollments, payments } from "@/lib/db/schema";
import { bucketByMonth } from "@/lib/monthlyTrend";

/** Admin pages read live data on every request — never statically prerendered/cached. */
export const dynamic = "force-dynamic";

export default async function AdminAdmissionsPage() {
  // Everyone past the admission threshold (lib/admission.ts) — not just
  // fully_paid anymore, since admission now happens at 50% paid, with any
  // remaining balance chased separately (Enrollments: Payment Reminder).
  const candidateRows = await db
    .select()
    .from(enrollments)
    .where(inArray(enrollments.status, ["registration_paid", "fully_paid"]))
    .orderBy(desc(enrollments.createdAt));

  const rows = candidateRows.filter((r) => isAdmitted(r.amountPaid, r.totalFee));
  const enrollmentIds = rows.map((r) => r.id);

  const paidPaymentRows = enrollmentIds.length
    ? await db
        .select({ enrollmentId: payments.enrollmentId, amount: payments.amount, paidAt: payments.paidAt })
        .from(payments)
        .where(and(inArray(payments.enrollmentId, enrollmentIds), eq(payments.status, "paid")))
    : [];

  const paymentsByEnrollment = new Map<number, { amount: number; paidAt: Date }[]>();
  for (const p of paidPaymentRows) {
    if (!p.paidAt) continue;
    const list = paymentsByEnrollment.get(p.enrollmentId) ?? [];
    list.push({ amount: p.amount, paidAt: p.paidAt });
    paymentsByEnrollment.set(p.enrollmentId, list);
  }

  // No dedicated "admitted at" timestamp exists — the best proxy is
  // whichever payment's running total first crossed the admission
  // threshold, found by replaying this enrollment's paid payments in date
  // order (rather than just the latest payment, since that no longer has
  // to be the one that pushed the candidate over 50%).
  const admittedAtByEnrollment = new Map<number, Date>();
  for (const r of rows) {
    const history = (paymentsByEnrollment.get(r.id) ?? []).sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime());
    let cumulative = 0;
    for (const p of history) {
      cumulative += p.amount;
      if (isAdmitted(cumulative, r.totalFee)) {
        admittedAtByEnrollment.set(r.id, p.paidAt);
        break;
      }
    }
  }
  const admissionTrend = bucketByMonth([...admittedAtByEnrollment.values()]);

  const initialAdmissions = rows.map((r) => ({
    id: r.id,
    candidateName: r.candidateName,
    candidateEmail: r.candidateEmail,
    candidatePhone: r.candidatePhone,
    programSlug: r.programSlug,
    totalFee: r.totalFee,
    amountPaid: r.amountPaid,
    batchDetails: r.batchDetails,
    admissionLetterBody: r.admissionLetterBody,
    admissionNumber: r.admissionNumber,
    admissionLetterSent: r.admissionLetterSent,
    admissionLetterSentAt: r.admissionLetterSentAt ? r.admissionLetterSentAt.toISOString() : null,
  }));

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-16">
      <Link href="/admin" className="text-sm text-sky-700 hover:underline">
        ← Admin
      </Link>

      <MonthlyTrendChart title="New Admissions by Month" data={admissionTrend} />

      <AdmissionsClient initialAdmissions={initialAdmissions} />
    </div>
  );
}
