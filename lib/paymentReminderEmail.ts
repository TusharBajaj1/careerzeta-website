import { CONTACT, PROGRAMS } from "@/lib/content";
import type { Enrollment } from "@/lib/db/schema";
import { formatPaiseAsInr } from "@/lib/money";
import { sendMail } from "@/lib/mailer";

/**
 * A plain, one-off nudge about the remaining balance — manual only, no
 * stored "last sent" state, no cadence. The admin clicks it whenever they
 * want to chase a candidate; nothing here tracks how many times it's been
 * sent or when the next one is "due".
 */
export async function sendPaymentReminder(enrollment: Enrollment): Promise<boolean> {
  const programName = PROGRAMS.find((p) => p.slug === enrollment.programSlug)?.name ?? enrollment.programSlug;
  const balanceDue = enrollment.totalFee - enrollment.amountPaid;

  return sendMail({
    to: enrollment.candidateEmail,
    cc: CONTACT.email,
    subject: `Payment Reminder — ${programName}`,
    text: [
      `Hi ${enrollment.candidateName},`,
      ``,
      `This is a reminder that your fee for ${programName} isn't fully paid yet.`,
      ``,
      `Total fee: ${formatPaiseAsInr(enrollment.totalFee)}`,
      `Amount paid: ${formatPaiseAsInr(enrollment.amountPaid)}`,
      `Balance due: ${formatPaiseAsInr(balanceDue)}`,
      ``,
      `Kindly complete the remaining payment at your earliest convenience. If you've already paid or have any questions, write to us at ${CONTACT.email}.`,
      ``,
      `— Team CareerZeta`,
    ].join("\n"),
  });
}
