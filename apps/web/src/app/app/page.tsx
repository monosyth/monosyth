import type { Metadata } from "next";

import { FontPreloads, interFonts } from "@/fonts";
import "@/fonts/inter.css";
import { AppShell } from "@/components/app/app-shell";

export const metadata: Metadata = {
  title: "Studio | Monosyth",
  robots: { index: false, follow: false },
};

export default function AppPage() {
  return (
    <div className={interFonts}>
      <FontPreloads set="inter" />
      <AppShell />
    </div>
  );
}
