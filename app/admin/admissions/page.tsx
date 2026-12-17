import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";

import AdmissionsClient from "@/components/admin/AdmissionsClient";
import MonthlyTrendChart from "@/components/admin/MonthlyTrendChart";
import { db } from "@/lib/db";
import { enrollments, payments } from "@/lib/db/schema";
import { bucketByMonth } from "@/lib/monthlyTrend";

/** Admin pages read live data on every request — never statically prerendered/cached. */
export const dynamic = "force-dynamic";

export default async function AdminAdmissionsPage() {
  const rows = await db
    .select()
    .from(enrollments)
    .where(eq(enrollments.status, "fully_paid"))
    .orderBy(desc(enrollments.createdAt));

  // No dedicated "admitted at" timestamp exists — the best proxy is the
  // latest paid payment for each fully_paid enrollment, since that's
  // whichever payment actually completed the fee.
  const enrollmentIds = rows.map((r) => r.id);
  const paidPaymentRows = enrollmentIds.length
    ? await db
        .select({ enrollmentId: payments.enrollmentId, paidAt: payments.paidAt })
        .from(payments)
        .where(and(inArray(payments.enrollmentId, enrollmentIds), eq(payments.status, "paid")))
    : [];

  const lastPaidAtByEnrollment = new Map<number, Date>();
  for (const p of paidPaymentRows) {
    if (!p.paidAt) continue;
    const existing = lastPaidAtByEnrollment.get(p.enrollmentId);
    if (!existing || p.paidAt > existing) lastPaidAtByEnrollment.set(p.enrollmentId, p.paidAt);
  }
  const admissionTrend = bucketByMonth([...lastPaidAtByEnrollment.values()]);

  const initialAdmissions = rows.map((r) => ({
    id: r.id,
    candidateName: r.candidateName,
    candidateEmail: r.candidateEmail,
    candidatePhone: r.candidatePhone,
    programSlug: r.programSlug,
    totalFee: r.totalFee,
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
