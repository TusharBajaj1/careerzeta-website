"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";

import { isAdmitted } from "@/lib/admission";
import { GST_RATE_PERCENT } from "@/lib/company";
import { PROGRAMS } from "@/lib/content";
import { formatPaiseAsInr } from "@/lib/money";

function revenueExclGst(amountPaise: number): number {
  return Math.round(amountPaise / (1 + GST_RATE_PERCENT / 100));
}

export type RegistrationRow = {
  id: number;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string;
  programSlug: string;
  totalFee: number;
  amountPaid: number;
  /**
   * What was actually paid at the registration stage — stays fixed even once amountPaid grows
   * past it toward fully_paid. For a candidate who paid the full fee in one go (no distinct
   * registration-fee payment), this equals their full amountPaid instead.
   */
  registrationFeePaid: number;
  status: "registration_paid" | "fully_paid";
};

export default function RegistrationsClient({ initialRegistrations }: { initialRegistrations: RegistrationRow[] }) {
  const [registrations] = useState<RegistrationRow[]>(initialRegistrations);

  const { newOnes, admitted } = useMemo(() => {
    return {
      newOnes: registrations.filter((r) => !isAdmitted(r.amountPaid, r.totalFee)),
      admitted: registrations.filter((r) => isAdmitted(r.amountPaid, r.totalFee)),
    };
  }, [registrations]);

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold">Registrations</h1>
        <Link
          href="/api/admin/registrations/export"
          className="flex items-center gap-2 rounded-lg border-2 border-line bg-white px-5 py-3 text-sm font-bold transition hover:border-sky-400"
        >
          <Download className="h-4 w-4" aria-hidden />
          Export to Excel
        </Link>
      </div>
      <p className="mt-2 text-sm opacity-60">
        Everyone who has ever paid a registration fee — still mid-funnel (New) or admitted since
        paying at least 50% of their fee (Admitted).
      </p>

      <h2 className="mt-8 text-xs font-bold tracking-wide uppercase opacity-60">New ({newOnes.length})</h2>
      <RegistrationsTable
        rows={newOnes}
        emptyMessage="No one's at the registration-paid stage right now."
      />

      <h2 className="mt-12 text-xs font-bold tracking-wide uppercase opacity-60">Admitted ({admitted.length})</h2>
      <RegistrationsTable
        rows={admitted}
        emptyMessage="No one from the registration-fee path has been admitted yet."
      />
    </div>
  );
}

function RegistrationsTable({ rows, emptyMessage }: { rows: RegistrationRow[]; emptyMessage: string }) {
  return (
    <div className="mt-3 overflow-x-auto">
      {rows.length === 0 ? (
        <p className="text-sm opacity-60">{emptyMessage}</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b-2 border-line text-xs tracking-wide uppercase opacity-60">
              <th className="py-2 pr-4">Candidate</th>
              <th className="py-2 pr-4">Program</th>
              <th className="py-2 pr-4">Amount Collected</th>
              <th className="py-2 pr-4">Revenue (excl. GST)</th>
              <th className="py-2 pr-4">Remaining</th>
              <th className="py-2 pr-4"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <RegistrationRowItem key={r.id} registration={r} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function RegistrationRowItem({ registration }: { registration: RegistrationRow }) {
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const programName = PROGRAMS.find((p) => p.slug === registration.programSlug)?.name ?? registration.programSlug;
  const remaining = registration.totalFee - registration.amountPaid;

  async function handleSend() {
    if (!confirm(`Send the registration-confirmation letter to ${registration.candidateEmail}?`)) return;

    setSending(true);
    const res = await fetch(`/api/admin/enrollments/${registration.id}/send-registration-confirmation`, {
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
      alert(`Sent to ${registration.candidateEmail}.`);
    }
  }

  async function handleRefreshDrive() {
    setRefreshing(true);
    const res = await fetch(`/api/admin/enrollments/${registration.id}/refresh-registration-letter-drive`, {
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
    <tr className="border-b border-line/60">
      <td className="py-3 pr-4">
        <div className="font-semibold">{registration.candidateName}</div>
        <div className="text-xs opacity-60">{registration.candidateEmail}</div>
      </td>
      <td className="py-3 pr-4 opacity-70">{programName}</td>
      <td className="py-3 pr-4 font-semibold">{formatPaiseAsInr(registration.registrationFeePaid)}</td>
      <td className="py-3 pr-4 font-semibold">{formatPaiseAsInr(revenueExclGst(registration.registrationFeePaid))}</td>
      <td className="py-3 pr-4 font-semibold">{formatPaiseAsInr(Math.max(remaining, 0))}</td>
      <td className="py-3 pr-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleSend}
            disabled={sending}
            className="text-xs font-semibold text-sky-700 hover:underline disabled:opacity-50"
          >
            {sending ? "Sending…" : "Send"}
          </button>
          <a
            href={`/api/admin/enrollments/${registration.id}/download-registration-confirmation`}
            className="text-xs font-semibold text-sky-700 hover:underline"
          >
            Download
          </a>
          <button
            onClick={handleRefreshDrive}
            disabled={refreshing}
            className="text-xs font-semibold text-sky-700 hover:underline disabled:opacity-50"
          >
            {refreshing ? "Refreshing…" : "Refresh in Drive"}
          </button>
          {isAdmitted(registration.amountPaid, registration.totalFee) && (
            <Link href="/admin/admissions" className="text-xs font-semibold text-sky-700 hover:underline">
              View in Admissions →
            </Link>
          )}
        </div>
      </td>
    </tr>
  );
}
