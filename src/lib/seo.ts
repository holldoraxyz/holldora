import type { Metadata } from "next";
import { BRAND, CHAIN, DOMAIN_LIVE, hasGithub } from "@/config/brand";
import { ledgerSentence } from "@/config/contracts";

/** Share image version: bump when src/app/opengraph-image.jpg changes. */
export const OG_V = "33ef19ad";
export const OG_ALT = `${BRAND.name}: a daily holder census of every official stock token on ${CHAIN.name}, counted from Transfer events.`;

export const HOME_TITLE = `${BRAND.name} | Who holds the stock tokens on ${CHAIN.name}`;
export const HOME_DESCRIPTION = `How many addresses hold each stock token on ${CHAIN.name}, and how concentrated are they? ${BRAND.name} counts them from Transfer events, for the tokens whose full history has been read, splits each token between wallets, pools, lending and other contracts, and hashes each counted day into one Merkle root. ${ledgerSentence()}`;

export function pageMeta({ path, title, description, noindex = false }: { path: string; title: string; description: string; noindex?: boolean }): Metadata {
  const url = `${BRAND.url}${path === "/" ? "" : path}`;
  const images = [{ url: `/opengraph-image.jpg?v=${OG_V}`, width: 1200, height: 630, alt: OG_ALT }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, siteName: BRAND.name, title, description, locale: "en_US", images },
    twitter: {
      card: "summary_large_image",
      ...(BRAND.hasX ? { site: BRAND.xHandle, creator: BRAND.xHandle } : {}),
      title,
      description,
      images: [{ url: `/opengraph-image.jpg?v=${OG_V}`, alt: OG_ALT }],
    },
    // Page metadata replaces the layout's robots field, so the not-live noindex must be repeated here (never undefined).
    ...(noindex || !DOMAIN_LIVE ? { robots: { index: false, follow: true } } : {}),
  };
}

export const siteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: BRAND.name,
  url: BRAND.url,
  description: HOME_DESCRIPTION,
  ...(BRAND.hasX || hasGithub ? { sameAs: [...(BRAND.hasX ? [BRAND.x] : []), ...(hasGithub ? [BRAND.github] : [])] } : {}),
  about: { "@type": "Thing", name: `Holders of stock tokens on ${CHAIN.name}` },
};

/** JSON-LD as an inline script body; "<" escaped so text can never close the tag. */
export const ldJson = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
