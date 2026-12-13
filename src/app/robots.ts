import type { MetadataRoute } from "next";
import { BRAND, DOMAIN_LIVE } from "@/config/brand";

export default function robots(): MetadataRoute.Robots {
  return DOMAIN_LIVE
    ? { rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/deploy"] }], sitemap: `${BRAND.url}/sitemap.xml` }
    : { rules: [{ userAgent: "*", disallow: "/" }] };
}
