import { NextResponse } from "next/server";

import { CONTACT } from "@/lib/content";
import { appendEnquiryRow } from "@/lib/googleSheets";
import { sendMail } from "@/lib/mailer";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);

  if (
    !body ||
    typeof body.name !== "string" ||
    typeof body.email !== "string" ||
    typeof body.mobile !== "string" ||
    typeof body.interest !== "string" ||
    typeof body.message !== "string"
  ) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const { name, email, mobile, interest, message } = body;

  // Run in parallel — the sheet log is best-effort and must never block or
  // fail the email, which is the one notification the team actually relies on.
  const [sent] = await Promise.all([
    sendMail({
      to: CONTACT.email,
      subject: `New Enquiry — ${name} (${interest})`,
      text: `Name: ${name}\nEmail: ${email}\nMobile: ${mobile}\nInterested in: ${interest}\n\nMessage:\n${message}`,
      replyTo: email,
    }),
    appendEnquiryRow({ name, email, mobile, interest, message }),
  ]);

  if (!sent) {
    return NextResponse.json({ error: "not_configured" }, { status: 501 });
  }

  return NextResponse.json({ ok: true });
}
