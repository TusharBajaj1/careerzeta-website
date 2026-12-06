import type { Metadata } from "next";

import Footer from "@/components/layout/Footer";
import CtcCalculator from "@/components/tools/CtcCalculator";
import Reveal from "@/components/ui/Reveal";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "CTC Breakup Calculator — CareerZeta",
  description:
    "Understand exactly how your CTC splits into Gross Salary and In-Hand pay — Basic, HRA, PF, gratuity, tax and all.",
  path: "/tools/ctc-calculator",
});

export default function CtcCalculatorPage() {
  return (
    <>
      <Reveal className="mx-auto max-w-[900px] px-6 pt-16 pb-8 md:px-10 lg:px-16 lg:pt-20">
        <h6 className="text-sm font-bold tracking-[0.06em] text-sky-700 uppercase">Free Tool</h6>
        <h1 className="mt-2 font-display text-4xl font-bold md:text-5xl">CTC Breakup Calculator</h1>
        <p className="mt-4 max-w-[65ch] text-lg opacity-70">
          Cost to Company, Gross Salary, In-Hand pay — three numbers for the same job offer that
          never match, and the single biggest source of confusion when comparing offers. Enter
          your CTC below to see exactly where the difference goes.
        </p>

        <CtcCalculator />
      </Reveal>

      <Footer />
    </>
  );
}
