/**
 * Breaks an annual CTC down into Gross Salary and In-Hand (take-home) pay
 * — the exact confusion this tool exists to clear up. No company publishes
 * its CTC structure the same way, so this works off commonly-used industry
 * defaults (shown and editable as "Advanced assumptions" in the UI) rather
 * than claiming to match any specific employer's payslip exactly.
 *
 * Supports both tax regimes. New Regime (the default since FY 2023-24,
 * and what most offer letters assume unless you opt out) uses FY 2025-26
 * slabs and needs no extra input. Old Regime still has real adopters —
 * mainly whoever's HRA exemption + 80C/80D investments beat the New
 * Regime's flat slabs — so it takes three extra inputs (rent paid, metro
 * city, investments) to compute the one deduction (HRA exemption) that
 * can't be guessed from the CTC alone.
 */

export type TaxRegime = "new" | "old";

export type CtcAssumptions = {
  /** Basic salary as a fraction of CTC (excluding any bonus/variable component). Industry-common range: 35–50%. */
  basicPercentOfCtc: number;
  /** HRA as a fraction of Basic. Common range: 40% (non-metro) to 50% (metro). */
  hraPercentOfBasic: number;
  /** Variable Pay / performance bonus as a fraction of CTC — not guaranteed like the rest of CTC, since it's contingent on performance rating and company policy. 0 if the whole CTC is fixed. */
  bonusPercentOfCtc: number;
  /** Whether employer PF is computed on Basic capped at the statutory ₹15,000/month wage ceiling, rather than actual Basic. */
  employerPfCapped: boolean;
  /** Whether gratuity accrual is included as a CTC component (standard for most offer letters). */
  includeGratuity: boolean;
  /** Professional tax, ₹/year — varies by state; several states (e.g. Uttar Pradesh, Delhi, Haryana) charge none. */
  professionalTaxAnnual: number;
  /** True if the employee has opted out of EPF (rare, only available above a salary threshold for new joiners). */
  employeePfOptOut: boolean;
};

export const DEFAULT_ASSUMPTIONS: CtcAssumptions = {
  basicPercentOfCtc: 0.4,
  hraPercentOfBasic: 0.5,
  bonusPercentOfCtc: 0,
  employerPfCapped: false,
  includeGratuity: true,
  professionalTaxAnnual: 2400,
  employeePfOptOut: false,
};

/** Only meaningful when regime === "old" — the New Regime doesn't use any of these. */
export type OldRegimeInputs = {
  monthlyRentPaid: number;
  /** Metro (Delhi/Mumbai/Chennai/Kolkata) gets a 50%-of-Basic HRA exemption ceiling; everywhere else, 40%. */
  isMetroCity: boolean;
  /** Section 80C investments/contributions (PF, ELSS, PPF, insurance, home loan principal, etc.), capped at ₹1,50,000. */
  section80C: number;
  /** Section 80D health insurance premium, capped at ₹25,000. */
  section80D: number;
};

export const DEFAULT_OLD_REGIME_INPUTS: OldRegimeInputs = {
  monthlyRentPaid: 15000,
  isMetroCity: true,
  section80C: 150000,
  section80D: 0,
};

export type CtcBreakdown = {
  annualCtc: number;
  annualBonus: number;
  annualBasic: number;
  annualHra: number;
  annualSpecialAllowance: number;
  annualEmployerPf: number;
  annualGratuity: number;
  annualGrossSalary: number;
  annualEmployeePf: number;
  annualProfessionalTax: number;
  /** Annual standard deduction applied (₹75,000 New Regime, ₹50,000 Old Regime). */
  standardDeduction: number;
  /** Old Regime only — 0 under New Regime, where HRA is fully taxable. */
  hraExemption: number;
  /** Old Regime only — 80C + 80D, each already capped. 0 under New Regime, where neither applies. */
  otherDeductions: number;
  annualTaxableIncome: number;
  annualIncomeTax: number;
  annualInHand: number;
  monthlyCtc: number;
  monthlyGross: number;
  monthlyInHand: number;
  /**
   * The guaranteed, non-performance-linked slice of all the figures above —
   * what you'd get even at 0% variable payout. Tax is split between Fixed
   * and Variable by marginal attribution (tax on Fixed alone vs. the extra
   * tax caused by adding Variable on top), not by an arbitrary ratio, so
   * annualFixedInHand + annualVariableInHandAt100Pct always equals
   * annualInHand exactly.
   */
  annualFixedInHand: number;
  monthlyFixedInHand: number;
  /** Variable pay, net of the marginal tax it causes, assuming it's paid out in full (100% performance achievement) — actual payout is performance-linked and may be less, or paid on a different cycle than monthly. */
  annualVariableInHandAt100Pct: number;
  /** Set when the Basic/HRA assumptions leave no room for a special allowance — the percentages need lowering. */
  warning: string | null;
};

