import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";
import { getIndex } from "@/lib/server/census";

export default function sitemap(): MetadataRoute.Sitemap {
  const idx = getIndex();
  const fixed = ["", "/board", "/day", "/method", "/evidence", "/roadmap", "/token"].map((p) => ({ url: `${BRAND.url}${p}` }));
  const stocks = (idx?.tokens ?? []).filter((t) => t.included).map((t) => ({ url: `${BRAND.url}/stock/${t.symbol}` }));
  const days = (idx?.days ?? []).map((d) => ({ url: `${BRAND.url}/day/${d.day}` }));
  return [...fixed, ...stocks, ...days];
}
