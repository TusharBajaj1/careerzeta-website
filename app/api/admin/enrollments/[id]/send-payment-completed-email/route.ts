import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { enrollments } from "@/lib/db/schema";
import { sendPaymentCompletedEmail } from "@/lib/paymentCompletedEmail";

/** Sends (or resends) the "fee received in full" confirmation — a plain manual trigger, separate from the admission letter which can now go out earlier, at 50% paid (lib/admission.ts). Requires the balance to actually be settled. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const enrollmentId = Number(id);
  if (!Number.isInteger(enrollmentId)) {
    return NextResponse.json({ error: "invalid_id" }, { status: 400 });
  }

  const [enrollment] = await db.select().from(enrollments).where(eq(enrollments.id, enrollmentId)).limit(1);
  if (!enrollment) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (enrollment.amountPaid < enrollment.totalFee) {
    return NextResponse.json({ error: "not_fully_paid" }, { status: 400 });
  }

  const sent = await sendPaymentCompletedEmail(enrollment);
  await db
    .update(enrollments)
    .set({ paymentCompletedEmailSent: sent, paymentCompletedEmailSentAt: new Date() })
    .where(eq(enrollments.id, enrollmentId));

  return NextResponse.json({ ok: true, sent });
}
