import type { Metadata } from "next";

import { FontPreloads, interFonts } from "@/fonts";
import "@/fonts/inter.css";
import { BagPatternStudio } from "@/components/app/bag-studio";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://monosyth.com";
const description = "Design a bag, see it in 3D, then get the pattern, cutting layout and sewing steps.";
const preview = { url: "/brand/bag-studio-social-v1.jpg", width: 1200, height: 630, alt: "Bag studio: a patchwork tote, a boxy zip bag and a project pouch" };

// Search engines are kept out here, not in robots.txt, which would also stop Messenger from reading the preview.
export const metadata: Metadata = {
  title: "Bag studio | Monosyth",
  description,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  alternates: { canonical: `${siteUrl}/bag-studio` },
  openGraph: { title: "Bag studio", description, url: `${siteUrl}/bag-studio`, siteName: "Monosyth", type: "website", images: [preview] },
  twitter: { card: "summary_large_image", title: "Bag studio", description, images: [preview] },
};

export default function BagsPage() {
  return (
    <div className={interFonts}>
      <FontPreloads set="inter" />
      <BagPatternStudio />
    </div>
  );
}