const PF_WAGE_CEILING_ANNUAL = 15000 * 12;
const PF_RATE = 0.12;
/** 15 days' wage per year of service ÷ 26 working days/month, expressed as a fraction of annual Basic — the standard CTC-inclusion approximation. */
const GRATUITY_RATE = 15 / 26 / 12;

const SECTION_80C_CAP = 150000;
const SECTION_80D_CAP = 25000;

type Slab = { upTo: number; rate: number };

const NEW_REGIME_STANDARD_DEDUCTION = 75000;
/** Section 87A rebate: taxable income at or below this is fully rebated to nil tax (New Regime, FY 2025-26). */
const NEW_REGIME_REBATE_THRESHOLD = 1200000;
const NEW_REGIME_SLABS: Slab[] = [
  { upTo: 400000, rate: 0 },
  { upTo: 800000, rate: 0.05 },
  { upTo: 1200000, rate: 0.1 },
  { upTo: 1600000, rate: 0.15 },
  { upTo: 2000000, rate: 0.2 },
  { upTo: 2400000, rate: 0.25 },
  { upTo: Infinity, rate: 0.3 },
];

const OLD_REGIME_STANDARD_DEDUCTION = 50000;
/** Section 87A rebate: taxable income at or below this is fully rebated to nil tax (Old Regime). */
const OLD_REGIME_REBATE_THRESHOLD = 500000;
const OLD_REGIME_SLABS: Slab[] = [
  { upTo: 250000, rate: 0 },
  { upTo: 500000, rate: 0.05 },
  { upTo: 1000000, rate: 0.2 },
  { upTo: Infinity, rate: 0.3 },
];

function slabTax(taxableIncome: number, slabs: Slab[]): number {
  let tax = 0;
  let lastLimit = 0;
  for (const slab of slabs) {
    if (taxableIncome <= lastLimit) break;
    tax += (Math.min(taxableIncome, slab.upTo) - lastLimit) * slab.rate;
    lastLimit = slab.upTo;
  }
  return tax;
}

/** New Regime caps surcharge at 25% (no 37% slab). Old Regime keeps the full 37% slab above ₹5Cr. */
function surchargeRate(taxableIncome: number, regime: TaxRegime): number {
  if (regime === "old" && taxableIncome > 50000000) return 0.37;
  if (taxableIncome > 20000000) return 0.25;
  if (taxableIncome > 10000000) return 0.15;
  if (taxableIncome > 5000000) return 0.1;
  return 0;
}

/** Slab tax, Section 87A rebate + marginal relief, surcharge, then 4% cess — in that order. */
function computeIncomeTax(taxableIncome: number, regime: TaxRegime): number {
  if (taxableIncome <= 0) return 0;

  const slabs = regime === "old" ? OLD_REGIME_SLABS : NEW_REGIME_SLABS;
  const rebateThreshold = regime === "old" ? OLD_REGIME_REBATE_THRESHOLD : NEW_REGIME_REBATE_THRESHOLD;

  const baseTax = slabTax(taxableIncome, slabs);
  const taxAfterRebate =
    taxableIncome <= rebateThreshold ? 0 : Math.min(baseTax, taxableIncome - rebateThreshold);

  const surcharge = taxAfterRebate * surchargeRate(taxableIncome, regime);
  const cess = (taxAfterRebate + surcharge) * 0.04;
  return taxAfterRebate + surcharge + cess;
}

/** Least of: HRA actually received, rent paid minus 10% of Basic, and 50%/40% of Basic (metro/non-metro) — the standard Old Regime formula. */
function computeHraExemption(
  annualHraReceived: number,
  annualBasic: number,
  monthlyRentPaid: number,
  isMetroCity: boolean,
): number {
  const annualRentPaid = Math.max(monthlyRentPaid, 0) * 12;
  const rentMinusTenPercentBasic = Math.max(annualRentPaid - 0.1 * annualBasic, 0);
  const cityLimit = annualBasic * (isMetroCity ? 0.5 : 0.4);
  return Math.max(Math.min(annualHraReceived, rentMinusTenPercentBasic, cityLimit), 0);
}

function emptyBreakdown(): CtcBreakdown {
  return {
    annualCtc: 0,
    annualBonus: 0,
    annualBasic: 0,
    annualHra: 0,
    annualSpecialAllowance: 0,
    annualEmployerPf: 0,
    annualGratuity: 0,
    annualGrossSalary: 0,
    annualEmployeePf: 0,
    annualProfessionalTax: 0,
    standardDeduction: 0,
    hraExemption: 0,
    otherDeductions: 0,
    annualTaxableIncome: 0,
    annualIncomeTax: 0,
    annualInHand: 0,
    monthlyCtc: 0,
    monthlyGross: 0,
    monthlyInHand: 0,
    annualFixedInHand: 0,
    monthlyFixedInHand: 0,
    annualVariableInHandAt100Pct: 0,
    warning: null,
  };
}

