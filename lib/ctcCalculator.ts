/**
 * Breaks an annual CTC down into Gross Salary and In-Hand (take-home) pay
 * — the exact confusion this tool exists to clear up. No company publishes
 * its CTC structure the same way, so this works off commonly-used industry
 * defaults (shown and editable as "Advanced assumptions" in the UI) rather
 * than claiming to match any specific employer's payslip exactly.
 *
 * Tax is computed under the New Tax Regime only (the default regime since
 * FY 2023-24, and what most offer letters assume unless you opt out),
 * using FY 2025-26 slabs. The Old Regime isn't modeled — it depends on
 * rent actually paid, 80C investments, etc., which this tool doesn't
 * collect — so an Old Regime take-home would need different inputs
 * entirely rather than just a toggle here.
 */

export type CtcAssumptions = {
  /** Basic salary as a fraction of CTC (excluding any bonus/variable component). Industry-common range: 35–50%. */
  basicPercentOfCtc: number;
  /** HRA as a fraction of Basic. Common range: 40% (non-metro) to 50% (metro). */
  hraPercentOfBasic: number;
  /** Fixed/guaranteed bonus baked into the CTC figure, as a fraction of CTC. 0 if the whole CTC is fixed pay. */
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
  annualIncomeTax: number;
  annualInHand: number;
  monthlyCtc: number;
  monthlyGross: number;
  monthlyInHand: number;
  /** Set when the Basic/HRA assumptions leave no room for a special allowance — the percentages need lowering. */
  warning: string | null;
};

const PF_WAGE_CEILING_ANNUAL = 15000 * 12;
const PF_RATE = 0.12;
/** 15 days' wage per year of service ÷ 26 working days/month, expressed as a fraction of annual Basic — the standard CTC-inclusion approximation. */
const GRATUITY_RATE = 15 / 26 / 12;

const STANDARD_DEDUCTION = 75000;
/** Section 87A rebate: taxable income at or below this is fully rebated to nil tax (New Regime, FY 2025-26). */
const REBATE_THRESHOLD = 1200000;

const NEW_REGIME_SLABS: { upTo: number; rate: number }[] = [
  { upTo: 400000, rate: 0 },
  { upTo: 800000, rate: 0.05 },
  { upTo: 1200000, rate: 0.1 },
  { upTo: 1600000, rate: 0.15 },
  { upTo: 2000000, rate: 0.2 },
  { upTo: 2400000, rate: 0.25 },
  { upTo: Infinity, rate: 0.3 },
];

function slabTax(taxableIncome: number): number {
  let tax = 0;
  let lastLimit = 0;
  for (const slab of NEW_REGIME_SLABS) {
    if (taxableIncome <= lastLimit) break;
    tax += (Math.min(taxableIncome, slab.upTo) - lastLimit) * slab.rate;
    lastLimit = slab.upTo;
  }
  return tax;
}

function surchargeRate(taxableIncome: number): number {
  if (taxableIncome > 20000000) return 0.25;
  if (taxableIncome > 10000000) return 0.15;
  if (taxableIncome > 5000000) return 0.1;
  return 0;
}

/** Slab tax, Section 87A rebate + marginal relief, surcharge, then 4% cess — in that order. */
function computeIncomeTax(taxableIncome: number): number {
  if (taxableIncome <= 0) return 0;

  const baseTax = slabTax(taxableIncome);
  const taxAfterRebate =
    taxableIncome <= REBATE_THRESHOLD ? 0 : Math.min(baseTax, taxableIncome - REBATE_THRESHOLD);

  const surcharge = taxAfterRebate * surchargeRate(taxableIncome);
  const cess = (taxAfterRebate + surcharge) * 0.04;
  return taxAfterRebate + surcharge + cess;
}

export function computeCtcBreakdown(
  annualCtc: number,
  assumptions: CtcAssumptions = DEFAULT_ASSUMPTIONS,
): CtcBreakdown {
  if (!Number.isFinite(annualCtc) || annualCtc <= 0) {
    const zero: CtcBreakdown = {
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
      annualIncomeTax: 0,
      annualInHand: 0,
      monthlyCtc: 0,
      monthlyGross: 0,
      monthlyInHand: 0,
      warning: null,
    };
    return zero;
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

  const taxableIncome = Math.max(annualGrossSalary - STANDARD_DEDUCTION, 0);
  const annualIncomeTax = computeIncomeTax(taxableIncome);

  const annualInHand = annualGrossSalary - annualEmployeePf - annualProfessionalTax - annualIncomeTax;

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
    annualIncomeTax,
    annualInHand,
    monthlyCtc: annualCtc / 12,
    monthlyGross: annualGrossSalary / 12,
    monthlyInHand: annualInHand / 12,
    warning,
  };
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}
