import type { Metadata } from "next";
import { Inter, Inter_Tight } from "next/font/google";

import { BagPatternStudio } from "@/components/app/bag-studio";

const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"], weight: ["600"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "Bag studio | Monosyth",
  description: "Design a bag, see it in 3D, then get the pattern, cutting layout and sewing steps.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function BagsPage() {
  return (
    <div className={`${interTight.variable} ${inter.variable}`}>
      <BagPatternStudio />
    </div>
  );
}
