"use client";

import { useMemo, useState } from "react";

import { computeCtcBreakdown, DEFAULT_ASSUMPTIONS, formatInr, type CtcAssumptions } from "@/lib/ctcCalculator";

const GLOSSARY: { term: string; explanation: string }[] = [
  {
    term: "CTC (Cost to Company)",
    explanation:
      "Everything it costs the company to employ you for a year — not just what lands in your bank account. It includes your actual salary plus things the company pays on your behalf (like its own PF contribution and gratuity) that you never see monthly.",
  },
  {
    term: "Gross Salary",
    explanation:
      "CTC minus the employer-only pieces (employer PF, gratuity). This is the salary actually paid out to you before any deductions — what your payslip's \"Gross Earnings\" line usually shows.",
  },
  {
    term: "In-Hand / Net Salary",
    explanation:
      "Gross Salary minus your own deductions — your PF contribution, professional tax, and income tax (TDS). This is what actually hits your bank account.",
  },
  {
    term: "Basic Salary",
    explanation:
      "The core, fixed part of your pay. Most other components (HRA, PF, gratuity) are calculated as a percentage of this, so a higher Basic usually means higher PF deductions too.",
  },
  {
    term: "HRA (House Rent Allowance)",
    explanation:
      "A fixed allowance meant to help with rent. Under the Old Tax Regime a part of it could be tax-exempt; under the New Regime (what this tool assumes) it's fully taxable like any other allowance.",
  },
  {
    term: "Employer PF Contribution",
    explanation:
      "The company's own 12% (of Basic) contribution to your Provident Fund — part of your CTC, but it goes straight into your PF account, never your salary account, so it's not part of Gross or In-Hand.",
  },
  {
    term: "Employee PF Contribution",
    explanation:
      "Your matching 12% contribution — this one is deducted from your Gross Salary, which is why it reduces your In-Hand pay even though it's still \"your\" money, just locked into your PF account.",
  },
  {
    term: "Gratuity",
    explanation:
      "A lump sum the company owes you only if you complete 5+ years there. It's included in your CTC as a yearly accrual, but you never see it in any monthly payslip — only on exit.",
  },
];

function NumberField({
  label,
  value,
  onChange,
  suffix,
  step = 1,
  min = 0,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  suffix?: string;
  step?: number;
  min?: number;
  max?: number;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-semibold">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="number"
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
          step={step}
          min={min}
          max={max}
          className="w-full rounded-lg border-2 border-line bg-white px-3 py-2 text-sm outline-none focus:border-sky-400"
        />
        {suffix && <span className="shrink-0 text-xs opacity-60">{suffix}</span>}
      </div>
    </label>
  );
}

function ToggleField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2.5 text-sm font-semibold">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-sky-400"
      />
      {label}
    </label>
  );
}

