import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { enrollments } from "@/lib/db/schema";
import { PROGRAMS } from "@/lib/content";
import { paiseToRupees } from "@/lib/money";

/** A spreadsheet download of every fully-paid admission — same rows as /admin/admissions. Admin-only, gated by proxy.ts. */
export async function GET() {
  const rows = await db
    .select()
    .from(enrollments)
    .where(eq(enrollments.status, "fully_paid"))
    .orderBy(desc(enrollments.createdAt));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CareerZeta";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Admissions");
  sheet.columns = [
    { header: "Candidate Name", key: "name", width: 24 },
    { header: "Email", key: "email", width: 28 },
    { header: "Phone", key: "phone", width: 14 },
    { header: "Program", key: "program", width: 32 },
    { header: "Total Fee Paid (₹)", key: "totalFee", width: 16 },
    { header: "Batch Details", key: "batchDetails", width: 24 },
    { header: "Admission Number", key: "admissionNumber", width: 18 },
    { header: "Admission Letter Sent", key: "letterSent", width: 18 },
    { header: "Letter Sent At", key: "letterSentAt", width: 18 },
    { header: "Created At", key: "createdAt", width: 20 },
  ];
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };

  for (const r of rows) {
    const programName = PROGRAMS.find((p) => p.slug === r.programSlug)?.name ?? r.programSlug;

    sheet.addRow({
      name: r.candidateName,
      email: r.candidateEmail,
      phone: r.candidatePhone,
      program: programName,
      totalFee: paiseToRupees(r.totalFee),
      batchDetails: r.batchDetails ?? "",
      admissionNumber: r.admissionNumber ?? "",
      letterSent: r.admissionLetterSent ? "Yes" : "No",
      letterSentAt: r.admissionLetterSentAt
        ? r.admissionLetterSentAt.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" })
        : "",
      createdAt: r.createdAt.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" }),
    });
  }

  sheet.autoFilter = { from: "A1", to: "J1" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `careerzeta-admissions-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
