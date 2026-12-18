import { CONTACT, PROGRAMS } from "@/lib/content";
import type { Enrollment } from "@/lib/db/schema";
import { formatPaiseAsInr } from "@/lib/money";
import { sendMail } from "@/lib/mailer";

/**
 * Confirms the fee has been received in full — separate from the admission
 * letter, since admission can now happen earlier at 50% paid (lib/admission.ts).
 * Plain email, no PDF, manual-only trigger.
 */
export async function sendPaymentCompletedEmail(enrollment: Enrollment): Promise<boolean> {
  const programName = PROGRAMS.find((p) => p.slug === enrollment.programSlug)?.name ?? enrollment.programSlug;

  return sendMail({
    to: enrollment.candidateEmail,
    cc: CONTACT.email,
    subject: `Payment Completed — ${programName}`,
    text: [
      `Hi ${enrollment.candidateName},`,
      ``,
      `This is to confirm that your complete fee payment of ${formatPaiseAsInr(enrollment.totalFee)} for ${programName} has been received. Thank you!`,
      ``,
      `Questions? Reach us at ${CONTACT.email}.`,
      ``,
      `— Team CareerZeta`,
    ].join("\n"),
  });
}
