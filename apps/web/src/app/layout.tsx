import type { Metadata } from "next";
import { PublicAnalytics } from "@/components/analytics/public-analytics";

import { AuthProvider } from "@/components/auth/auth-provider";

import { FontPreloads, siteFonts } from "@/fonts";
import "@/fonts/site.css";
import "./globals.css";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://monosyth.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Monosyth",
  description: "Monosyth.",
  // Only what is true of every page. A title, description or address here would be inherited by pages without their
  // own, and Messenger and Facebook send people to og:url instead of the link that was shared.
  openGraph: {
    siteName: "Monosyth",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
  },
};

const bodyClassName = `${siteFonts} min-h-full`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className={bodyClassName}>
        <FontPreloads set="site" />
        <AuthProvider>{children}</AuthProvider>
        <PublicAnalytics measurementId={process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID ?? ""} />
      </body>
    </html>
  );
}
