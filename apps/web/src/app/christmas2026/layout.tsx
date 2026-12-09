import type { Metadata, Viewport } from "next";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://monosyth.com";

export const metadata: Metadata = {
  title: "Happy Holidays from Dallas & Scott",
  description: "Happy holidays from the newlyweds, Dallas & Scott.",
  alternates: { canonical: `${siteUrl}/christmas2026` },
  robots: { index: false, follow: false, noarchive: true },
  openGraph: {
    title: "Happy Holidays from Dallas & Scott",
    description: "Happy holidays from the newlyweds, Dallas & Scott.",
    url: "/christmas2026",
    type: "article",
  },
  twitter: { card: "summary", title: "Happy Holidays from Dallas & Scott", description: "Happy holidays from the newlyweds, Dallas & Scott." },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#9b2f2f",
};

export default function ChristmasLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