export function computeCtcBreakdown(
  annualCtc: number,
  assumptions: CtcAssumptions = DEFAULT_ASSUMPTIONS,
  regime: TaxRegime = "new",
  oldRegimeInputs: OldRegimeInputs = DEFAULT_OLD_REGIME_INPUTS,
): CtcBreakdown {
  if (!Number.isFinite(annualCtc) || annualCtc <= 0) {
    return emptyBreakdown();
  }

  const annualBonus = annualCtc * assumptions.bonusPercentOfCtc;
  const ctcExcludingBonus = annualCtc - annualBonus;

  const annualBasic = ctcExcludingBonus * assumptions.basicPercentOfCtc;
  const annualHra = annualBasic * assumptions.hraPercentOfBasic;

  const pfWageBaseAnnual = assumptions.employerPfCapped
    ? Math.min(annualBasic, PF_WAGE_CEILING_ANNUAL)
    : annualBasic;
  const annualEmployerPf = pfWageBaseAnnual * PF_RATE;
  const annualGratuity = assumptions.includeGratuity ? annualBasic * GRATUITY_RATE : 0;

  const remainingForAllowances = ctcExcludingBonus - annualEmployerPf - annualGratuity;
  let annualSpecialAllowance = remainingForAllowances - annualBasic - annualHra;

  let warning: string | null = null;
  if (annualSpecialAllowance < 0) {
    warning =
      "These Basic/HRA percentages use up more than the CTC leaves after employer PF and gratuity — try lowering one of them.";
    annualSpecialAllowance = 0;
  }

  const annualGrossSalary = annualBasic + annualHra + annualSpecialAllowance + annualBonus;
  const annualEmployeePf = assumptions.employeePfOptOut ? 0 : pfWageBaseAnnual * PF_RATE;
  const annualProfessionalTax = assumptions.professionalTaxAnnual;

  let standardDeduction: number;
  let hraExemption = 0;
  let otherDeductions = 0;

  if (regime === "old") {
    standardDeduction = OLD_REGIME_STANDARD_DEDUCTION;
    hraExemption = computeHraExemption(
      annualHra,
      annualBasic,
      oldRegimeInputs.monthlyRentPaid,
      oldRegimeInputs.isMetroCity,
    );
    const section80C = Math.min(Math.max(oldRegimeInputs.section80C, 0), SECTION_80C_CAP);
    const section80D = Math.min(Math.max(oldRegimeInputs.section80D, 0), SECTION_80D_CAP);
    otherDeductions = section80C + section80D;
  } else {
    standardDeduction = NEW_REGIME_STANDARD_DEDUCTION;
  }

  const annualTaxableIncome = Math.max(
    annualGrossSalary - standardDeduction - hraExemption - otherDeductions,
    0,
  );
  const annualIncomeTax = computeIncomeTax(annualTaxableIncome, regime);

  const annualInHand = annualGrossSalary - annualEmployeePf - annualProfessionalTax - annualIncomeTax;

  // Fixed/Variable split: tax on Fixed alone, vs. the marginal tax Variable
  // adds on top — not a flat ratio, so the two halves always add back up
  // to the combined totals above exactly.
  const fixedGrossSalary = annualBasic + annualHra + annualSpecialAllowance;
  const fixedTaxableIncome = Math.max(
    fixedGrossSalary - standardDeduction - hraExemption - otherDeductions,
    0,
  );
  const fixedIncomeTax = computeIncomeTax(fixedTaxableIncome, regime);
  const annualFixedInHand = fixedGrossSalary - annualEmployeePf - annualProfessionalTax - fixedIncomeTax;
  const annualVariableInHandAt100Pct = annualInHand - annualFixedInHand;

  return {
    annualCtc,
    annualBonus,
    annualBasic,
    annualHra,
    annualSpecialAllowance,
    annualEmployerPf,
    annualGratuity,
    annualGrossSalary,
    annualEmployeePf,
    annualProfessionalTax,
    standardDeduction,
    hraExemption,
    otherDeductions,
    annualTaxableIncome,
    annualIncomeTax,
    annualInHand,
    monthlyCtc: annualCtc / 12,
    monthlyGross: annualGrossSalary / 12,
    monthlyInHand: annualInHand / 12,
    annualFixedInHand,
    monthlyFixedInHand: annualFixedInHand / 12,
    annualVariableInHandAt100Pct,
    warning,
  };
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}
