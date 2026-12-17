import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";

import MonthlyTrendChart from "@/components/admin/MonthlyTrendChart";
import RegistrationsClient from "@/components/admin/RegistrationsClient";
import { db } from "@/lib/db";
import { enrollments, payments } from "@/lib/db/schema";
import { bucketByMonth } from "@/lib/monthlyTrend";

/** Admin pages read live data on every request — never statically prerendered/cached. */
export const dynamic = "force-dynamic";

export default async function AdminRegistrationsPage() {
  // Every enrollment that has registered, whether or not they went through a
  // distinct registration-fee payment — a candidate who paid the full fee in
  // one go is still registered, just without a separate registration-fee
  // step. This must include every fully_paid enrollment unconditionally, so
  // Admissions (which is exactly status=fully_paid) is always a subset of
  // Registrations and the two counts never disagree.
  const rows = await db
    .select()
    .from(enrollments)
    .where(inArray(enrollments.status, ["registration_paid", "fully_paid"]))
    .orderBy(desc(enrollments.createdAt));

  const enrollmentIds = rows.map((r) => r.id);
  const paidPaymentRows = enrollmentIds.length
    ? await db
        .select({
          enrollmentId: payments.enrollmentId,
          type: payments.type,
          amount: payments.amount,
          paidAt: payments.paidAt,
        })
        .from(payments)
        .where(and(inArray(payments.enrollmentId, enrollmentIds), eq(payments.status, "paid")))
    : [];

  const registrationFeeByEnrollment = new Map<number, number>();
  // Earliest registration-fee payment per enrollment — the date they actually
  // registered. Falls back to the earliest paid payment of any type for a
  // candidate who paid the full fee in one shot, with no distinct
  // registration-fee payment ever recorded.
  const earliestRegistrationPaymentAt = new Map<number, Date>();
  const earliestAnyPaymentAt = new Map<number, Date>();
  for (const p of paidPaymentRows) {
    if (p.type === "registration") {
      registrationFeeByEnrollment.set(p.enrollmentId, (registrationFeeByEnrollment.get(p.enrollmentId) ?? 0) + p.amount);
      if (p.paidAt) {
        const existing = earliestRegistrationPaymentAt.get(p.enrollmentId);
        if (!existing || p.paidAt < existing) earliestRegistrationPaymentAt.set(p.enrollmentId, p.paidAt);
      }
    }
    if (p.paidAt) {
      const existing = earliestAnyPaymentAt.get(p.enrollmentId);
      if (!existing || p.paidAt < existing) earliestAnyPaymentAt.set(p.enrollmentId, p.paidAt);
    }
  }

  const registeredAtByEnrollment = new Map<number, Date>();
  for (const id of enrollmentIds) {
    const at = earliestRegistrationPaymentAt.get(id) ?? earliestAnyPaymentAt.get(id);
    if (at) registeredAtByEnrollment.set(id, at);
  }
  const registrationTrend = bucketByMonth([...registeredAtByEnrollment.values()]);

  const initialRegistrations = rows.map((r) => ({
    id: r.id,
    candidateName: r.candidateName,
    candidateEmail: r.candidateEmail,
    candidatePhone: r.candidatePhone,
    programSlug: r.programSlug,
    totalFee: r.totalFee,
    amountPaid: r.amountPaid,
    // Distinct registration-fee payment if there was one; otherwise this
    // candidate paid everything in one go, so the whole amountPaid is what
    // was collected from them at registration.
    registrationFeePaid: registrationFeeByEnrollment.get(r.id) ?? r.amountPaid,
    status: r.status as "registration_paid" | "fully_paid",
  }));

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-16">
      <Link href="/admin" className="text-sm text-sky-700 hover:underline">
        ← Admin
      </Link>

      <MonthlyTrendChart title="New Registrations by Month" data={registrationTrend} />

      <RegistrationsClient initialRegistrations={initialRegistrations} />
    </div>
  );
}
