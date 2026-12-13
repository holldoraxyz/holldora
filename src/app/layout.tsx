import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { BRAND, DOMAIN_LIVE } from "@/config/brand";
import { HOME_DESCRIPTION, HOME_TITLE, OG_ALT, OG_V, siteLd } from "@/lib/seo";
import { MOTION_BOOT } from "@/lib/motionBoot";
import { WalletProvider } from "@/components/wallet/WalletProvider";
import { WalletModalProvider } from "@/components/wallet/WalletButton";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Motion } from "@/components/site/Motion";
import { JsonLd } from "@/components/site/JsonLd";

const montserrat = localFont({ src: "../fonts/montserrat-latin-var.woff2", variable: "--font-montserrat", weight: "100 900", display: "swap" });
const jbmono = localFont({ src: "../fonts/jetbrainsmono-latin-var.woff2", variable: "--font-jbmono", weight: "100 800", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(BRAND.url),
  title: { default: HOME_TITLE, template: `%s | ${BRAND.name}` },
  description: HOME_DESCRIPTION,
  applicationName: BRAND.name,
  openGraph: { type: "website", siteName: BRAND.name, title: HOME_TITLE, description: HOME_DESCRIPTION, images: [{ url: `/opengraph-image.jpg?v=${OG_V}`, width: 1200, height: 630, alt: OG_ALT }] },
  twitter: { card: "summary_large_image", title: HOME_TITLE, description: HOME_DESCRIPTION, images: [{ url: `/opengraph-image.jpg?v=${OG_V}`, alt: OG_ALT }] },
  ...(DOMAIN_LIVE ? {} : { robots: { index: false, follow: true } }),
};

export const viewport: Viewport = { themeColor: "#030603", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${montserrat.variable} ${jbmono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      </head>
      <body>
        <a href="#main" className="hd-skip">
          Skip to content
        </a>
        <WalletProvider>
          <WalletModalProvider>
            <SiteHeader />
            <main id="main">{children}</main>
            <SiteFooter />
            <Motion />
          </WalletModalProvider>
        </WalletProvider>
        <JsonLd data={siteLd} />
      </body>
    </html>
  );
}
