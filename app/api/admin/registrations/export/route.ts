import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/lib/db";
import { enrollments, payments } from "@/lib/db/schema";
import { PROGRAMS } from "@/lib/content";
import { paiseToRupees } from "@/lib/money";

const STATUS_LABEL: Record<string, string> = {
  registration_paid: "New",
  fully_paid: "Admitted",
};

/** A spreadsheet download of everyone who's ever paid a registration fee — same rows as /admin/registrations. Admin-only, gated by proxy.ts. */
export async function GET() {
  const registrationPaymentRows = await db
    .select({ enrollmentId: payments.enrollmentId, amount: payments.amount })
    .from(payments)
    .where(and(eq(payments.type, "registration"), eq(payments.status, "paid")));

  const registrationFeeByEnrollment = new Map<number, number>();
  for (const p of registrationPaymentRows) {
    registrationFeeByEnrollment.set(p.enrollmentId, (registrationFeeByEnrollment.get(p.enrollmentId) ?? 0) + p.amount);
  }
  const registeredEnrollmentIds = [...registrationFeeByEnrollment.keys()];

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

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CareerZeta";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Registrations");
  sheet.columns = [
    { header: "Candidate Name", key: "name", width: 24 },
    { header: "Email", key: "email", width: 28 },
    { header: "Phone", key: "phone", width: 14 },
    { header: "Program", key: "program", width: 32 },
    { header: "Status", key: "status", width: 12 },
    { header: "Registration Fee Paid (₹)", key: "regFeePaid", width: 20 },
    { header: "Total Fee (₹)", key: "totalFee", width: 14 },
    { header: "Remaining (₹)", key: "remaining", width: 14 },
    { header: "Created At", key: "createdAt", width: 20 },
  ];
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };

  for (const r of rows) {
    const programName = PROGRAMS.find((p) => p.slug === r.programSlug)?.name ?? r.programSlug;
    const regFeePaid = registrationFeeByEnrollment.get(r.id) ?? 0;

    sheet.addRow({
      name: r.candidateName,
      email: r.candidateEmail,
      phone: r.candidatePhone,
      program: programName,
      status: STATUS_LABEL[r.status] ?? r.status,
      regFeePaid: paiseToRupees(regFeePaid),
      totalFee: paiseToRupees(r.totalFee),
      remaining: paiseToRupees(Math.max(r.totalFee - r.amountPaid, 0)),
      createdAt: r.createdAt.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" }),
    });
  }

  sheet.autoFilter = { from: "A1", to: "I1" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `careerzeta-registrations-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