export default function CtcCalculator() {
  const [ctcLakhs, setCtcLakhs] = useState(12);
  const [assumptions, setAssumptions] = useState<CtcAssumptions>(DEFAULT_ASSUMPTIONS);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const breakdown = useMemo(
    () => computeCtcBreakdown(ctcLakhs * 100000, assumptions),
    [ctcLakhs, assumptions],
  );

  function updateAssumption<K extends keyof CtcAssumptions>(key: K, value: CtcAssumptions[K]) {
    setAssumptions((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="mt-10">
      <div className="rounded-2xl border-2 border-line bg-white p-6 sm:p-8">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold tracking-wide uppercase opacity-60">Annual CTC</span>
          <div className="flex items-center gap-3">
            <input
              type="number"
              value={Number.isFinite(ctcLakhs) ? ctcLakhs : ""}
              onChange={(e) => setCtcLakhs(e.target.value === "" ? 0 : Number(e.target.value))}
              min={0}
              step={0.5}
              className="w-40 rounded-lg border-2 border-line bg-white px-4 py-3 font-display text-2xl font-bold outline-none focus:border-sky-400"
            />
            <span className="text-lg font-semibold opacity-60">Lakhs / year (LPA)</span>
          </div>
        </label>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SummaryCard label="Cost to Company" sub="what it costs to employ you" annual={breakdown.annualCtc} />
          <SummaryCard label="Gross Salary" sub="paid out before deductions" annual={breakdown.annualGrossSalary} />
          <SummaryCard
            label="In-Hand Salary"
            sub="what reaches your bank account"
            annual={breakdown.annualInHand}
            highlight
          />
        </div>

        {breakdown.warning && (
          <p className="mt-6 rounded-lg border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            {breakdown.warning}
          </p>
        )}

        <div className="mt-8">
          <h3 className="text-xs font-bold tracking-wide uppercase opacity-60">How it adds up (annual)</h3>
          <div className="mt-3 flex flex-col divide-y divide-line/60 overflow-hidden rounded-xl border-2 border-line text-sm">
            <BreakdownRow label="Basic Salary" value={breakdown.annualBasic} />
            <BreakdownRow label="HRA" value={breakdown.annualHra} />
            <BreakdownRow label="Special Allowance" value={breakdown.annualSpecialAllowance} />
            {breakdown.annualBonus > 0 && <BreakdownRow label="Fixed Bonus / Variable Pay" value={breakdown.annualBonus} />}
            <BreakdownRow label="Gross Salary" value={breakdown.annualGrossSalary} bold />
            <BreakdownRow label="+ Employer PF Contribution" value={breakdown.annualEmployerPf} muted />
            <BreakdownRow label="+ Gratuity" value={breakdown.annualGratuity} muted />
            <BreakdownRow label="Cost to Company (CTC)" value={breakdown.annualCtc} bold />
          </div>

          <div className="mt-5 flex flex-col divide-y divide-line/60 overflow-hidden rounded-xl border-2 border-line text-sm">
            <BreakdownRow label="Gross Salary" value={breakdown.annualGrossSalary} bold />
            <BreakdownRow label="− Employee PF Contribution" value={breakdown.annualEmployeePf} muted negative />
            <BreakdownRow label="− Professional Tax" value={breakdown.annualProfessionalTax} muted negative />
            <BreakdownRow label="− Income Tax (TDS, incl. cess)" value={breakdown.annualIncomeTax} muted negative />
            <BreakdownRow label="In-Hand Salary (annual)" value={breakdown.annualInHand} bold />
            <BreakdownRow label="In-Hand Salary (monthly)" value={breakdown.monthlyInHand} bold />
          </div>
        </div>

        <div className="mt-6 border-t-2 border-line pt-5">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex items-center gap-2 text-sm font-bold text-sky-700 hover:underline"
          >
            <span
              aria-hidden
              className={`inline-block text-lg transition-transform duration-300 ${showAdvanced ? "rotate-45" : "rotate-0"}`}
            >
              +
            </span>
            Advanced assumptions
          </button>

          {showAdvanced && (
            <div className="mt-5 grid grid-cols-1 gap-5 rounded-xl border-2 border-line bg-slate-50 p-5 sm:grid-cols-2">
              <NumberField
                label="Basic Salary (% of CTC)"
                value={Math.round(assumptions.basicPercentOfCtc * 100)}
                onChange={(v) => updateAssumption("basicPercentOfCtc", v / 100)}
                suffix="%"
                max={100}
              />
              <NumberField
                label="HRA (% of Basic)"
                value={Math.round(assumptions.hraPercentOfBasic * 100)}
                onChange={(v) => updateAssumption("hraPercentOfBasic", v / 100)}
                suffix="%"
                max={100}
              />
              <NumberField
                label="Fixed Bonus / Variable Pay (% of CTC)"
                value={Math.round(assumptions.bonusPercentOfCtc * 100)}
                onChange={(v) => updateAssumption("bonusPercentOfCtc", v / 100)}
                suffix="%"
                max={100}
              />
              <NumberField
                label="Professional Tax"
                value={assumptions.professionalTaxAnnual}
                onChange={(v) => updateAssumption("professionalTaxAnnual", v)}
                suffix="₹/year"
                step={100}
              />
              <ToggleField
                label="Cap employer PF at ₹15,000/month wage ceiling"
                checked={assumptions.employerPfCapped}
                onChange={(v) => updateAssumption("employerPfCapped", v)}
              />
              <ToggleField
                label="Include gratuity in CTC"
                checked={assumptions.includeGratuity}
                onChange={(v) => updateAssumption("includeGratuity", v)}
              />
              <ToggleField
                label="I've opted out of employee PF"
                checked={assumptions.employeePfOptOut}
                onChange={(v) => updateAssumption("employeePfOptOut", v)}
              />
              <button
                type="button"
                onClick={() => setAssumptions(DEFAULT_ASSUMPTIONS)}
                className="text-left text-sm font-semibold text-sky-700 hover:underline"
              >
                Reset to defaults
              </button>
            </div>
          )}
        </div>

        <p className="mt-6 text-xs leading-relaxed opacity-60">
          Assumes the New Tax Regime (FY 2025-26 slabs — the default regime since most offer letters
          use it unless you opt out), and typical Basic/HRA/PF conventions, not any specific
          employer&apos;s actual policy. Your real payslip may differ — this is meant to build intuition,
          not replace your offer letter or a CA.
        </p>
      </div>

      <div className="mt-12">
        <h2 className="font-display text-2xl font-bold">What do these terms actually mean?</h2>
        <div className="mt-6 flex flex-col gap-6">
          {GLOSSARY.map((g) => (
            <div key={g.term}>
              <h3 className="font-display text-base font-bold text-sky-700">{g.term}</h3>
              <p className="mt-1 text-[15px] leading-relaxed opacity-80">{g.explanation}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  sub,
  annual,
  highlight,
}: {
  label: string;
  sub: string;
  annual: number;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border-2 p-5 ${highlight ? "border-sky-400 bg-sky-50" : "border-line bg-white"}`}
    >
      <div className="text-xs font-bold tracking-wide uppercase opacity-60">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold">{formatInr(annual / 12)}</div>
      <div className="text-xs opacity-60">per month</div>
      <div className="mt-2 text-sm font-semibold opacity-70">{formatInr(annual)} / year</div>
      <div className="text-xs opacity-50">{sub}</div>
    </div>
  );
}

function BreakdownRow({
  label,
  value,
  bold,
  muted,
  negative,
}: {
  label: string;
  value: number;
  bold?: boolean;
  muted?: boolean;
  negative?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between px-4 py-3 ${bold ? "bg-slate-50 font-bold" : muted ? "opacity-60" : ""}`}
    >
      <span>{label}</span>
      <span>
        {negative ? "− " : ""}
        {formatInr(value)}
      </span>
    </div>
  );
}
