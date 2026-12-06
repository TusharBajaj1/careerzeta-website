import type { CtcBreakdown } from "@/lib/ctcCalculator";

/**
 * Best-effort extraction of salary-breakup figures from an uploaded offer
 * letter / CTC annexure PDF, entirely in the browser — the file is never
 * sent anywhere, only read locally via pdfjs-dist. Offer letters are
 * formatted wildly differently company to company, so this is explicitly
 * NOT trusted on its own: the UI always shows these as editable fields for
 * the person to correct before comparing, never as a final answer.
 */

export type ParsedOfferLetterFields = {
  ctc: number | null;
  basic: number | null;
  hra: number | null;
  specialAllowance: number | null;
  grossSalary: number | null;
  employerPf: number | null;
  gratuity: number | null;
  employeePf: number | null;
  professionalTax: number | null;
  netPay: number | null;
};

export const EMPTY_PARSED_FIELDS: ParsedOfferLetterFields = {
  ctc: null,
  basic: null,
  hra: null,
  specialAllowance: null,
  grossSalary: null,
  employerPf: null,
  gratuity: null,
  employeePf: null,
  professionalTax: null,
  netPay: null,
};

type FieldRule = {
  key: keyof ParsedOfferLetterFields;
  /** Tried in order against every line; the first line matching any pattern wins — more specific patterns listed first so, e.g., "Employer PF" isn't misread as the employee's own deduction. */
  patterns: RegExp[];
};

const FIELD_RULES: FieldRule[] = [
  { key: "ctc", patterns: [/cost\s*to\s*company/i, /\bctc\b/i] },
  { key: "basic", patterns: [/basic\s*(salary|pay)?/i] },
  { key: "hra", patterns: [/house\s*rent\s*allowance/i, /\bhra\b/i] },
  { key: "grossSalary", patterns: [/gross\s*(salary|pay|earnings)/i] },
  {
    key: "employerPf",
    patterns: [
      /employer.{0,25}(provident\s*fund|pf)/i,
      /company.{0,25}contribution.{0,25}(pf|provident)/i,
    ],
  },
  { key: "gratuity", patterns: [/gratuity/i] },
  {
    key: "employeePf",
    patterns: [
      /employee.{0,25}(provident\s*fund|pf)/i,
      /your.{0,25}contribution.{0,25}(pf|provident)/i,
      /pf\s*deduction/i,
      /provident\s*fund/i,
    ],
  },
  { key: "professionalTax", patterns: [/professional\s*tax/i] },
  { key: "netPay", patterns: [/net\s*(salary|pay)/i, /take[\s-]?home/i, /in[\s-]?hand/i] },
  {
    key: "specialAllowance",
    patterns: [/special\s*allowance/i, /other\s*allowance/i, /flexible\s*(benefit|allowance)/i],
  },
];

function extractNumbers(line: string): number[] {
  const matches = line.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return matches.map((m) => Number(m.replace(/,/g, ""))).filter((n) => Number.isFinite(n) && n > 0);
}

/** Picks the largest number on a matched line — tables usually list Monthly then Annual, and the annual figure (what we compare against) is always the larger of the two. */
function extractLargestNumber(line: string): number | null {
  const numbers = extractNumbers(line);
  return numbers.length ? Math.max(...numbers) : null;
}

export function parseOfferLetterText(rawText: string): ParsedOfferLetterFields {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const result: ParsedOfferLetterFields = { ...EMPTY_PARSED_FIELDS };

  for (const rule of FIELD_RULES) {
    for (const line of lines) {
      if (rule.patterns.some((p) => p.test(line))) {
        const value = extractLargestNumber(line);
        if (value !== null) {
          result[rule.key] = value;
          break;
        }
      }
    }
  }

  return result;
}

type PdfTextItem = { x: number; y: number; str: string };

/** Groups text items into visual lines by Y-position (PDFs don't preserve line breaks natively), tolerant of small sub-pixel offsets between cells in the same row. */
function groupIntoLines(items: PdfTextItem[], yTolerance = 3): string[] {
  const sorted = [...items].sort((a, b) => b.y - a.y);
  const lines: { y: number; items: PdfTextItem[] }[] = [];

  for (const item of sorted) {
    const current = lines[lines.length - 1];
    if (current && Math.abs(current.y - item.y) <= yTolerance) {
      current.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  return lines.map((line) =>
    line.items
      .sort((a, b) => a.x - b.x)
      .map((i) => i.str)
      .join(" "),
  );
}

/** Reads a PDF File entirely client-side (pdfjs-dist, dynamically imported so it's never in the main bundle) and returns its text, reconstructed into lines. Returns "" for a scanned/image-only PDF — there's no OCR here. */
export async function extractTextFromPdf(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;

  const allLines: string[] = [];
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const content = await page.getTextContent();

    const items: PdfTextItem[] = content.items
      .filter(
        (item): item is typeof item & { str: string; transform: number[] } =>
          "str" in item && "transform" in item && item.str.trim().length > 0,
      )
      .map((item) => ({ x: item.transform[4], y: item.transform[5], str: item.str }));

    allLines.push(...groupIntoLines(items));
  }

  return allLines.join("\n");
}

export type FieldComparison = {
  key: keyof ParsedOfferLetterFields;
  label: string;
  documentValue: number | null;
  estimateValue: number;
  status: "not_provided" | "matches" | "check" | "recheck";
};

const COMPARISON_FIELDS: { key: keyof ParsedOfferLetterFields; label: string; estimate: (b: CtcBreakdown) => number }[] = [
  { key: "ctc", label: "Cost to Company (CTC)", estimate: (b) => b.annualCtc },
  { key: "basic", label: "Basic Salary", estimate: (b) => b.annualBasic },
  { key: "hra", label: "HRA", estimate: (b) => b.annualHra },
  { key: "specialAllowance", label: "Special Allowance", estimate: (b) => b.annualSpecialAllowance },
  { key: "grossSalary", label: "Gross Salary", estimate: (b) => b.annualGrossSalary },
  { key: "employerPf", label: "Employer PF Contribution", estimate: (b) => b.annualEmployerPf },
  { key: "gratuity", label: "Gratuity", estimate: (b) => b.annualGratuity },
  { key: "employeePf", label: "Employee PF Contribution", estimate: (b) => b.annualEmployeePf },
  { key: "professionalTax", label: "Professional Tax", estimate: (b) => b.annualProfessionalTax },
  { key: "netPay", label: "Net / In-Hand Salary", estimate: (b) => b.annualInHand },
];

/** "matches" within 10%, "check" within 25%, "recheck" beyond that — deliberately framed as "different from typical", never "wrong", since we don't know the employer's actual policy. */
export function compareOfferLetterFields(
  parsed: ParsedOfferLetterFields,
  breakdown: CtcBreakdown,
): FieldComparison[] {
  return COMPARISON_FIELDS.map(({ key, label, estimate }) => {
    const documentValue = parsed[key];
    const estimateValue = estimate(breakdown);

    if (documentValue === null || documentValue <= 0) {
      return { key, label, documentValue, estimateValue, status: "not_provided" as const };
    }

    const diffRatio = estimateValue > 0 ? Math.abs(documentValue - estimateValue) / estimateValue : 1;
    const status = diffRatio <= 0.1 ? "matches" : diffRatio <= 0.25 ? "check" : "recheck";

    return { key, label, documentValue, estimateValue, status };
  });
}
