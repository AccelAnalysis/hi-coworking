import type { Metadata } from "next";
import Script from "next/script";
import { DM_Sans, Fraunces } from "next/font/google";
import "./globals.css";
import { FormsHostGuard } from "@/components/FormsHostGuard";
import { AuthProvider } from "@/lib/authContext";
import { formsHostGuardScript } from "@/lib/formsHostGuard";
import { HOME_DESCRIPTION, HOME_TITLE, localBusinessJsonLd, OG_IMAGE_PATH, PUBLIC_SITE_ORIGIN } from "@/lib/publicSite";
import { SAYHI_FLOW } from "@/lib/sayhiFlags";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  display: "swap",
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  weight: "600",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(PUBLIC_SITE_ORIGIN),
  title: {
    default: HOME_TITLE,
    template: "%s",
  },
  description: HOME_DESCRIPTION,
  openGraph: {
    siteName: HOME_TITLE,
    type: "website",
    images: [{ url: OG_IMAGE_PATH, width: 512, height: 512, alt: "Hi Coworking" }],
  },
  twitter: {
    card: "summary",
    images: [OG_IMAGE_PATH],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${dmSans.variable} ${fraunces.variable} ${SAYHI_FLOW ? "sayhi-brand" : ""} antialiased min-h-dvh`}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJsonLd()) }}
        />
        <Script id="forms-host-guard" strategy="beforeInteractive">
          {formsHostGuardScript()}
        </Script>
        <FormsHostGuard />
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
