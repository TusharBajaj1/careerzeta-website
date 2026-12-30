import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { desc, eq, isNotNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { creditNotes, enrollments, payments } from "@/lib/db/schema";
import { PROGRAMS } from "@/lib/content";
import { computeGst } from "@/lib/invoice";
import { paiseToRupees } from "@/lib/money";

const PAYMENT_TYPE_LABEL: Record<string, string> = {
  full: "Full Payment",
  registration: "Registration Fee",
  balance: "Balance Payment",
  advance: "Advance Payment",
};

/** A spreadsheet download of every invoice ever issued, GST-broken-down — for handing to accounting/CS at month end. Admin-only, gated by proxy.ts. */
export async function GET() {
  const rows = await db
    .select({
      invoiceNumber: payments.invoiceNumber,
      type: payments.type,
      amount: payments.amount,
      invoiceSent: payments.invoiceSent,
      invoiceCancelled: payments.invoiceCancelled,
      paidAt: payments.paidAt,
      createdAt: payments.createdAt,
      candidateName: enrollments.candidateName,
      candidateEmail: enrollments.candidateEmail,
      candidatePhone: enrollments.candidatePhone,
      candidateState: enrollments.candidateState,
      candidateGstin: enrollments.candidateGstin,
      programSlug: enrollments.programSlug,
      creditNoteNumber: creditNotes.creditNoteNumber,
      creditNoteSent: creditNotes.sent,
    })
    .from(payments)
    .innerJoin(enrollments, eq(payments.enrollmentId, enrollments.id))
    .leftJoin(creditNotes, eq(creditNotes.paymentId, payments.id))
    .where(isNotNull(payments.invoiceNumber))
    .orderBy(desc(payments.id));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CareerZeta";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Invoices");
  sheet.columns = [
    { header: "Invoice Number", key: "invoiceNumber", width: 18 },
    { header: "Status", key: "status", width: 14 },
    { header: "Invoice Date", key: "invoiceDate", width: 16 },
    { header: "Candidate Name", key: "name", width: 24 },
    { header: "Email", key: "email", width: 28 },
    { header: "Phone", key: "phone", width: 14 },
    { header: "State", key: "state", width: 18 },
    { header: "GSTIN", key: "gstin", width: 18 },
    { header: "Program", key: "program", width: 32 },
    { header: "Payment Type", key: "paymentType", width: 18 },
    { header: "Amount (Incl. GST) (₹)", key: "amount", width: 18 },
    { header: "Taxable Value (₹)", key: "taxableValue", width: 16 },
    { header: "CGST (₹)", key: "cgst", width: 12 },
    { header: "SGST (₹)", key: "sgst", width: 12 },
    { header: "IGST (₹)", key: "igst", width: 12 },
    { header: "Credit Note Number", key: "creditNoteNumber", width: 18 },
    { header: "Credit Note Sent", key: "creditNoteSent", width: 14 },
  ];
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };

  for (const row of rows) {
    const programName = PROGRAMS.find((p) => p.slug === row.programSlug)?.name ?? row.programSlug;
    const gst = computeGst(row.amount, row.candidateState);
    const invoiceDate = row.paidAt ?? row.createdAt;

    sheet.addRow({
      invoiceNumber: row.invoiceNumber,
      status: row.invoiceCancelled ? "Cancelled" : row.invoiceSent ? "Sent" : "Not sent",
      invoiceDate: invoiceDate.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" }),
      name: row.candidateName,
      email: row.candidateEmail,
      phone: row.candidatePhone,
      state: row.candidateState ?? "",
      gstin: row.candidateGstin ?? "",
      program: programName,
      paymentType: PAYMENT_TYPE_LABEL[row.type] ?? row.type,
      amount: paiseToRupees(row.amount),
      taxableValue: paiseToRupees(gst.taxableValuePaise),
      cgst: paiseToRupees(gst.cgstPaise),
      sgst: paiseToRupees(gst.sgstPaise),
      igst: paiseToRupees(gst.igstPaise),
      creditNoteNumber: row.creditNoteNumber ?? "",
      creditNoteSent: row.creditNoteNumber ? (row.creditNoteSent ? "Yes" : "No") : "",
    });
  }

  sheet.autoFilter = { from: "A1", to: "Q1" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `careerzeta-invoices-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
