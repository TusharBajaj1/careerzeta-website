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
  // Anyone who actually went through the registration-fee path — not just
  // anyone registration_paid/fully_paid, since a candidate can also reach
  // fully_paid by paying the full fee in one go, with no registration
  // letter ever issued for them. Also keyed by enrollment so we can show
  // the actual registration-fee amount, not the enrollment's cumulative
  // amountPaid — for an Admitted (fully_paid) candidate that total now
  // equals the whole fee, not just what they paid at registration.
  const registrationPaymentRows = await db
    .select({ enrollmentId: payments.enrollmentId, amount: payments.amount, paidAt: payments.paidAt })
    .from(payments)
    .where(and(eq(payments.type, "registration"), eq(payments.status, "paid")));

  const registrationFeeByEnrollment = new Map<number, number>();
  // Earliest registration payment per enrollment — the date they actually registered.
  const registeredAtByEnrollment = new Map<number, Date>();
  for (const p of registrationPaymentRows) {
    registrationFeeByEnrollment.set(p.enrollmentId, (registrationFeeByEnrollment.get(p.enrollmentId) ?? 0) + p.amount);
    if (p.paidAt) {
      const existing = registeredAtByEnrollment.get(p.enrollmentId);
      if (!existing || p.paidAt < existing) registeredAtByEnrollment.set(p.enrollmentId, p.paidAt);
    }
  }
  const registeredEnrollmentIds = [...registrationFeeByEnrollment.keys()];
  const registrationTrend = bucketByMonth([...registeredAtByEnrollment.values()]);

  const rows = registeredEnrollmentIds.length
    ? await db
        .select()
        .from(enrollments)
        .where(
          and(
            inArray(enrollments.id, registeredEnrollmentIds),
            inArray(enrollments.status, ["registration_paid", "fully_paid"]),
          ),
        )
        .orderBy(desc(enrollments.createdAt))
    : [];

  const initialRegistrations = rows.map((r) => ({
    id: r.id,
    candidateName: r.candidateName,
    candidateEmail: r.candidateEmail,
    candidatePhone: r.candidatePhone,
    programSlug: r.programSlug,
    totalFee: r.totalFee,
    amountPaid: r.amountPaid,
    registrationFeePaid: registrationFeeByEnrollment.get(r.id) ?? 0,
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
