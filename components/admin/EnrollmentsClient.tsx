"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Download, Plus } from "lucide-react";

import { isAdmitted } from "@/lib/admission";
import { defaultAdmissionLetterBody } from "@/lib/admissionLetterTemplate";
import { GST_RATE_PERCENT } from "@/lib/company";
import { PROGRAMS } from "@/lib/content";
import { INDIAN_STATE_NAMES } from "@/lib/indianStates";
import { formatPaiseAsInr, paiseToRupees } from "@/lib/money";

export type PaymentRow = {
  id: number;
  enrollmentId: number;
  type: "full" | "registration" | "balance" | "advance";
  amount: number;
  status: "created" | "paid" | "failed" | "expired";
  razorpayPaymentLinkId: string | null;
  razorpayPaymentId: string | null;
  paymentLinkUrl: string | null;
  paidAt: string | null;
  invoiceSent: boolean;
  invoiceNumber: string | null;
  invoiceCancelled: boolean;
  invoiceCancelledAt: string | null;
  createdAt: string;
};

export type EnrollmentStatus = "pending" | "registration_paid" | "fully_paid" | "refund_requested" | "cancelled";

export type EnrollmentRow = {
  id: number;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string;
  candidateState: string | null;
  candidateAddress: string | null;
  candidateGstin: string | null;
  programSlug: string;
  couponId: number | null;
  salesExecutive: string | null;
  totalFee: number;
  registrationFeeAmount: number | null;
  amountPaid: number;
  status: EnrollmentStatus;
  batchDetails: string | null;
  admissionLetterSent: boolean;
  admissionLetterBody: string | null;
  admissionNumber: string | null;
  admissionLetterSentAt: string | null;
  paymentCompletedEmailSent: boolean;
  paymentCompletedEmailSentAt: string | null;
  createdAt: string;
  payments: PaymentRow[];
};

const STATUS_LABEL: Record<EnrollmentStatus, string> = {
  pending: "New",
  registration_paid: "Registered",
  fully_paid: "Paid in Full",
  refund_requested: "Asked for Refund",
  cancelled: "Cancelled",
};

/**
 * Status colors carry meaning (not just identity), so they follow the
 * good/warning/critical/neutral convention already used elsewhere on this
 * page (green for paid, red for cancel/refund) rather than an arbitrary
 * palette — always paired with the text label, never color alone.
 */
const STATUS_BADGE: Record<EnrollmentStatus, string> = {
  pending: "bg-slate-100 text-slate-700",
  registration_paid: "bg-amber-100 text-amber-800",
  fully_paid: "bg-green-100 text-green-800",
  refund_requested: "bg-red-100 text-red-800",
  cancelled: "bg-slate-100 text-slate-500",
};

const PIE_COLOR: Record<"pending" | "registration_paid" | "fully_paid" | "refund_requested", string> = {
  pending: "#94a3b8",
  registration_paid: "#d97706",
  fully_paid: "#15803d",
  refund_requested: "#dc2626",
};

const PAYMENT_TYPE_LABEL: Record<PaymentRow["type"], string> = {
  full: "Full Payment",
  registration: "Registration Fee",
  balance: "Balance Payment",
  advance: "Advance Payment",
};

const STATUS_FILTERS: { status: EnrollmentStatus; label: string }[] = [
  { status: "pending", label: STATUS_LABEL.pending },
  { status: "registration_paid", label: STATUS_LABEL.registration_paid },
  { status: "fully_paid", label: STATUS_LABEL.fully_paid },
  { status: "refund_requested", label: STATUS_LABEL.refund_requested },
  { status: "cancelled", label: STATUS_LABEL.cancelled },
];

