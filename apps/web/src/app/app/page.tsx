import type { Metadata } from "next";
import { Inter, Inter_Tight } from "next/font/google";

import { AppShell } from "@/components/app/app-shell";

const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"], weight: ["600"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "Studio | Monosyth",
  robots: { index: false, follow: false },
};

export default function AppPage() {
  return (
    <div className={`${interTight.variable} ${inter.variable}`}>
      <AppShell />
    </div>
  );
}
