"use client";

import { useMemo, useState, type ChangeEvent } from "react";

import {
  computeCtcBreakdown,
  DEFAULT_ASSUMPTIONS,
  DEFAULT_OLD_REGIME_INPUTS,
  formatInr,
  type CtcAssumptions,
  type OldRegimeInputs,
  type TaxRegime,
} from "@/lib/ctcCalculator";
import {
  compareOfferLetterFields,
  EMPTY_PARSED_FIELDS,
  extractTextFromPdf,
  parseOfferLetterText,
  type FieldComparison,
  type ParsedOfferLetterFields,
} from "@/lib/offerLetterParser";

const FIELD_LABELS: Record<keyof ParsedOfferLetterFields, string> = {
  ctc: "Cost to Company (CTC)",
  basic: "Basic Salary",
  hra: "HRA",
  specialAllowance: "Special Allowance",
  grossSalary: "Gross Salary",
  employerPf: "Employer PF Contribution",
  gratuity: "Gratuity",
  employeePf: "Employee PF Contribution",
  professionalTax: "Professional Tax",
  netPay: "Net / In-Hand Salary",
};

const STATUS_LABEL: Record<FieldComparison["status"], string> = {
  not_provided: "Not provided",
  matches: "✓ Looks standard",
  check: "⚠ Worth a quick check",
  recheck: "🔴 Recheck with HR",
};

const STATUS_STYLE: Record<FieldComparison["status"], string> = {
  not_provided: "text-slate-400",
  matches: "text-green-700",
  check: "text-amber-700",
  recheck: "text-red-600",
};