export default function EnrollmentsClient({
  initialEnrollments,
}: {
  initialEnrollments: EnrollmentRow[];
}) {
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>(initialEnrollments);
  const [showCreate, setShowCreate] = useState(false);
  const [statusFilter, setStatusFilter] = useState<EnrollmentStatus | "all">("all");

  async function refresh() {
    const res = await fetch("/api/admin/enrollments");
    const data = await res.json();
    setEnrollments(data.enrollments ?? []);
  }

  /** Cancelled enrollments are dropped, same as the invoices summary — their balance will never be collected. */
  const summary = useMemo(() => {
    const live = enrollments.filter((e) => e.status !== "cancelled");
    const received = live.reduce((sum, e) => sum + e.amountPaid, 0);
    const revenue = live.reduce((sum, e) => sum + Math.round(e.amountPaid / (1 + GST_RATE_PERCENT / 100)), 0);
    const pending = live.reduce((sum, e) => sum + Math.max(e.totalFee - e.amountPaid, 0), 0);
    return { received, revenue, pending };
  }, [enrollments]);

  const statusCounts = useMemo(() => {
    const counts: Record<EnrollmentStatus, number> = {
      pending: 0,
      registration_paid: 0,
      fully_paid: 0,
      refund_requested: 0,
      cancelled: 0,
    };
    for (const e of enrollments) counts[e.status]++;
    return counts;
  }, [enrollments]);

  const filteredEnrollments = useMemo(() => {
    if (statusFilter === "all") return enrollments;
    return enrollments.filter((e) => e.status === statusFilter);
  }, [enrollments, statusFilter]);

  return (
    <>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold">Enrollments</h1>
        <div className="flex items-center gap-3">
          <Link
            href="/api/admin/enrollments/export"
            className="flex items-center gap-2 rounded-lg border-2 border-line bg-white px-5 py-3 text-sm font-bold transition hover:border-sky-400"
          >
            <Download className="h-4 w-4" aria-hidden />
            Export to Excel
          </Link>
          <button
            onClick={() => setShowCreate((v) => !v)}
            aria-label={showCreate ? "Cancel new enrollment" : "New enrollment"}
            className="flex items-center gap-2 rounded-lg bg-sky-400 px-6 py-3 text-sm font-bold text-slate-900 transition-transform duration-150 hover:scale-105"
          >
            {showCreate ? (
              "Cancel"
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden />
                New Enrollment
              </>
            )}
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 rounded-2xl border-2 border-line bg-slate-50 p-5">
        <div>
          <div className="text-xs font-bold tracking-wide uppercase opacity-60">Amount Collected</div>
          <div className="mt-1 font-display text-2xl font-bold text-green-700">
            {formatPaiseAsInr(summary.received)}
          </div>
        </div>
        <div>
          <div className="text-xs font-bold tracking-wide uppercase opacity-60">Revenue (excl. GST)</div>
          <div className="mt-1 font-display text-2xl font-bold text-sky-700">
            {formatPaiseAsInr(summary.revenue)}
          </div>
        </div>
        <div className="col-span-2">
          <div className="text-xs font-bold tracking-wide uppercase opacity-60">Amount Pending</div>
          <div className="mt-1 font-display text-2xl font-bold text-amber-700">
            {formatPaiseAsInr(summary.pending)}
          </div>
        </div>
      </div>

      <EnrollmentStatusChart enrollments={enrollments} />

      {showCreate && (
        <CreateEnrollmentForm
          onCreated={() => {
            setShowCreate(false);
            refresh();
          }}
        />
      )}

      <div className="mt-10 flex flex-wrap items-center gap-2">
        <button
          onClick={() => setStatusFilter("all")}
          className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
            statusFilter === "all" ? "bg-sky-400 text-slate-900" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          All ({enrollments.length})
        </button>
        {STATUS_FILTERS.map(({ status, label }) => (
          <button
            key={status}
            onClick={() => setStatusFilter(status)}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
              statusFilter === status ? "bg-sky-400 text-slate-900" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {label} ({statusCounts[status]})
          </button>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-6">
        {filteredEnrollments.length === 0 ? (
          <p className="text-sm opacity-60">
            {enrollments.length === 0 ? "No enrollments yet." : "No enrollments match this filter."}
          </p>
        ) : (
          filteredEnrollments.map((enrollment) => (
            <EnrollmentCard
              key={enrollment.id}
              enrollment={enrollment}
              allEnrollments={enrollments}
              onChanged={refresh}
            />
          ))
        )}
      </div>
    </>
  );
}

const PIE_BUCKETS: { status: "pending" | "registration_paid" | "fully_paid" | "refund_requested"; label: string }[] =
  [
    { status: "pending", label: STATUS_LABEL.pending },
    { status: "registration_paid", label: STATUS_LABEL.registration_paid },
    { status: "fully_paid", label: STATUS_LABEL.fully_paid },
    { status: "refund_requested", label: STATUS_LABEL.refund_requested },
  ];

/** Donut breakdown of the four live statuses — cancelled enrollments are excluded since they're not part of this funnel. */
function EnrollmentStatusChart({ enrollments }: { enrollments: EnrollmentRow[] }) {
  const counts = useMemo(() => {
    const byStatus = { pending: 0, registration_paid: 0, fully_paid: 0, refund_requested: 0 };
    for (const e of enrollments) {
      if (e.status in byStatus) byStatus[e.status as keyof typeof byStatus]++;
    }
    return byStatus;
  }, [enrollments]);

  const total = counts.pending + counts.registration_paid + counts.fully_paid + counts.refund_requested;

  if (total === 0) return null;

  const radius = 60;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;
  const segments = PIE_BUCKETS.reduce<
    { status: (typeof PIE_BUCKETS)[number]["status"]; label: string; count: number; fraction: number; dash: number; offset: number }[]
  >((acc, { status, label }) => {
    const count = counts[status];
    const fraction = count / total;
    const dash = fraction * circumference;
    const offset = acc.length > 0 ? acc[acc.length - 1].offset + acc[acc.length - 1].dash : 0;
    acc.push({ status, label, count, fraction, dash, offset });
    return acc;
  }, []);

  return (
    <div className="mt-8 flex flex-col items-center gap-8 rounded-2xl border-2 border-line bg-white p-6 sm:flex-row sm:items-center">
      <svg width="160" height="160" viewBox="0 0 160 160" role="img" aria-label="Enrollment status breakdown">
        <g transform="translate(80,80) rotate(-90)">
          <circle r={radius} fill="none" stroke="#e2e8f0" strokeWidth={strokeWidth} />
          {segments
            .filter((s) => s.count > 0)
            .map((s) => (
              <circle
                key={s.status}
                r={radius}
                fill="none"
                stroke={PIE_COLOR[s.status]}
                strokeWidth={strokeWidth}
                strokeDasharray={`${s.dash} ${circumference - s.dash}`}
                strokeDashoffset={-s.offset}
              >
                <title>
                  {s.label}: {s.count} ({Math.round(s.fraction * 100)}%)
                </title>
              </circle>
            ))}
        </g>
        <text x="80" y="76" textAnchor="middle" className="fill-slate-900 text-2xl font-bold">
          {total}
        </text>
        <text x="80" y="94" textAnchor="middle" className="fill-slate-500 text-[11px] font-semibold uppercase">
          total
        </text>
      </svg>

      <ul className="flex flex-1 flex-col gap-2.5 text-sm">
        {segments.map((s) => (
          <li key={s.status} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: PIE_COLOR[s.status] }}
              />
              {s.label}
            </span>
            <span className="font-bold">
              {s.count} <span className="font-normal opacity-60">({Math.round(s.fraction * 100)}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type EnrollmentFieldsValue = {
  name: string;
  email: string;
  phone: string;
  state: string;
  address: string;
  gstin: string;
  programSlug: string;
  totalFee: string;
  registrationFeeAmount: string;
  salesExecutive: string;
};

/** Shared field set used by both the create and edit forms, so validation/layout only lives in one place. */
function EnrollmentFields({
  idPrefix,
  value,
  onChange,
  feeMismatch,
}: {
  idPrefix: string;
  value: EnrollmentFieldsValue;
  onChange: <K extends keyof EnrollmentFieldsValue>(key: K, v: EnrollmentFieldsValue[K]) => void;
  feeMismatch: boolean;
}) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-name`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Candidate Name
        </label>
        <input
          id={`${idPrefix}-name`}
          placeholder="Full name"
          required
          value={value.name}
          onChange={(e) => onChange("name", e.target.value)}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-email`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Candidate Email
        </label>
        <input
          id={`${idPrefix}-email`}
          type="email"
          placeholder="candidate@example.com"
          required
          value={value.email}
          onChange={(e) => onChange("email", e.target.value)}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-phone`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Candidate Phone
        </label>
        <input
          id={`${idPrefix}-phone`}
          type="tel"
          inputMode="numeric"
          placeholder="9876543210"
          pattern="[6-9][0-9]{9}"
          maxLength={10}
          title="10-digit Indian mobile number"
          required
          value={value.phone}
          onChange={(e) => onChange("phone", e.target.value.replace(/\D/g, "").slice(0, 10))}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-state`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Candidate State
        </label>
        <select
          id={`${idPrefix}-state`}
          required
          value={value.state}
          onChange={(e) => onChange("state", e.target.value)}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        >
          <option value="" disabled>
            Select state (for GST invoice)
          </option>
          {INDIAN_STATE_NAMES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-address`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Billing Address (optional, shown on invoice)
        </label>
        <textarea
          id={`${idPrefix}-address`}
          rows={2}
          placeholder="Street, city, PIN code"
          value={value.address}
          onChange={(e) => onChange("address", e.target.value)}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-gstin`} className="mb-1.5 block text-xs font-bold text-slate-700">
          GSTIN (optional, for employer-paid invoices)
        </label>
        <input
          id={`${idPrefix}-gstin`}
          placeholder="22AAAAA0000A1Z5"
          maxLength={15}
          value={value.gstin}
          onChange={(e) => onChange("gstin", e.target.value.toUpperCase())}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm uppercase outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-program`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Program
        </label>
        <select
          id={`${idPrefix}-program`}
          value={value.programSlug}
          onChange={(e) => onChange("programSlug", e.target.value)}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        >
          {PROGRAMS.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-total-fee`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Total Agreed Fee (₹, after any discount)
        </label>
        <input
          id={`${idPrefix}-total-fee`}
          type="number"
          min="1"
          placeholder="e.g. 105000"
          required
          value={value.totalFee}
          onChange={(e) => onChange("totalFee", e.target.value)}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-sales-exec`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Sales Executive (lead owner)
        </label>
        <input
          id={`${idPrefix}-sales-exec`}
          placeholder="Your name / initials"
          value={value.salesExecutive}
          onChange={(e) => onChange("salesExecutive", e.target.value)}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-registration-fee`} className="mb-1.5 block text-xs font-bold text-slate-700">
          Registration Fee Amount (optional, min ₹3,000)
        </label>
        <input
          id={`${idPrefix}-registration-fee`}
          type="number"
          min="3000"
          placeholder="₹ amount, e.g. 10000"
          value={value.registrationFeeAmount}
          onChange={(e) => onChange("registrationFeeAmount", e.target.value)}
          className="w-full rounded-lg border-2 border-line px-4 py-3 text-sm outline-none focus:border-sky-400"
        />
        {feeMismatch && (
          <p className="mt-1.5 text-xs font-semibold text-red-600">
            Registration fee must be less than the total fee.
          </p>
        )}
      </div>
      <p className="-mt-2 text-xs opacity-60 sm:col-span-2">
        Registration fee is optional — if set, the candidate sees both a &quot;pay
        registration fee&quot; and &quot;pay full fee&quot; option when they enter their
        details to pay.
      </p>
    </>
  );
}

const EMPTY_FIELDS: EnrollmentFieldsValue = {
  name: "",
  email: "",
  phone: "",
  state: "",
  address: "",
  gstin: "",
  programSlug: PROGRAMS[0]?.slug ?? "",
  totalFee: "",
  registrationFeeAmount: "",
  salesExecutive: "",
};

function CreateEnrollmentForm({ onCreated }: { onCreated: () => void }) {
  const [fields, setFields] = useState<EnrollmentFieldsValue>(EMPTY_FIELDS);
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const feeMismatch =
    fields.registrationFeeAmount !== "" && Number(fields.registrationFeeAmount) >= Number(fields.totalFee || 0);

  function handleChange<K extends keyof EnrollmentFieldsValue>(key: K, v: EnrollmentFieldsValue[K]) {
    setFields((f) => ({ ...f, [key]: v }));
  }

  function handleReview(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (feeMismatch) return;
    setStep("confirm");
  }

  async function handleConfirm() {
    setError(null);
    setSubmitting(true);

    const res = await fetch("/api/admin/enrollments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: fields.name,
        email: fields.email,
        phone: fields.phone,
        state: fields.state,
        address: fields.address,
        gstin: fields.gstin,
        programSlug: fields.programSlug,
        totalFee: Number(fields.totalFee),
        registrationFeeAmount: fields.registrationFeeAmount ? Number(fields.registrationFeeAmount) : null,
        salesExecutive: fields.salesExecutive,
      }),
    });

    if (!res.ok) {
      setError("Couldn't create the enrollment — check the fields and try again.");
      setSubmitting(false);
      setStep("form");
      return;
    }

    setSubmitting(false);
    onCreated();
  }

  if (step === "confirm") {
    const program = PROGRAMS.find((p) => p.slug === fields.programSlug);
    return (
      <div className="mt-6 flex flex-col gap-5 rounded-2xl border-2 border-sky-400 bg-sky-50 p-6">
        <h3 className="font-display text-lg font-bold">Confirm before creating</h3>
        <dl className="grid gap-2.5 text-sm sm:grid-cols-2">
          <div>
            <dt className="opacity-60">Candidate</dt>
            <dd className="font-bold">{fields.name}</dd>
          </div>
          <div>
            <dt className="opacity-60">Contact</dt>
            <dd className="font-bold">
              {fields.email} · {fields.phone}
            </dd>
          </div>
          <div>
            <dt className="opacity-60">Program</dt>
            <dd className="font-bold">{program?.name ?? fields.programSlug}</dd>
          </div>
          <div>
            <dt className="opacity-60">State</dt>
            <dd className="font-bold">{fields.state}</dd>
          </div>
          <div>
            <dt className="opacity-60">Total Fee</dt>
            <dd className="text-lg font-bold text-sky-700">
              {formatPaiseAsInr(Math.round(Number(fields.totalFee) * 100))}
            </dd>
          </div>
          <div>
            <dt className="opacity-60">Registration Fee</dt>
            <dd className="font-bold">
              {fields.registrationFeeAmount
                ? formatPaiseAsInr(Math.round(Number(fields.registrationFeeAmount) * 100))
                : "Not offered"}
            </dd>
          </div>
        </dl>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setStep("form")}
            className="rounded-lg border-2 border-line bg-white px-5 py-3 text-sm font-bold"
          >
            ← Back and edit
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="flex-1 rounded-lg bg-sky-400 px-7 py-3 text-sm font-bold text-slate-900 transition-transform duration-150 hover:scale-105 disabled:opacity-60"
          >
            {submitting ? "Creating…" : "Confirm and create"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleReview}
      className="mt-6 grid gap-5 rounded-2xl border-2 border-line bg-white p-6 sm:grid-cols-2"
    >
      <EnrollmentFields idPrefix="enrollment" value={fields} onChange={handleChange} feeMismatch={feeMismatch} />

      {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}

      <button
        type="submit"
        disabled={feeMismatch}
        className="w-fit rounded-lg bg-sky-400 px-7 py-3 text-sm font-bold text-slate-900 transition-transform duration-150 hover:scale-105 disabled:opacity-60 sm:col-span-2"
      >
        Review and create
      </button>
    </form>
  );
}

function EditEnrollmentForm({
  enrollment,
  onSaved,
  onCancel,
}: {
  enrollment: EnrollmentRow;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [fields, setFields] = useState<EnrollmentFieldsValue>({
    name: enrollment.candidateName,
    email: enrollment.candidateEmail,
    phone: enrollment.candidatePhone,
    state: enrollment.candidateState ?? "",
    address: enrollment.candidateAddress ?? "",
    gstin: enrollment.candidateGstin ?? "",
    programSlug: enrollment.programSlug,
    totalFee: String(paiseToRupees(enrollment.totalFee)),
    registrationFeeAmount:
      enrollment.registrationFeeAmount !== null ? String(paiseToRupees(enrollment.registrationFeeAmount)) : "",
    salesExecutive: enrollment.salesExecutive ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const feeMismatch =
    fields.registrationFeeAmount !== "" && Number(fields.registrationFeeAmount) >= Number(fields.totalFee || 0);

  function handleChange<K extends keyof EnrollmentFieldsValue>(key: K, v: EnrollmentFieldsValue[K]) {
    setFields((f) => ({ ...f, [key]: v }));
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (feeMismatch) return;
    setSubmitting(true);

    const res = await fetch(`/api/admin/enrollments/${enrollment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: fields.name,
        email: fields.email,
        phone: fields.phone,
        state: fields.state,
        address: fields.address,
        gstin: fields.gstin,
        programSlug: fields.programSlug,
        totalFee: Number(fields.totalFee),
        registrationFeeAmount: fields.registrationFeeAmount ? Number(fields.registrationFeeAmount) : null,
        salesExecutive: fields.salesExecutive,
      }),
    });

    if (!res.ok) {
      setError("Couldn't save — check the fields and try again.");
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    onSaved();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 grid gap-5 rounded-xl border-2 border-sky-400 bg-sky-50 p-5 sm:grid-cols-2"
    >
      {enrollment.amountPaid > 0 && (
        <p className="rounded-lg border-2 border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 sm:col-span-2">
          This candidate has already paid — any invoice, admission letter or registration letter
          already issued was built from the old details and won&apos;t update on its own. After
          saving, use each document&apos;s Regenerate/Refresh in Drive action if it needs to reflect
          this correction.
        </p>
      )}

      <EnrollmentFields
        idPrefix={`edit-${enrollment.id}`}
        value={fields}
        onChange={handleChange}
        feeMismatch={feeMismatch}
      />

      {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}

      <div className="flex gap-3 sm:col-span-2">
        <button type="button" onClick={onCancel} className="rounded-lg border-2 border-line bg-white px-5 py-3 text-sm font-bold">
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting || feeMismatch}
          className="rounded-lg bg-sky-400 px-7 py-3 text-sm font-bold text-slate-900 transition-transform duration-150 hover:scale-105 disabled:opacity-60"
        >
          {submitting ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}

function EnrollmentCard({
  enrollment,
  allEnrollments,
  onChanged,
}: {
  enrollment: EnrollmentRow;
  allEnrollments: EnrollmentRow[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editingLetter, setEditingLetter] = useState(false);
  const programName = PROGRAMS.find((p) => p.slug === enrollment.programSlug)?.name ?? enrollment.programSlug;
  const remaining = enrollment.totalFee - enrollment.amountPaid;
  const canEdit = enrollment.status !== "cancelled";

  async function handleCancel() {
    if (!confirm("Cancel this enrollment? It can't be un-cancelled.")) return;
    await fetch(`/api/admin/enrollments/${enrollment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
    onChanged();
  }

  async function handleDelete() {
    if (!confirm("Delete this enrollment permanently? This can't be undone.")) return;
    await fetch(`/api/admin/enrollments/${enrollment.id}`, { method: "DELETE" });
    onChanged();
  }

  async function handleRefundRequested() {
    if (!confirm("Mark that this candidate has asked for a refund?")) return;
    await fetch(`/api/admin/enrollments/${enrollment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "refund_requested" }),
    });
    onChanged();
  }

  async function handleUndoRefundRequested() {
    await fetch(`/api/admin/enrollments/${enrollment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ undoRefundRequest: true }),
    });
    onChanged();
  }

  if (editing) {
    return (
      <div className="rounded-2xl border-2 border-line bg-white p-6">
        <EditEnrollmentForm enrollment={enrollment} onSaved={() => { setEditing(false); onChanged(); }} onCancel={() => setEditing(false)} />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-line bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-display text-lg font-bold">{enrollment.candidateName}</div>
          <div className="text-sm opacity-70">
            {enrollment.candidateEmail} · {enrollment.candidatePhone}
          </div>
          <div className="mt-1 text-sm font-semibold text-sky-700">{programName}</div>
          {enrollment.candidateState && (
            <div className="mt-1 text-xs opacity-60">State: {enrollment.candidateState}</div>
          )}
          {enrollment.candidateAddress && (
            <div className="mt-1 text-xs opacity-60">Address: {enrollment.candidateAddress}</div>
          )}
          {enrollment.candidateGstin && (
            <div className="mt-1 text-xs opacity-60">GSTIN: {enrollment.candidateGstin}</div>
          )}
          {enrollment.salesExecutive && (
            <div className="mt-1 text-xs opacity-60">Sales Executive: {enrollment.salesExecutive}</div>
          )}
          {enrollment.registrationFeeAmount !== null && (
            <div className="mt-1 text-xs opacity-60">
              Registration fee offered: {formatPaiseAsInr(enrollment.registrationFeeAmount)}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {enrollment.status === "pending" && enrollment.amountPaid > 0 ? (
            // Paid something, but less than the ₹3,000 registration minimum.
            <span className="rounded-full bg-orange-100 px-4 py-1.5 text-xs font-bold whitespace-nowrap text-orange-800">
              Advance paid, not registered
            </span>
          ) : (
            <span className={`rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap ${STATUS_BADGE[enrollment.status]}`}>
              {STATUS_LABEL[enrollment.status]}
            </span>
          )}
          {canEdit && (
            <button onClick={() => setEditing(true)} className="text-sm text-sky-700 hover:underline">
              Edit
            </button>
          )}
          {enrollment.status === "refund_requested" ? (
            <button onClick={handleUndoRefundRequested} className="text-sm text-slate-600 hover:underline">
              Undo refund request
            </button>
          ) : (
            enrollment.status !== "cancelled" &&
            enrollment.amountPaid > 0 && (
              <button onClick={handleRefundRequested} className="text-sm text-red-600 hover:underline">
                Mark refund requested
              </button>
            )
          )}
          {enrollment.status !== "cancelled" && (
            <button onClick={handleCancel} className="text-sm text-red-600 hover:underline">
              Cancel
            </button>
          )}
          {enrollment.amountPaid === 0 && (
            <button onClick={handleDelete} className="text-sm text-red-600 hover:underline">
              Delete
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-4 border-y border-line/60 py-3 text-sm">
        <div>
          <div className="text-xs opacity-60">Total Fee</div>
          <TotalFeeControl enrollment={enrollment} onSaved={onChanged} />
        </div>
        <div>
          <div className="text-xs opacity-60">Paid</div>
          <div className="font-bold">{formatPaiseAsInr(enrollment.amountPaid)}</div>
        </div>
        <div>
          <div className="text-xs opacity-60">Remaining</div>
          <div className="font-bold">{formatPaiseAsInr(Math.max(remaining, 0))}</div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <div className="text-xs font-bold tracking-wide uppercase opacity-60">Batch Details</div>
        <BatchDetailsControl enrollment={enrollment} onSaved={onChanged} />
      </div>

      {enrollment.payments.some((p) => p.type === "registration" && p.status === "paid") && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <div className="text-xs font-bold tracking-wide uppercase opacity-60">Registration Letter</div>
            <RegistrationLetterControl enrollment={enrollment} />
          </div>
        </div>
      )}

      {enrollment.status !== "cancelled" && remaining > 0 && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <div className="text-xs font-bold tracking-wide uppercase opacity-60">Payment Reminder</div>
            <PaymentReminderControl enrollment={enrollment} />
          </div>
        </div>
      )}

      {enrollment.amountPaid >= enrollment.totalFee && enrollment.amountPaid > 0 && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <div className="text-xs font-bold tracking-wide uppercase opacity-60">Payment Completed Email</div>
            <span className={enrollment.paymentCompletedEmailSent ? "font-semibold text-green-700" : "opacity-60"}>
              {enrollment.paymentCompletedEmailSent ? "Sent" : "Not sent"}
            </span>
            <PaymentCompletedEmailControl enrollment={enrollment} onSent={onChanged} />
          </div>
        </div>
      )}

      {isAdmitted(enrollment.amountPaid, enrollment.totalFee) && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <div className="text-xs font-bold tracking-wide uppercase opacity-60">Admission Letter</div>
            <span className={enrollment.admissionLetterSent ? "font-semibold text-green-700" : "opacity-60"}>
              {enrollment.admissionLetterSent ? "Sent" : "Not sent"}
              {enrollment.admissionNumber ? ` (${enrollment.admissionNumber})` : ""}
            </span>
            <AdmissionLetterControl enrollment={enrollment} onSent={onChanged} />
            <a
              href={`/api/admin/enrollments/${enrollment.id}/download-admission-letter`}
              className="flex items-center gap-1 text-sky-700 hover:underline"
            >
              <Download size={14} /> Download
            </a>
            <button
              onClick={() => setEditingLetter((v) => !v)}
              className="text-sky-700 hover:underline"
            >
              {editingLetter ? "Close" : "Edit letter"}
            </button>
          </div>
          {editingLetter && (
            <div className="mt-3 rounded-xl border-2 border-line bg-slate-50 p-4">
              <LetterBodyEditor
                enrollment={enrollment}
                programName={programName}
                onSaved={onChanged}
                onDone={() => setEditingLetter(false)}
              />
            </div>
          )}
        </div>
      )}

      {enrollment.payments.length > 0 && (
        <div className="mt-4">
          <div className="text-xs font-bold tracking-wide uppercase opacity-60">Payments</div>
          <ul className="mt-2 flex flex-col gap-2">
            {enrollment.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {PAYMENT_TYPE_LABEL[p.type]} — {formatPaiseAsInr(p.amount)} —{" "}
                  <span className={p.status === "paid" ? "font-bold text-green-700" : "opacity-70"}>
                    {p.status}
                  </span>
                  {p.invoiceNumber && (
                    <span className="opacity-60">
                      {" "}
                      ({p.invoiceNumber}
                      {p.invoiceCancelled ? ", cancelled" : !p.invoiceSent ? ", not sent" : ""})
                    </span>
                  )}
                </span>
                {p.status !== "paid" ? (
                  <div className="flex items-center gap-3">
                    {p.paymentLinkUrl && (
                      <a
                        href={p.paymentLinkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-700 hover:underline"
                      >
                        Payment link
                      </a>
                    )}
                    <MarkPaidControl payment={p} onConfirmed={onChanged} />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <InvoiceControl payment={p} onChanged={onChanged} />
                    {p.invoiceNumber && (
                      <a
                        href={`/api/admin/payments/${p.id}/download-invoice`}
                        className="flex items-center gap-1 text-sky-700 hover:underline"
                      >
                        <Download size={14} /> Download
                      </a>
                    )}
                    <ReassignPaymentControl
                      payment={p}
                      currentEnrollmentId={enrollment.id}
                      allEnrollments={allEnrollments}
                      onReassigned={onChanged}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {remaining > 0 && enrollment.status !== "cancelled" && (
        <AddPaymentForm enrollment={enrollment} onAdded={onChanged} />
      )}
    </div>
  );
}

function MarkPaidControl({ payment, onConfirmed }: { payment: PaymentRow; onConfirmed: () => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(paiseToRupees(payment.amount)));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (
      !confirm(
        "Mark this payment as received? Only do this once the money has actually come in — this does not email anything automatically.",
      )
    ) {
      return;
    }

    setSubmitting(true);
    const res = await fetch(`/api/admin/payments/${payment.id}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Number(amount) }),
    });

    if (!res.ok) {
      setError("Couldn't confirm the payment — try again.");
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setOpen(false);
    onConfirmed();
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="text-green-700 hover:underline">
        Mark as Paid
      </button>
    );
  }

  return (
    <form onSubmit={handleConfirm} className="flex items-center gap-2">
      <input
        type="number"
        min="1"
        step="0.01"
        aria-label="Amount actually received (₹)"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className="w-28 rounded-lg border-2 border-line px-2 py-1.5 text-sm outline-none focus:border-sky-400"
      />
      <button
        type="submit"
        disabled={submitting}
        className="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
      >
        {submitting ? "Confirming…" : "Confirm"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs opacity-60 hover:underline">
        Cancel
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </form>
  );
}

/**
 * Invoice lifecycle for a paid payment, as two deliberately separate
 * manual steps: Generate/Regenerate (builds and stores the PDF, never
 * emails anything — safe to click any number of times to review via
 * Download first) and Send (the only action that actually emails it).
 * Regenerate reuses the existing invoice number unless it was cancelled,
 * and resets invoiceSent back to false so a changed document gets
 * explicitly resent. It stays available even after an invoice has been
 * sent — only blocked once the invoice is locked (booked in the
 * accounts), at which point a credit note is the right tool instead.
 */
function InvoiceControl({ payment, onChanged }: { payment: PaymentRow; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const hasUsableInvoice = !!payment.invoiceNumber && !payment.invoiceCancelled;

  async function handleGenerate() {
    setBusy(true);
    const res = await fetch(`/api/admin/payments/${payment.id}/generate-invoice`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(false);

    if (!res.ok) {
      alert(
        data.error === "invoice_locked"
          ? "This invoice is booked in the accounts and locked — a credit note is needed to correct it, not a regenerate."
          : "Couldn't generate the invoice — try again.",
      );
      return;
    }
    onChanged();
  }

  async function handleSend() {
    if (
      !confirm(
        payment.invoiceSent
          ? "Resend this invoice to the candidate's current email?"
          : "Send this invoice to the candidate's current email?",
      )
    ) {
      return;
    }

    setBusy(true);
    const res = await fetch(`/api/admin/payments/${payment.id}/send-invoice`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(false);

    if (!res.ok) {
      alert("Couldn't send the invoice — try again.");
      return;
    }
    if (!data.sent) {
      alert("Couldn't send the email — check the address and try again.");
    }
    onChanged();
  }

  if (!hasUsableInvoice) {
    return (
      <button onClick={handleGenerate} disabled={busy} className="text-sky-700 hover:underline disabled:opacity-50">
        {busy ? "Generating…" : "Generate invoice"}
      </button>
    );
  }

  return (
    <>
      <button onClick={handleGenerate} disabled={busy} className="text-sky-700 hover:underline disabled:opacity-50">
        {busy ? "Generating…" : "Regenerate"}
      </button>
      <button onClick={handleSend} disabled={busy} className="font-semibold text-sky-700 hover:underline disabled:opacity-50">
        {busy ? "Sending…" : payment.invoiceSent ? "Resend invoice" : "Send invoice"}
      </button>
    </>
  );
}

/**
 * Batch/cohort info, editable at any time (before or after payment) —
 * unlike the candidate/fee-details edit form, this isn't locked once
 * amountPaid > 0, since the batch is usually only known/assigned around
 * admission time. Included on the admission letter once set; resending
 * the letter after changing this picks up the new value.
 */
/**
 * Edits just the total fee — separate from the full candidate/fee-details
 * edit form, which the API locks once a payment exists. This one works
 * at any time (negotiated discount, correction, scholarship applied
 * later), since the server recomputes amountPaid/status afterward.
 */
function TotalFeeControl({ enrollment, onSaved }: { enrollment: EnrollmentRow; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(paiseToRupees(enrollment.totalFee)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    if (
      !confirm(
        "Update the total fee? If this brings the amount already paid up to (or past) the new total, the enrollment will move straight to fully paid.",
      )
    ) {
      return;
    }

    setError(null);
    setSaving(true);
    const res = await fetch(`/api/admin/enrollments/${enrollment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ totalFee: amount }),
    });
    setSaving(false);

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(
        data.error === "total_fee_below_amount_paid"
          ? "Can't be less than what's already been paid."
          : "Couldn't save — try again.",
      );
      return;
    }
    setEditing(false);
    onSaved();
  }

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{formatPaiseAsInr(enrollment.totalFee)}</span>
        <button
          onClick={() => {
            setValue(String(paiseToRupees(enrollment.totalFee)));
            setError(null);
            setEditing(true);
          }}
          className="text-xs text-sky-700 hover:underline"
        >
          Edit
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="number"
        min="1"
        step="0.01"
        aria-label="Total fee (₹)"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-28 rounded-lg border-2 border-line px-2 py-1.5 text-sm outline-none focus:border-sky-400"
      />
      <button
        onClick={handleSave}
        disabled={saving}
        className="rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save"}
      </button>
      <button onClick={() => setEditing(false)} className="text-xs opacity-60 hover:underline">
        Cancel
      </button>
      {error && <p className="w-full text-xs text-red-600">{error}</p>}
    </div>
  );
}

function BatchDetailsControl({ enrollment, onSaved }: { enrollment: EnrollmentRow; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(enrollment.batchDetails ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    const res = await fetch(`/api/admin/enrollments/${enrollment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchDetails: value }),
    });
    setSaving(false);

    if (!res.ok) {
      alert("Couldn't save batch details — try again.");
      return;
    }
    setEditing(false);
    onSaved();
  }

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <span className={enrollment.batchDetails ? "" : "opacity-60"}>{enrollment.batchDetails || "Not set"}</span>
        <button
          onClick={() => {
            setValue(enrollment.batchDetails ?? "");
            setEditing(true);
          }}
          className="text-sky-700 hover:underline"
        >
          {enrollment.batchDetails ? "Edit" : "Set"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-wrap items-center gap-2">
      <input
        aria-label="Batch details"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="e.g. Batch 14 — starts 15 Jan 2027, weekday evenings"
        className="min-w-[260px] flex-1 rounded-lg border-2 border-line px-3 py-1.5 text-sm outline-none focus:border-sky-400"
      />
      <button
        onClick={handleSave}
        disabled={saving}
        className="rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save"}
      </button>
      <button onClick={() => setEditing(false)} className="text-xs opacity-60 hover:underline">
        Cancel
      </button>
    </div>
  );
}

/**
 * Send/Download/Refresh for the registration-confirmation letter, right
 * on the enrollment card — mirrors RegistrationRowItem on the Registrations
 * page (same three endpoints), so the two don't require switching tabs to
 * do the same thing. No sent/not-sent tracking exists for this letter
 * (unlike the admission letter), so it's always offered the same way.
 */
function RegistrationLetterControl({ enrollment }: { enrollment: EnrollmentRow }) {
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  async function handleSend() {
    if (!confirm(`Send the registration-confirmation letter to ${enrollment.candidateEmail}?`)) return;

    setSending(true);
    const res = await fetch(`/api/admin/enrollments/${enrollment.id}/send-registration-confirmation`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    setSending(false);

    if (!res.ok) {
      alert("Couldn't send the registration letter — try again.");
      return;
    }
    if (!data.sent) {
      alert("Letter processed, but the email couldn't be sent — check the address and try again.");
    } else {
      alert(`Sent to ${enrollment.candidateEmail}.`);
    }
  }

  async function handleRefreshDrive() {
    setRefreshing(true);
    const res = await fetch(`/api/admin/enrollments/${enrollment.id}/refresh-registration-letter-drive`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    setRefreshing(false);

    if (!res.ok) {
      alert(
        data.error === "not_configured"
          ? "Google Drive sync isn't configured on this environment — nothing to refresh here."
          : "Couldn't refresh the Drive copy — try again.",
      );
      return;
    }
    alert("Drive copy refreshed.");
  }

  return (
    <>
      <button
        onClick={handleSend}
        disabled={sending}
        className="text-sky-700 hover:underline disabled:opacity-50"
      >
        {sending ? "Sending…" : "Send"}
      </button>
      <a
        href={`/api/admin/enrollments/${enrollment.id}/download-registration-confirmation`}
        className="flex items-center gap-1 text-sky-700 hover:underline"
      >
        <Download size={14} /> Download
      </a>
      <button
        onClick={handleRefreshDrive}
        disabled={refreshing}
        className="text-sky-700 hover:underline disabled:opacity-50"
      >
        {refreshing ? "Refreshing…" : "Refresh in Drive"}
      </button>
    </>
  );
}

/** Sends (or resends) the admission letter for a fully_paid enrollment — same resend-vs-fresh split as SendInvoiceControl, but per enrollment rather than per payment. */
function AdmissionLetterControl({ enrollment, onSent }: { enrollment: EnrollmentRow; onSent: () => void }) {
  const [sending, setSending] = useState(false);
  const label = enrollment.admissionLetterSent ? "Resend" : "Send";

  async function handleSend() {
    if (
      !confirm(
        enrollment.admissionLetterSent
          ? `Resend the admission letter to ${enrollment.candidateEmail}?`
          : `Send an admission letter to ${enrollment.candidateEmail}?`,
      )
    ) {
      return;
    }

    setSending(true);
    const res = await fetch(`/api/admin/enrollments/${enrollment.id}/send-admission-letter`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setSending(false);

    if (!res.ok) {
      alert("Couldn't send the admission letter — try again.");
      return;
    }
    if (!data.sent) {
      alert("Admission letter processed, but the email couldn't be sent — check the address and try again.");
    } else {
      alert(`Sent to ${enrollment.candidateEmail}.`);
    }
    onSent();
  }

  return (
    <button onClick={handleSend} disabled={sending} className="text-sky-700 hover:underline disabled:opacity-50">
      {sending ? "Sending…" : label}
    </button>
  );
}

/** A plain, one-off nudge email about the remaining balance — manual only, no tracking of when or how often it's been sent, just a trigger the admin clicks whenever they want to chase a candidate. */
function PaymentReminderControl({ enrollment }: { enrollment: EnrollmentRow }) {
  const [sending, setSending] = useState(false);

  async function handleSend() {
    if (!confirm(`Send a payment reminder to ${enrollment.candidateEmail}?`)) return;

    setSending(true);
    const res = await fetch(`/api/admin/enrollments/${enrollment.id}/send-payment-reminder`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setSending(false);

    if (!res.ok) {
      alert("Couldn't send the reminder — try again.");
      return;
    }
    if (!data.sent) {
      alert("Reminder processed, but the email couldn't be sent — check the address and try again.");
    } else {
      alert(`Sent to ${enrollment.candidateEmail}.`);
    }
  }

  return (
    <button onClick={handleSend} disabled={sending} className="text-sky-700 hover:underline disabled:opacity-50">
      {sending ? "Sending…" : "Send Reminder"}
    </button>
  );
}

/** Confirms the fee has been received in full — separate from the admission letter, since admission can now happen earlier at 50% paid (lib/admission.ts). Same resend-vs-fresh label as the other letter controls, but there's no PDF here, just a plain email. */
function PaymentCompletedEmailControl({ enrollment, onSent }: { enrollment: EnrollmentRow; onSent: () => void }) {
  const [sending, setSending] = useState(false);
  const label = enrollment.paymentCompletedEmailSent ? "Resend" : "Send";

  async function handleSend() {
    if (
      !confirm(
        enrollment.paymentCompletedEmailSent
          ? `Resend the payment-completed email to ${enrollment.candidateEmail}?`
          : `Send a payment-completed email to ${enrollment.candidateEmail}?`,
      )
    ) {
      return;
    }

    setSending(true);
    const res = await fetch(`/api/admin/enrollments/${enrollment.id}/send-payment-completed-email`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    setSending(false);

    if (!res.ok) {
      alert("Couldn't send the email — try again.");
      return;
    }
    if (!data.sent) {
      alert("Processed, but the email couldn't be sent — check the address and try again.");
    } else {
      alert(`Sent to ${enrollment.candidateEmail}.`);
    }
    onSent();
  }

  return (
    <button onClick={handleSend} disabled={sending} className="text-sky-700 hover:underline disabled:opacity-50">
      {sending ? "Sending…" : label}
    </button>
  );
}

/**
 * The admission letter's editable message — fully admin-controlled per
 * enrollment rather than fixed in code, since wording is expected to
 * change as the business does. The letterhead, batch card, candidate
 * details card and footer stay fixed; this textarea is everything else.
 */
function LetterBodyEditor({
  enrollment,
  programName,
  onSaved,
  onDone,
}: {
  enrollment: EnrollmentRow;
  programName: string;
  onSaved: () => void;
  onDone: () => void;
}) {
  const defaultText = defaultAdmissionLetterBody({
    candidateName: enrollment.candidateName,
    programName,
    totalFeePaise: enrollment.totalFee,
    amountPaidPaise: enrollment.amountPaid,
  });
  const [text, setText] = useState(enrollment.admissionLetterBody ?? defaultText);
  const [saving, setSaving] = useState(false);
  const isCustom = !!enrollment.admissionLetterBody;

  async function save(value: string) {
    setSaving(true);
    const res = await fetch(`/api/admin/enrollments/${enrollment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ admissionLetterBody: value }),
    });
    setSaving(false);

    if (!res.ok) {
      alert("Couldn't save the letter text — try again.");
      return false;
    }
    onSaved();
    return true;
  }

  async function handleSave() {
    if (await save(text)) onDone();
  }

  async function handleResetToDefault() {
    if (!confirm("Clear your custom wording and revert to the default letter text?")) return;
    if (await save("")) setText(defaultText);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold tracking-wide uppercase opacity-60">
          Letter text {isCustom ? "(customized)" : "(default)"}
        </p>
        <p className="text-xs opacity-50">
          The letterhead, batch card, candidate details and footer stay fixed — this is the message in between.
        </p>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
        className="w-full rounded-lg border-2 border-line bg-white px-4 py-3 font-mono text-sm outline-none focus:border-sky-400"
      />
      <div className="flex items-center gap-3">
        <button
          onClick={handleSave}
          disabled={saving}
          className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        {isCustom && (
          <button onClick={handleResetToDefault} className="text-xs font-semibold text-red-600 hover:underline">
            Reset to default
          </button>
        )}
        <button onClick={onDone} className="text-xs opacity-60 hover:underline">
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * For the "money was recorded against the wrong candidate" case — moves a
 * paid payment onto a different enrollment and lets both sides' totals
 * recompute from their actual payment rows. Does not resend an invoice;
 * the original one already went to the wrong enrollment's email, and
 * whether/how to correct that is an accounting call, not an automatic one.
 */
function ReassignPaymentControl({
  payment,
  currentEnrollmentId,
  allEnrollments,
  onReassigned,
}: {
  payment: PaymentRow;
  currentEnrollmentId: number;
  allEnrollments: EnrollmentRow[];
  onReassigned: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [targetId, setTargetId] = useState<number | null>(null);
  const [sendCancellationNotice, setSendCancellationNotice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return allEnrollments
      .filter((e) => e.id !== currentEnrollmentId)
      .filter(
        (e) => e.candidateName.toLowerCase().includes(q) || e.candidateEmail.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [query, allEnrollments, currentEnrollmentId]);

  const target = allEnrollments.find((e) => e.id === targetId) ?? null;

  function reset() {
    setOpen(false);
    setQuery("");
    setTargetId(null);
    setSendCancellationNotice(false);
    setError(null);
  }

  const willSendCancellationNotice = sendCancellationNotice && !!payment.invoiceNumber && !payment.invoiceCancelled;

  async function handleConfirm() {
    if (!target) return;
    const noticeLine = willSendCancellationNotice
      ? ` An invoice-cancellation email will also go to the current candidate's address.`
      : "";
    if (
      !confirm(
        `Move this ${formatPaiseAsInr(payment.amount)} payment to ${target.candidateName} (${target.candidateEmail})? Both enrollments' totals will be recalculated.${noticeLine}`,
      )
    ) {
      return;
    }

    setSubmitting(true);
    setError(null);
    const res = await fetch(`/api/admin/payments/${payment.id}/reassign`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetEnrollmentId: target.id,
        sendCancellationNotice: willSendCancellationNotice,
      }),
    });

    if (!res.ok) {
      setError("Couldn't reassign this payment — try again.");
      setSubmitting(false);
      return;
    }

    const data = await res.json().catch(() => ({}));
    setSubmitting(false);
    reset();
    onReassigned();
    if (willSendCancellationNotice && !data.cancellationNoticeSent) {
      alert("Payment reassigned, but the cancellation notice email couldn't be sent — you may want to follow up manually.");
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="text-xs font-semibold text-amber-700 hover:underline">
        Reassign to a different enrollment
      </button>
    );
  }

  return (
    <div className="mt-2 w-full rounded-lg border-2 border-amber-300 bg-amber-50 p-3">
      <p className="text-xs font-semibold text-amber-800">
        Move this payment — won&apos;t send a new invoice to the correct candidate.
      </p>

      {!target ? (
        <>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search candidate name or email…"
            aria-label="Search for the correct enrollment"
            autoFocus
            className="mt-2 w-full rounded-lg border-2 border-line bg-white px-3 py-2 text-sm outline-none focus:border-sky-400"
          />
          {matches.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1">
              {matches.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => setTargetId(e.id)}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white"
                  >
                    <span className="font-semibold">{e.candidateName}</span>{" "}
                    <span className="opacity-60">— {e.candidateEmail}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
          <span>
            Moving to <strong>{target.candidateName}</strong> ({target.candidateEmail})
          </span>
          <button type="button" onClick={() => setTargetId(null)} className="text-xs text-sky-700 hover:underline">
            Change
          </button>
        </div>
      )}

      {target && payment.invoiceNumber && !payment.invoiceCancelled ? (
        <label className="mt-2 flex items-start gap-2 text-xs text-amber-800">
          <input
            type="checkbox"
            checked={sendCancellationNotice}
            onChange={(e) => setSendCancellationNotice(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Also email an invoice-cancellation notice to the current candidate
            (whoever this payment is on right now) — their invoice{" "}
            <strong>{payment.invoiceNumber}</strong> was issued to them by mistake.
          </span>
        </label>
      ) : null}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={!target || submitting}
          className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          {submitting ? "Moving…" : "Confirm reassign"}
        </button>
        <button type="button" onClick={reset} className="text-xs font-semibold opacity-70 hover:underline">
          Cancel
        </button>
      </div>
    </div>
  );
}

function AddPaymentForm({
  enrollment,
  onAdded,
}: {
  enrollment: EnrollmentRow;
  onAdded: () => void;
}) {
  const hasPaid = enrollment.payments.some((p) => p.status === "paid");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<"registration" | "balance" | "full" | "advance">(hasPaid ? "balance" : "registration");
  const [gateway, setGateway] = useState<"razorpay" | "easebuzz" | "manual">("razorpay");
  const [link, setLink] = useState<string | null>(null);
  const [markedPaid, setMarkedPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLink(null);
    setMarkedPaid(false);

    if (
      gateway === "manual" &&
      !confirm(
        "Record this as already paid? Only do this once the money has actually come in — this does not email anything automatically.",
      )
    ) {
      return;
    }

    setSubmitting(true);

    const res = await fetch(`/api/admin/enrollments/${enrollment.id}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Number(amount), type, gateway }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setError(
        data.error === "amount_exceeds_balance"
          ? "That amount is more than the remaining balance."
          : data.error === "registration_below_minimum"
            ? "Registration needs at least ₹3,000 paid in total. Record a smaller amount as an Advance instead."
          : data.error === "not_configured"
            ? `${gateway === "easebuzz" ? "Easebuzz" : "Razorpay"} isn't configured yet.`
            : gateway === "manual"
              ? "Couldn't record the payment — try again."
              : "Couldn't create the payment link — try again.",
      );
      setSubmitting(false);
      return;
    }

    if (gateway === "manual") {
      setMarkedPaid(true);
    } else {
      setLink(data.payment.paymentLinkUrl);
    }
    setAmount("");
    setSubmitting(false);
    onAdded();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 flex flex-wrap items-center gap-3 border-t border-line/60 pt-4"
    >
      <select
        aria-label="Payment type"
        value={type}
        onChange={(e) => setType(e.target.value as typeof type)}
        className="rounded-lg border-2 border-line px-3 py-2.5 text-sm outline-none focus:border-sky-400"
      >
        <option value="registration">Registration fee (min ₹3,000)</option>
        <option value="advance">Advance (below ₹3,000, doesn&apos;t register)</option>
        <option value="balance">Balance payment</option>
        <option value="full">Full payment</option>
      </select>
      <input
        type="number"
        min="1"
        aria-label="Amount (₹)"
        placeholder="Amount (₹)"
        required
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className="w-40 rounded-lg border-2 border-line px-3 py-2.5 text-sm outline-none focus:border-sky-400"
      />
      <select
        aria-label="Payment gateway"
        value={gateway}
        onChange={(e) => setGateway(e.target.value as typeof gateway)}
        className="rounded-lg border-2 border-line px-3 py-2.5 text-sm outline-none focus:border-sky-400"
      >
        <option value="razorpay">Razorpay</option>
        <option value="easebuzz">Easebuzz</option>
        <option value="manual">Already paid (UPI/bank) — mark as paid</option>
      </select>
      <button
        type="submit"
        disabled={submitting}
        className={`rounded-lg px-5 py-2.5 text-sm font-bold text-white transition-transform duration-150 hover:scale-105 disabled:opacity-60 ${
          gateway === "manual" ? "bg-green-700" : "bg-[#111827]"
        }`}
      >
        {gateway === "manual"
          ? submitting
            ? "Recording…"
            : "Mark as Paid"
          : submitting
            ? "Generating…"
            : "Generate payment link"}
      </button>
      {error && <p className="w-full text-sm text-red-600">{error}</p>}
      {link && (
        <p className="w-full text-sm break-all text-green-700">
          Link ready:{" "}
          <a href={link} target="_blank" rel="noreferrer" className="underline">
            {link}
          </a>
        </p>
      )}
      {markedPaid && (
        <p className="w-full text-sm text-green-700">
          {type === "advance"
            ? "Recorded as paid. Use the Generate/Send controls above to send the invoice. The candidate isn't registered until ₹3,000 is paid in total."
            : "Recorded as paid. Use the Generate/Send controls above to send the invoice and registration letter."}
        </p>
      )}
    </form>
  );
}
