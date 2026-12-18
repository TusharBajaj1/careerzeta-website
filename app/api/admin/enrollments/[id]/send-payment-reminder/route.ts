import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { enrollments } from "@/lib/db/schema";
import { sendPaymentReminder } from "@/lib/paymentReminderEmail";

/** Sends a one-off balance reminder — manual only, no tracking of when or how often it's sent. Requires an actual balance still outstanding on an enrollment that hasn't been cancelled. */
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
  if (enrollment.status === "cancelled" || enrollment.amountPaid >= enrollment.totalFee) {
    return NextResponse.json({ error: "no_balance_due" }, { status: 400 });
  }

  const sent = await sendPaymentReminder(enrollment);
  return NextResponse.json({ ok: true, sent });
}
