import {
  boolean,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

/**
 * Invoice numbers must be unique and consecutive (gapless) for GST
 * compliance — payments.id can't be used directly since not every payment
 * row that gets created is ever actually invoiced (abandoned/failed
 * Razorpay links). nextval() is only called at the moment an invoice is
 * actually generated, so this sequence has no such gaps.
 */
export const invoiceNumberSeq = pgSequence("invoice_number_seq", {
  startWith: 1,
  increment: 1,
});

/**
 * Same reasoning as invoiceNumberSeq — enrollments.id isn't usable as the
 * admission reference since not every enrollment row is ever actually
 * admitted (pending, cancelled, test data). nextval() is only called at
 * the moment an admission letter is actually first sent, so this is
 * gapless for real admissions regardless of how many unrelated enrollment
 * rows came before one. Starts at 1001 (rather than 1) purely so the ref
 * never reads as "our very first candidate" to whoever receives it.
 */
export const admissionNumberSeq = pgSequence("admission_number_seq", {
  startWith: 1001,
  increment: 1,
});

/** Same gapless-sequence reasoning as invoiceNumberSeq — credit notes need their own independent, unique, consecutive number series for GST compliance, not reused invoice numbers. */
export const creditNoteNumberSeq = pgSequence("credit_note_number_seq", {
  startWith: 1,
  increment: 1,
});

/** All money columns are in paise (smallest INR unit) — matches Razorpay's own API, avoids float rounding. */

export const couponStatusEnum = pgEnum("coupon_status", [
  "active",
  "used",
  "expired",
  "revoked",
]);

export const enrollmentStatusEnum = pgEnum("enrollment_status", [
  "pending",
  "registration_paid",
  "fully_paid",
  "refund_requested",
  "cancelled",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "created",
  "paid",
  "failed",
  "expired",
]);

export const paymentTypeEnum = pgEnum("payment_type", [
  "full",
  "registration",
  "balance",
  /** A small upfront amount below the registration minimum (lib/admission.ts, ₹3,000) — invoiced like any payment, but doesn't register the candidate on its own. */
  "advance",
]);

export const paymentGatewayEnum = pgEnum("payment_gateway", [
  "razorpay",
  "easebuzz",
  /** No real gateway — money was collected directly (e.g. UPI straight into the account) and the admin records it as already paid, skipping link generation entirely. */
  "manual",
]);

export const blogPostStatusEnum = pgEnum("blog_post_status", ["draft", "scheduled", "published"]);

export const coupons = pgTable("coupons", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  /** Exactly one of discountPercent/discountAmount is set per coupon. */
  discountPercent: integer("discount_percent"),
  discountAmount: integer("discount_amount"),
  /** Null = applies to any program. */
  programSlug: varchar("program_slug", { length: 64 }),
  /** At least one of email/phone is required at the validation layer — this is the restriction that makes a coupon usable only by the chosen candidate. */
  candidateEmail: varchar("candidate_email", { length: 255 }),
  candidatePhone: varchar("candidate_phone", { length: 32 }),
  maxUses: integer("max_uses").notNull().default(1),
  usedCount: integer("used_count").notNull().default(0),
  /** Case-by-case registration-fee amount in paise the sales exec negotiated for this candidate — null means the "pay a registration fee" option isn't offered to anyone using this coupon. */
  registrationFeeAmount: integer("registration_fee_amount"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  status: couponStatusEnum("status").notNull().default("active"),
  /** Free-text name/initials of the admin who created it — no per-user accounts, so no FK. */
  createdBy: varchar("created_by", { length: 128 }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const enrollments = pgTable("enrollments", {
  id: serial("id").primaryKey(),
  candidateName: varchar("candidate_name", { length: 255 }).notNull(),
  candidateEmail: varchar("candidate_email", { length: 255 }).notNull(),
  candidatePhone: varchar("candidate_phone", { length: 32 }).notNull(),
  /** Determines CGST+SGST (same state as CareerZeta, Uttar Pradesh) vs IGST (any other state) on the tax invoice. */
  candidateState: varchar("candidate_state", { length: 64 }),
  /** Street/billing address shown on the tax invoice — optional, since not every candidate needs it on the document. */
  candidateAddress: text("candidate_address"),
  /** GSTIN of the candidate's employer, if they want it on the invoice for input tax credit — optional. */
  candidateGstin: varchar("candidate_gstin", { length: 15 }),
  programSlug: varchar("program_slug", { length: 64 }).notNull(),
  couponId: integer("coupon_id").references(() => coupons.id),
  /** Owner of the lead — defaults to the linked coupon's createdBy, or set directly on admin-created enrollments. */
  salesExecutive: varchar("sales_executive", { length: 128 }),
  /** Final price in paise, after any discount — what the candidate owes in total. */
  totalFee: integer("total_fee").notNull(),
  /**
   * Registration-fee amount in paise, if this candidate has one — set by
   * the sales exec directly (admin-created enrollment) or copied in from
   * the coupon they used at self-registration. Null means only full
   * payment is offered. This is the field a self-service candidate's quote
   * reads when they're matched to an existing pending enrollment by email.
   */
  registrationFeeAmount: integer("registration_fee_amount"),
  /** Running total of paid (successful) payments, in paise. */
  amountPaid: integer("amount_paid").notNull().default(0),
  status: enrollmentStatusEnum("status").notNull().default("pending"),
  /** Whether the 60-days-post-enrollment statement invoice has already gone out — prevents resending it on every sweep run. */
  day60InvoiceSent: boolean("day60_invoice_sent").notNull().default(false),
  /** Free-text batch/cohort info (name, start date, schedule — however the sales/admissions team wants to phrase it), set from the admin panel and included on the admission letter once set. Settable at any time, including after payment — not covered by the candidate/fee-details edit lock below. */
  batchDetails: text("batch_details"),
  /** The admission letter's editable body text — null means "use the default template" (lib/admissionLetterTemplate.ts). Fully admin-editable per enrollment so wording isn't fixed in code. */
  admissionLetterBody: text("admission_letter_body"),
  /** Gapless admission reference (ADM/000001…), assigned once from admissionNumberSeq the moment the letter is first actually sent — stays the same on every resend. Null until then. */
  admissionNumber: varchar("admission_number", { length: 64 }),
  /** Whether the admission letter has already gone out — set the moment the enrollment first reaches fully_paid, so a later payment-related recompute doesn't resend it. */
  admissionLetterSent: boolean("admission_letter_sent").notNull().default(false),
  admissionLetterSentAt: timestamp("admission_letter_sent_at", { withTimezone: true }),
  /** The exact PDF that was emailed, persisted so a later resend/download returns the same document. */
  admissionLetterPdfUrl: text("admission_letter_pdf_url"),
  /** Whether the "fee received in full" confirmation has gone out — separate from the admission letter, since admission now happens at 50% paid (lib/admission.ts) while this fires only once the balance actually reaches zero. */
  paymentCompletedEmailSent: boolean("payment_completed_email_sent").notNull().default(false),
  paymentCompletedEmailSentAt: timestamp("payment_completed_email_sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  enrollmentId: integer("enrollment_id")
    .notNull()
    .references(() => enrollments.id),
  type: paymentTypeEnum("type").notNull(),
  /** Amount for this specific transaction, in paise. */
  amount: integer("amount").notNull(),
  status: paymentStatusEnum("status").notNull().default("created"),
  /** Which gateway this payment's link was created on — picked by the candidate at checkout, or by the admin on a manually-triggered link. "manual" means no link was ever created: money was collected directly and the admin recorded it as paid immediately. Existing rows all predate Easebuzz, hence the Razorpay default. */
  gateway: paymentGatewayEnum("gateway").notNull().default("razorpay"),
  razorpayPaymentLinkId: varchar("razorpay_payment_link_id", { length: 128 }),
  razorpayPaymentId: varchar("razorpay_payment_id", { length: 128 }),
  /** Our own generated transaction id, sent to Easebuzz's initiateLink call — Easebuzz (unlike Razorpay) doesn't mint its own link id, so this is what the webhook/callback is matched back on. */
  easebuzzTxnId: varchar("easebuzz_txn_id", { length: 128 }),
  /** Easebuzz's own id for the completed transaction (easepayid), set once paid. */
  easebuzzPaymentId: varchar("easebuzz_payment_id", { length: 128 }),
  paymentLinkUrl: text("payment_link_url"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  invoiceSent: boolean("invoice_sent").notNull().default(false),
  invoiceNumber: varchar("invoice_number", { length: 64 }),
  /** The exact PDF that was actually emailed, persisted so a later resend/download returns the same document rather than a live-regenerated one. Null for invoices issued before this existed. */
  invoicePdfUrl: text("invoice_pdf_url"),
  /** Internal record that this invoice number is void (no credit note needed if it was never recorded/reported) — see /api/admin/payments/[id]/cancel-invoice. */
  invoiceCancelled: boolean("invoice_cancelled").notNull().default(false),
  invoiceCancelledAt: timestamp("invoice_cancelled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A formal reversal of an already-booked (locked) invoice — one per
 * payment, always for its full amount for now (no partial credit notes
 * yet). Doesn't touch the original invoice or its payments row at all;
 * it's a separate document that exists alongside it, same as a real CN
 * would. Not emailed automatically — same manual-send pattern as every
 * other candidate-facing document here.
 */
export const creditNotes = pgTable("credit_notes", {
  id: serial("id").primaryKey(),
  paymentId: integer("payment_id")
    .notNull()
    .references(() => payments.id),
  creditNoteNumber: varchar("credit_note_number", { length: 64 }).notNull().unique(),
  /** Always the original invoice's full amount, in paise — matches payments.amount for the referenced payment. */
  amount: integer("amount").notNull(),
  /** Required free-text reason, for the audit trail (e.g. "candidate name corrected from X to Y"). */
  reason: text("reason").notNull(),
  pdfUrl: text("pdf_url"),
  sent: boolean("sent").notNull().default(false),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
});

export const demoRequests = pgTable("demo_requests", {
  id: serial("id").primaryKey(),
  candidateName: varchar("candidate_name", { length: 255 }).notNull(),
  candidateEmail: varchar("candidate_email", { length: 255 }).notNull(),
  candidatePhone: varchar("candidate_phone", { length: 32 }).notNull(),
  programSlug: varchar("program_slug", { length: 64 }).notNull(),
  contacted: boolean("contacted").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The W.O.R.D card on /tools reads the latest row — admin-editable from
 * /admin/word-of-the-day so it can change daily without a redeploy. Each
 * update inserts a new row rather than overwriting one, so there's a free
 * history of past words; the public page only ever reads the newest.
 */
export const wordOfTheDay = pgTable("word_of_the_day", {
  id: serial("id").primaryKey(),
  word: varchar("word", { length: 64 }).notNull(),
  definition: varchar("definition", { length: 200 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const blogSeries = pgTable("blog_series", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 150 }).notNull(),
  slug: varchar("slug", { length: 150 }).notNull().unique(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const blogPosts = pgTable("blog_posts", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  slug: varchar("slug", { length: 200 }).notNull().unique(),
  /** Groups weekly posts under a registered series — null for a standalone post. */
  seriesId: integer("series_id").references(() => blogSeries.id),
  /** This post's position within its series — purely for display ordering, independent of publish date. */
  seriesPart: integer("series_part"),
  excerpt: text("excerpt"),
  /** Sanitized HTML from the admin rich-text editor. */
  contentHtml: text("content_html").notNull(),
  coverImageUrl: text("cover_image_url"),
  author: varchar("author", { length: 120 }),
  status: blogPostStatusEnum("status").notNull().default("draft"),
  /** Set only while status is "scheduled" — the cron sweep (lib/blogSchedule.ts) flips the post to "published" once this time passes. */
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  /** Set when a post is first published — used for public ordering and the sitemap, kept even if later unpublished and republished. */
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A single global row (always id 1) recording the accounting-period close
 * point — any invoice issued on or before booksClosedThrough is locked:
 * it can no longer be regenerated, refreshed, or cancelled, since it's
 * been booked in the books. Correcting a locked invoice is a credit-note
 * question for accounting, not something this app does in place. Null
 * means nothing has been closed yet (everything stays editable).
 */
export const accountingSettings = pgTable("accounting_settings", {
  id: serial("id").primaryKey(),
  booksClosedThrough: timestamp("books_closed_through", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Coupon = typeof coupons.$inferSelect;
export type NewCoupon = typeof coupons.$inferInsert;
export type Enrollment = typeof enrollments.$inferSelect;
export type NewEnrollment = typeof enrollments.$inferInsert;
export type Payment = typeof payments.$inferSelect;
export type NewPayment = typeof payments.$inferInsert;
export type CreditNote = typeof creditNotes.$inferSelect;
export type NewCreditNote = typeof creditNotes.$inferInsert;
export type DemoRequest = typeof demoRequests.$inferSelect;
export type NewDemoRequest = typeof demoRequests.$inferInsert;
export type BlogPost = typeof blogPosts.$inferSelect;
export type NewBlogPost = typeof blogPosts.$inferInsert;
export type BlogSeries = typeof blogSeries.$inferSelect;
export type NewBlogSeries = typeof blogSeries.$inferInsert;
export type WordOfTheDay = typeof wordOfTheDay.$inferSelect;
export type NewWordOfTheDay = typeof wordOfTheDay.$inferInsert;
export type AccountingSettings = typeof accountingSettings.$inferSelect;