const GLOSSARY: { term: string; explanation: string }[] = [
  {
    term: "Fixed CTC",
    explanation:
      "The guaranteed part of what it costs the company to employ you — not just what lands in your bank account, but also things the company pays on your behalf (like its own PF contribution and gratuity) that you never see monthly. Everything here is worked out as a % of this figure.",
  },
  {
    term: "Variable Pay / Bonus",
    explanation:
      "Extra pay on top of Fixed CTC, tied to your performance rating — usually quoted as a % of Fixed CTC (e.g. \"20% variable\" means 20% of Fixed, added on top), sometimes as a flat amount instead. Not guaranteed the way Fixed CTC is.",
  },
  {
    term: "Total CTC (Cost to Company)",
    explanation:
      "Fixed CTC + Variable Pay, assuming the Variable is paid out in full — the headline number you'll usually see quoted in an offer. It's everything it costs the company to employ you, not just what lands in your bank account.",
  },
  {
    term: "Gross Salary",
    explanation:
      "Total CTC minus the employer-only pieces (employer PF, gratuity). This is the salary actually paid out to you before any deductions — what your payslip's \"Gross Earnings\" line usually shows.",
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

const OLD_REGIME_GLOSSARY: { term: string; explanation: string }[] = [
  {
    term: "HRA Exemption",
    explanation:
      "Only under the Old Regime: part of your HRA can be excluded from taxable income — the least of (a) the HRA you actually receive, (b) rent paid minus 10% of Basic, and (c) 50%/40% of Basic for a metro/non-metro city. Pay less rent than that formula implies, and your exemption (and tax saving) shrinks accordingly.",
  },
  {
    term: "80C / 80D Deductions",
    explanation:
      "Investments and payments the Old Regime lets you deduct before computing tax — Section 80C covers PF, ELSS, PPF, insurance and home loan principal up to ₹1,50,000/year; Section 80D covers health insurance premiums up to ₹25,000/year. Neither applies under the New Regime.",
  },
];

/**
 * `<input type="number">` has a well-documented mobile bug: the browser's
 * own numeric-keypad widget keeps an internal text buffer that doesn't
 * always resync with React's controlled value after each keystroke,
 * leaving stale/leading digits visible (e.g. typing "28" shows "028").
 * Using a plain text input with inputMode="decimal" gives the same numeric
 * keypad but removes the browser's own number-widget state entirely, so
 * React's value is always exactly what's displayed.
 */
function parseNumericInput(raw: string): number {
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (cleaned === "" || cleaned === ".") return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function NumberField({
  label,
  value,
  onChange,
  suffix,
  min,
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
          type="text"
          inputMode="decimal"
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => {
            let parsed = parseNumericInput(e.target.value);
            if (typeof max === "number") parsed = Math.min(parsed, max);
            if (typeof min === "number") parsed = Math.max(parsed, min);
            onChange(parsed);
          }}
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
  const [fixedCtcLakhs, setFixedCtcLakhs] = useState(12);
  const [assumptions, setAssumptions] = useState<CtcAssumptions>(DEFAULT_ASSUMPTIONS);
  const [regime, setRegime] = useState<TaxRegime>("new");
  const [oldRegimeInputs, setOldRegimeInputs] = useState<OldRegimeInputs>(DEFAULT_OLD_REGIME_INPUTS);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [uploadStatus, setUploadStatus] = useState<"idle" | "parsing" | "ready">("idle");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedFields, setParsedFields] = useState<ParsedOfferLetterFields>(EMPTY_PARSED_FIELDS);

  const breakdown = useMemo(
    () => computeCtcBreakdown(fixedCtcLakhs * 100000, assumptions, regime, oldRegimeInputs),
    [fixedCtcLakhs, assumptions, regime, oldRegimeInputs],
  );

  function updateAssumption<K extends keyof CtcAssumptions>(key: K, value: CtcAssumptions[K]) {
    setAssumptions((prev) => ({ ...prev, [key]: value }));
  }

  function updateOldRegimeInput<K extends keyof OldRegimeInputs>(key: K, value: OldRegimeInputs[K]) {
    setOldRegimeInputs((prev) => ({ ...prev, [key]: value }));
  }

  function updateParsedField<K extends keyof ParsedOfferLetterFields>(key: K, value: number) {
    setParsedFields((prev) => ({ ...prev, [key]: value > 0 ? value : null }));
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setUploadStatus("parsing");
    setUploadError(null);

    try {
      const text = await extractTextFromPdf(file);
      if (text.trim().length < 20) {
        setUploadError(
          "Couldn't find readable text in this PDF — it may be a scanned image rather than a real document. You can still enter your figures below by hand.",
        );
        setParsedFields(EMPTY_PARSED_FIELDS);
      } else {
        setParsedFields(parseOfferLetterText(text));
      }
    } catch (err) {
      console.error("Offer letter parsing failed:", err);
      setUploadError("Couldn't read this file — make sure it's a valid PDF, then try again.");
      setParsedFields(EMPTY_PARSED_FIELDS);
    } finally {
      setUploadStatus("ready");
    }
  }

  const comparisons = useMemo(
    () => (uploadStatus === "ready" ? compareOfferLetterFields(parsedFields, breakdown) : []),
    [uploadStatus, parsedFields, breakdown],
  );

  return (
    <div className="mt-10">
      <div className="rounded-2xl border-2 border-line bg-white p-6 sm:p-8">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold tracking-wide uppercase opacity-60">Annual Fixed CTC</span>
          <div className="flex items-center gap-3">
            <input
              type="text"
              inputMode="decimal"
              value={Number.isFinite(fixedCtcLakhs) ? fixedCtcLakhs : ""}
              onChange={(e) => setFixedCtcLakhs(parseNumericInput(e.target.value))}
              className="w-40 rounded-lg border-2 border-line bg-white px-4 py-3 font-display text-2xl font-bold outline-none focus:border-sky-400"
            />
            <span className="text-lg font-semibold opacity-60">Lakhs / year (LPA)</span>
          </div>
          <p className="text-xs opacity-60">
            The guaranteed part of your pay — everything else here (Basic, HRA, PF, gratuity) is
            worked out as a % of this, not of a total CTC that already includes Variable Pay.
          </p>
        </label>

        <div className="mt-6 max-w-sm">
          <span className="text-sm font-bold tracking-wide uppercase opacity-60">Variable Pay / Bonus</span>
          <div className="mt-2 inline-flex rounded-lg border-2 border-line p-1">
            <button
              type="button"
              onClick={() => updateAssumption("variablePayMode", "percent_of_fixed")}
              className={`rounded-md px-4 py-2 text-sm font-bold transition ${
                assumptions.variablePayMode === "percent_of_fixed"
                  ? "bg-sky-400 text-slate-900"
                  : "opacity-60 hover:opacity-100"
              }`}
            >
              % of Fixed
            </button>
            <button
              type="button"
              onClick={() => updateAssumption("variablePayMode", "absolute")}
              className={`rounded-md px-4 py-2 text-sm font-bold transition ${
                assumptions.variablePayMode === "absolute" ? "bg-sky-400 text-slate-900" : "opacity-60 hover:opacity-100"
              }`}
            >
              Absolute Amount
            </button>
          </div>

          <div className="mt-3">
            {assumptions.variablePayMode === "percent_of_fixed" ? (
              <NumberField
                label="Variable Pay (% of Fixed CTC)"
                value={Math.round(assumptions.variablePercentOfFixed * 100)}
                onChange={(v) => updateAssumption("variablePercentOfFixed", v / 100)}
                suffix="%"
              />
            ) : (
              <NumberField
                label="Variable Pay (₹/year)"
                value={assumptions.variableAbsoluteAnnual}
                onChange={(v) => updateAssumption("variableAbsoluteAnnual", v)}
                suffix="₹/year"
              />
            )}
          </div>

          <p className="mt-2 text-xs opacity-60">
            Performance-linked, not guaranteed — paid per your company&apos;s appraisal cycle (usually
            annual or half-yearly), not every month.
          </p>
          {breakdown.annualBonus > 0 && (
            <p className="mt-2 text-sm font-semibold">
              Fixed: {formatInr(breakdown.annualFixedCtc)} + Variable: {formatInr(breakdown.annualBonus)} = Total
              CTC: {formatInr(breakdown.annualCtc)} / year
            </p>
          )}
        </div>

        <div className="mt-6">
          <span className="text-sm font-bold tracking-wide uppercase opacity-60">Tax Regime</span>
          <div className="mt-2 inline-flex rounded-lg border-2 border-line p-1">
            <button
              type="button"
              onClick={() => setRegime("new")}
              className={`rounded-md px-4 py-2 text-sm font-bold transition ${
                regime === "new" ? "bg-sky-400 text-slate-900" : "opacity-60 hover:opacity-100"
              }`}
            >
              New Regime
            </button>
            <button
              type="button"
              onClick={() => setRegime("old")}
              className={`rounded-md px-4 py-2 text-sm font-bold transition ${
                regime === "old" ? "bg-sky-400 text-slate-900" : "opacity-60 hover:opacity-100"
              }`}
            >
              Old Regime
            </button>
          </div>

          {regime === "old" && (
            <div className="mt-4 grid grid-cols-1 gap-5 rounded-xl border-2 border-line bg-slate-50 p-5 sm:grid-cols-2">
              <NumberField
                label="Monthly Rent Paid"
                value={oldRegimeInputs.monthlyRentPaid}
                onChange={(v) => updateOldRegimeInput("monthlyRentPaid", v)}
                suffix="₹/month"
                step={500}
              />
              <NumberField
                label="Section 80C Investments"
                value={oldRegimeInputs.section80C}
                onChange={(v) => updateOldRegimeInput("section80C", v)}
                suffix="₹/year, max 1,50,000"
                step={5000}
                max={150000}
              />
              <NumberField
                label="Section 80D Health Insurance"
                value={oldRegimeInputs.section80D}
                onChange={(v) => updateOldRegimeInput("section80D", v)}
                suffix="₹/year, max 25,000"
                step={1000}
                max={25000}
              />
              <ToggleField
                label="I live in a metro city (Delhi, Mumbai, Chennai or Kolkata)"
                checked={oldRegimeInputs.isMetroCity}
                onChange={(v) => updateOldRegimeInput("isMetroCity", v)}
              />
            </div>
          )}
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SummaryCard
            label="Total CTC"
            sub="what it costs to employ you, incl. Variable Pay"
            annual={breakdown.annualCtc}
          />
          <SummaryCard label="Gross Salary" sub="paid out before deductions" annual={breakdown.annualGrossSalary} />
          <SummaryCard
            label="In-Hand Salary"
            sub="what reaches your bank account"
            annual={breakdown.annualInHand}
            highlight
          />
        </div>

        {breakdown.annualBonus > 0 && (
          <p className="mt-4 text-xs opacity-60">
            Includes {formatInr(breakdown.annualBonus)}/year of Variable Pay — see the Fixed vs.
            Variable split further down for what&apos;s actually guaranteed each month.
          </p>
        )}

        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed opacity-70">
          <span className="font-bold">Note:</span> these are estimates built from common salary
          structures, not your employer&apos;s actual policy — your real in-hand figure may vary
          slightly because of rounding, your company&apos;s specific rules, or tax-law changes. Always
          confirm against your actual payslip or offer letter.
        </p>

        {breakdown.warning && (
          <p className="mt-6 rounded-lg border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            {breakdown.warning}
          </p>
        )}

        <div className="mt-8">
          <h3 className="text-xs font-bold tracking-wide uppercase opacity-60">How it adds up (annual)</h3>
          <div className="mt-3 flex flex-col divide-y divide-line/60 overflow-hidden rounded-xl border-2 border-line text-sm">
            <BreakdownRow
              label="Basic Salary"
              caption="The fixed core of your pay — most other amounts are worked out as a % of this."
              value={breakdown.annualBasic}
            />
            <BreakdownRow
              label="HRA"
              caption="A rent allowance — fully taxable under the New Regime."
              value={breakdown.annualHra}
            />
            <BreakdownRow
              label="Special Allowance"
              caption="Whatever's left over — flexible, and fully taxable."
              value={breakdown.annualSpecialAllowance}
            />
            <BreakdownRow
              label="Fixed Gross Salary"
              caption="Basic + HRA + Special Allowance — paid out before deductions, no Variable Pay yet."
              value={breakdown.annualFixedGrossSalary}
              bold
            />
            <BreakdownRow
              label="+ Employer PF Contribution"
              caption="The company's retirement contribution — goes to your PF account, not your bank account."
              value={breakdown.annualEmployerPf}
              muted
            />
            <BreakdownRow
              label="+ Gratuity"
              caption="Owed only after 5+ years' service — paid out on exit, never monthly."
              value={breakdown.annualGratuity}
              muted
            />
            <BreakdownRow
              label="Fixed CTC"
              caption="What you typed in above — the guaranteed cost of employing you."
              value={breakdown.annualFixedCtc}
              bold
            />
            {breakdown.annualBonus > 0 && (
              <BreakdownRow
                label="+ Variable Pay (Bonus)"
                caption="Linked to your performance rating — not guaranteed, sits on top of Fixed CTC."
                value={breakdown.annualBonus}
                muted
              />
            )}
            <BreakdownRow
              label="Total CTC"
              caption="The full cost of employing you, including Variable Pay at 100% — not what you take home."
              value={breakdown.annualCtc}
              bold
            />
          </div>

          <h3 className="mt-6 text-xs font-bold tracking-wide uppercase opacity-60">
            How your income tax is computed ({regime === "old" ? "Old Regime" : "New Regime"})
          </h3>
          <div className="mt-3 flex flex-col divide-y divide-line/60 overflow-hidden rounded-xl border-2 border-line text-sm">
            <BreakdownRow
              label="Gross Salary"
              caption="Fixed Gross Salary + Variable Pay — tax is computed on the combined total, not Fixed alone."
              value={breakdown.annualGrossSalary}
              bold
            />
            <BreakdownRow
              label="− Standard Deduction"
              caption="A flat amount excluded from tax automatically — no proof or receipts needed."
              value={breakdown.standardDeduction}
              muted
              negative
            />
            {regime === "old" && (
              <>
                <BreakdownRow
                  label="− HRA Exemption"
                  caption="The part of your HRA excluded from tax, based on rent you actually pay."
                  value={breakdown.hraExemption}
                  muted
                  negative
                />
                <BreakdownRow
                  label="− 80C + 80D Deductions"
                  caption="Investments and insurance premiums that reduce what you're taxed on."
                  value={breakdown.otherDeductions}
                  muted
                  negative
                />
              </>
            )}
            <BreakdownRow
              label="Taxable Income"
              caption="What your income tax is actually calculated on."
              value={breakdown.annualTaxableIncome}
              bold
            />
            <BreakdownRow
              label="Income Tax Payable (incl. cess)"
              caption="What you owe the government for the year — deducted monthly as TDS."
              value={breakdown.annualIncomeTax}
              bold
            />
          </div>

          <div className="mt-5 flex flex-col divide-y divide-line/60 overflow-hidden rounded-xl border-2 border-line text-sm">
            <BreakdownRow label="Gross Salary" value={breakdown.annualGrossSalary} bold />
            <BreakdownRow
              label="− Employee PF Contribution"
              caption="Your own retirement contribution — deducted from your pay, even though it's still your money."
              value={breakdown.annualEmployeePf}
              muted
              negative
            />
            <BreakdownRow
              label="− Professional Tax"
              caption="A small state-levied tax — several states charge none at all."
              value={breakdown.annualProfessionalTax}
              muted
              negative
            />
            <BreakdownRow label="− Income Tax (TDS, incl. cess)" value={breakdown.annualIncomeTax} muted negative />
            <BreakdownRow
              label="In-Hand Salary (annual)"
              caption="What actually lands in your bank account over the year."
              value={breakdown.annualInHand}
              highlight
            />
            <BreakdownRow
              label="In-Hand Salary (monthly)"
              caption="What actually lands in your bank account each month."
              value={breakdown.monthlyInHand}
              highlight
            />
          </div>

          {breakdown.annualBonus > 0 && (
            <>
              <h3 className="mt-6 text-xs font-bold tracking-wide uppercase opacity-60">
                Fixed vs. Variable — what&apos;s actually guaranteed
              </h3>
              <div className="mt-3 flex flex-col divide-y divide-line/60 overflow-hidden rounded-xl border-2 border-line text-sm">
                <BreakdownRow
                  label="Fixed In-Hand (monthly, guaranteed)"
                  caption="Lands in your account every month, regardless of performance."
                  value={breakdown.monthlyFixedInHand}
                  highlight
                />
                <BreakdownRow
                  label="Variable Pay, net of tax (annual, if 100% achieved)"
                  caption="What you'd get if your bonus is paid in full — not guaranteed."
                  value={breakdown.annualVariableInHandAt100Pct}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed opacity-60">
                Variable Pay depends on your performance rating and the company&apos;s own payout
                policy — it&apos;s common to receive less than 100% of it, or none in a bad year. Treat
                the Fixed In-Hand figure above as what you can actually rely on every month.
              </p>
            </>
          )}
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
                label="Basic Salary (% of Fixed CTC)"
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
          {regime === "old"
            ? "Assumes the Old Tax Regime, with the HRA/80C/80D details you entered above — the HRA exemption in particular depends heavily on actual rent paid, so adjust it to match your situation."
            : "Assumes the New Tax Regime (FY 2025-26 slabs — the default regime since most offer letters use it unless you opt out)."}{" "}
          This is meant to build intuition about how CTC splits, not replace your offer letter or a CA.
        </p>
      </div>

      <div className="mt-8 rounded-2xl border-2 border-line bg-white p-6 sm:p-8">
        <h2 className="font-display text-2xl font-bold">Validate your actual offer letter</h2>
        <p className="mt-2 text-sm opacity-70">
          Upload your offer letter or CTC breakup (PDF) and compare its actual figures against the
          estimate above — anything well outside the typical range gets flagged so you know exactly
          what to ask HR about.
        </p>
        <p className="mt-2 text-xs font-semibold text-sky-700">
          Everything happens right here in your browser — the file is read locally and is never
          uploaded to CareerZeta or anyone else.
        </p>

        <label className="mt-5 flex w-fit cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-line bg-slate-50 px-5 py-4 text-sm font-semibold hover:border-sky-400">
          <input type="file" accept="application/pdf" onChange={handleFileSelected} className="hidden" />
          {uploadStatus === "parsing" ? "Reading your PDF…" : fileName ? `📄 ${fileName}` : "Choose a PDF to upload"}
        </label>

        {uploadError && (
          <p className="mt-4 rounded-lg border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            {uploadError}
          </p>
        )}

        {uploadStatus === "ready" && (
          <>
            <h3 className="mt-6 text-xs font-bold tracking-wide uppercase opacity-60">
              Review the figures found (edit anything that&apos;s missing or wrong)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-5 rounded-xl border-2 border-line bg-slate-50 p-5 sm:grid-cols-2">
              {(Object.keys(FIELD_LABELS) as (keyof ParsedOfferLetterFields)[]).map((key) => (
                <NumberField
                  key={key}
                  label={FIELD_LABELS[key]}
                  value={parsedFields[key] ?? 0}
                  onChange={(v) => updateParsedField(key, v)}
                  suffix="₹/year"
                  step={1000}
                />
              ))}
            </div>

            <h3 className="mt-6 text-xs font-bold tracking-wide uppercase opacity-60">
              How it compares to the estimate above
            </h3>
            <div className="mt-3 flex flex-col divide-y divide-line/60 overflow-hidden rounded-xl border-2 border-line text-sm">
              {comparisons.map((c) => (
                <div key={c.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <span className="font-semibold">{c.label}</span>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="opacity-60">
                      Yours: {c.documentValue !== null ? formatInr(c.documentValue) : "—"}
                    </span>
                    <span className="opacity-60">Estimate: {formatInr(c.estimateValue)}</span>
                    <span className={`font-bold ${STATUS_STYLE[c.status]}`}>{STATUS_LABEL[c.status]}</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs leading-relaxed opacity-60">
              &quot;Recheck with HR&quot; just means that figure is far from what&apos;s typical for your
              CTC — not necessarily wrong. Every employer structures pay differently, so use this as a
              prompt to ask, not a verdict.
            </p>
          </>
        )}
      </div>

      <div className="mt-12">
        <h2 className="font-display text-2xl font-bold">What do these terms actually mean?</h2>
        <div className="mt-6 flex flex-col gap-6">
          {[...GLOSSARY, ...(regime === "old" ? OLD_REGIME_GLOSSARY : [])].map((g) => (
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
      className={`relative rounded-xl border-2 p-5 ${
        highlight ? "border-sky-400 bg-sky-50 shadow-[0_8px_24px_-8px_rgba(56,189,248,0.5)]" : "border-line bg-white"
      }`}
    >
      {highlight && (
        <span className="absolute -top-3 left-5 rounded-full bg-sky-400 px-3 py-1 text-[10px] font-bold tracking-wide text-slate-900 uppercase">
          What you actually get
        </span>
      )}
      <div className="text-xs font-bold tracking-wide uppercase opacity-60">{label}</div>
      <div className={`mt-1 font-display font-bold ${highlight ? "text-3xl text-sky-900" : "text-2xl"}`}>
        {formatInr(annual / 12)}
      </div>
      <div className="text-xs opacity-60">per month</div>
      <div className="mt-2 text-sm font-semibold opacity-70">{formatInr(annual)} / year</div>
      <div className="text-xs opacity-50">{sub}</div>
    </div>
  );
}

function BreakdownRow({
  label,
  caption,
  value,
  bold,
  muted,
  negative,
  highlight,
}: {
  label: string;
  /** A short, plain-language note shown under the label — what this line actually means, not just its name. */
  caption?: string;
  value: number;
  bold?: boolean;
  muted?: boolean;
  negative?: boolean;
  /** The one number on the page that matters most — a stronger visual treatment than bold, reserved for actual take-home figures. */
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 px-4 py-3 ${
        highlight
          ? "bg-sky-50 font-bold text-sky-900"
          : bold
            ? "bg-slate-50 font-bold"
            : muted
              ? "opacity-60"
              : ""
      }`}
    >
      <span>
        {label}
        {caption && <span className="mt-0.5 block text-xs font-normal opacity-60">{caption}</span>}
      </span>
      <span className="shrink-0">
        {negative ? "− " : ""}
        {formatInr(value)}
      </span>
    </div>
  );
}
